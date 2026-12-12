      var padControlMap = {
        thumblx: 'panX', thumbly: 'panY', thumbrx: 'yaw', thumbry: 'tilt',
        triggerl: 'zoomOut', triggerr: 'zoomIn', btn_back: 'heightModifier',
        upov: 'previous', lpov: 'previous', dpov: 'next', rpov: 'next',
        btn_a: 'activate', btn_b: 'back', btn_x: 'equipment', btn_y: 'dispatch',
        btn_l: 'rotateLeft', btn_r: 'rotateRight'
      };
      var padAxes = {};
      var padButtons = {};
      var padFrame;
      var padPreviousFrame;
      var padPreviewAt = 0;
      var padFocus;

      function padAxis(value, trigger) {
        var deadzone = trigger ? .12 : .24;
        var magnitude = Math.min(1, Math.abs(value));
        return magnitude > deadzone ? Math.sign(value) * (magnitude - deadzone) / (1 - deadzone) : 0;
      }

      function padInWorld() {
        return command.mode === 'scene' && !command.catalogOpen && !command.gameMenu && !ems.resetPrompt && !ems.open && !ems.historyOpen &&
          !scope.responseSettingsOpen && !scope.fullscreen && scope.response.scene && scope.response.scene.view !== 'driver';
      }

      function padPoint() {
        var world = portalRoot.querySelector('.injury-gm-world');
        if (!world || !world.clientWidth || !world.clientHeight) return;
        var box = world.getBoundingClientRect();
        var x = box.width * .5;
        world.style.setProperty('--gm-reticle-x', Math.round(x) + 'px');
        return {sx: x / box.width, sy: .5, aspect: box.width / box.height};
      }

      function padPreview() {
        if (command.tool === 'place' || command.padCarrying) worldPreview(padPoint());
        else worldPreview(null);
      }

      function padCameraFrame(timestamp) {
        padFrame = null;
        if (!padInWorld() || !Object.keys(padAxes).some(function (key) { return padAxes[key]; })) {
          padPreviousFrame = null;
          return;
        }
        if (padPreviousFrame != null && timestamp - padPreviousFrame < 27) {
          padFrame = window.requestAnimationFrame(padCameraFrame);
          return;
        }
        var dt = padPreviousFrame == null ? 1 / 60 : Math.min(.065, (timestamp - padPreviousFrame) / 1000);
        padPreviousFrame = timestamp;
        if (!command.pending) {
          var heading = command.heading * Math.PI / 180;
          var x = padAxes.panX || 0, y = padAxes.panY || 0;
          var speed = Math.max(2, command.zoom) * .62 * dt;
          var cos = Math.cos(heading), sin = Math.sin(heading);
          // Ground-plane projections of the rendered camera's right and up.
          if (!moveFreeCamera(x * command.flightSpeed * dt, y * command.flightSpeed * dt, 0)) {
            command.panX += (x * cos - y * sin) * speed;
            command.panY += (x * sin + y * cos) * speed;
          }
          command.heading = (command.heading + (padAxes.yaw || 0) * 95 * dt + 360) % 360;
          tiltSceneCamera(-(padAxes.tilt || 0) * 64 * dt);
          var zoom = (padAxes.zoomOut || 0) - (padAxes.zoomIn || 0);
          var distanceChanged = scope.response.scene.view === 'overhead'
            ? moveFreeCamera(0, 0, -zoom * command.flightSpeed * dt)
            : (padButtons.heightModifier ? raiseSceneCamera(-zoom * 9 * dt) : scaleSceneZoom(Math.exp(zoom * 1.25 * dt)));
          if (x || y || padAxes.yaw || padAxes.tilt || distanceChanged) {
            sceneCameraMove();
            if (timestamp >= padPreviewAt) {
              padPreviewAt = timestamp + 65;
              padPreview();
            }
          }
        }
        padFrame = window.requestAnimationFrame(padCameraFrame);
      }

      function clearPadInput() {
        padAxes = {};
        padButtons = {};
        padPreviousFrame = null;
        if (padFrame != null) window.cancelAnimationFrame(padFrame);
        padFrame = null;
      }

      function padPanel() {
        var selector = fatalityControlsActive() ? '.cip-death-overlay' : scope.responseSettingsOpen ? '.injury-audio-dialog' :
          ems.historyOpen ? '.injury-history-dialog' : ems.open ? '.injury-ems-dialog' :
          ems.resetPrompt ? '.injury-command .injury-scene-reset-prompt' :
          command.catalogOpen ? '.injury-entity-browser' : '.injury-command';
        return portalRoot.querySelector(selector);
      }

      function navigatePad(direction) {
        var panel = padPanel();
        if (!panel) return;
        var controls = Array.prototype.filter.call(panel.querySelectorAll('button, summary, input[type=checkbox]'), function (element) {
          return !element.disabled && element.getClientRects().length > 0;
        });
        var index = controls.indexOf(padFocus);
        if (!controls.length) return;
        if (!direction) {
          if (index < 0) navigatePad(1);
          else {
            var target = padFocus;
            window.requestAnimationFrame(function () {
              if ((command.mode || ems.open || ems.historyOpen || fatalityControlsActive()) && !command.gameMenu && !target.disabled && target.getClientRects().length) target.click();
            });
          }
          return;
        }
        padFocus = controls[index < 0 ? (direction > 0 ? 0 : controls.length - 1) :
          (index + direction + controls.length) % controls.length];
        padFocus.focus();
      }

      function padEquipment() {
        if (!padInWorld() || command.pending) return;
        var point = padPoint();
        if (!point) return;
        if (command.tool === 'place' || command.padCarrying) {
          var data = command.padCarrying ? {item: command.item} : {kind: command.kind};
          commandEngine('drop', Object.assign({angle: command.angle}, data, point), function () {
            command.padCarrying = false;
            padPreview();
          });
        } else {
          commandEngine('pick', point, function (item) {
            command.padCarrying = true;
            command.item = item.id;
            command.kind = item.kind;
            command.angle = item.angle;
            padPreview();
          });
        }
      }

      function padBack() {
        if (scope.responseSettingsOpen) scope.toggleResponseSettings();
        else if (ems.historyOpen) scope.closeCrashHistory();
        else if (ems.open) scope.emsClose();
        else if (ems.resetPrompt) scope.cancelEmsSceneReset();
        else if (command.mode === 'scene' && scope.cancelScenePlacement()) return;
        else scope.closeSceneCommand();
      }

      function padButton(action) {
        if(ems.open && typeof scope.fieldCycleSite==='function' && (action==='rotateLeft'||action==='rotateRight')){scope.fieldCycleSite(action==='rotateLeft'?-1:1);return;}
        if (action === 'previous') navigatePad(-1);
        else if (action === 'next') navigatePad(1);
        else if (action === 'activate') navigatePad(0);
        else if (fatalityControlsActive()) {
          if (action === 'dispatch') scope.openDispatchDesk();
        }
        else if (action === 'back') padBack();
        else if (action === 'dispatch' && !ems.open && !ems.historyOpen && !scope.responseSettingsOpen && !scope.fullscreen) {
          if (command.mode === 'scene') scope.openDispatchDesk();
          else scope.openGameMaster();
        } else if (action === 'equipment') padEquipment();
        else if ((action === 'rotateLeft' || action === 'rotateRight') && padInWorld() && !command.pending) {
          scope.rotateSceneEquipment(action === 'rotateLeft' ? -15 : 15);
          if (command.item && !command.padCarrying) commandEngine('rotate', {item: command.item, angle: command.angle});
          else padPreview();
        }
      }

      function fatalityControlsActive() {
        return !scope.response.settings.racingMode && typeof scope.injuryFatalityVisible === 'function' && scope.injuryFatalityVisible();
      }

      scope.$on('RawInputChanged', function (event, data) {
        if (data && /^mouse/i.test(data.devName || '') && command.mode === 'scene' && !command.gameMenu) {
          if (data.control === 'xaxis') rawMouse.sx = data.value;
          else if (data.control === 'yaxis') rawMouse.sy = data.value;
          else if (data.control === 'button0') rawMouse.left = data.value >= .5;
          else if (data.control === 'button1') rawMouse.right = data.value >= .5;
          else if (data.control === 'button2') rawMouse.middle = data.value >= .5;
          else return;
          rawMouseStarted = true;
          handleNativeMouse(event, Object.assign({}, rawMouse, nativeMouseModifiers, {raw: true, wheel: 0}));
          return;
        }
        if (data && /^keyboard/i.test(data.devName || '') && command.mode === 'scene' && !command.gameMenu) {
          var focused = document.activeElement;
          if (!focused || !/^(INPUT|TEXTAREA|SELECT)$/.test(focused.tagName)) {
            flightKey({key: data.control, preventDefault: function () {}}, data.value >= .5);
          }
          return;
        }
        if (staleInstance() || (!command.mode && !ems.open && !ems.historyOpen && !fatalityControlsActive()) || command.gameMenu || !data ||
            !/^xinput\d*$/i.test(data.devName) || typeof data.value !== 'number') return;
        var action = padControlMap[data.control];
        if (!action) return;
        if (action === 'heightModifier') {
          padButtons.heightModifier = data.value >= .5;
          return;
        }
        if (data.control.indexOf('thumb') === 0 || data.control.indexOf('trigger') === 0) {
          var trigger = data.control.indexOf('trigger') === 0;
          // Positive left-stick values mean screen right and screen up.
          var centered = data.value * 2 - 1;
          var pan = action === 'panX' || action === 'panY';
          var value = padAxis(trigger ? data.value : (pan ? centered : -centered), trigger);
          padAxes[action] = value;
          if (value && padFrame == null && padInWorld()) padFrame = window.requestAnimationFrame(padCameraFrame);
          if (!command.padActive && value) scope.$applyAsync(function () { command.padActive = true; padPoint(); });
          return;
        }
        if(action==='activate' && ems.open && padFocus && padFocus.hasAttribute('data-field-hold') && typeof scope.fieldBegin==='function') {
          if((data.value>=.5)===!!padButtons[action])return;
          scope.$applyAsync(function(){if(data.value>=.5)scope.fieldBegin(ems.field.site,{type:'gamepad'});else scope.fieldRelease();});
          padButtons[action]=data.value>=.5;return;
        }
        if (data.value < .5) { padButtons[action] = false; return; }
        if (padButtons[action]) return;
        padButtons[action] = true;
        scope.$applyAsync(function () {
          if ((!command.mode && !fatalityControlsActive()) || command.gameMenu) return;
          command.padActive = true;
          padPoint();
          padButton(action);
        });
      });

      scope.$on('CrashSceneGameMenu', function (event, active) {
        command.gameMenu = active === true;
        document.body.classList.toggle('cip-gm-active', command.mode === 'scene' && !command.gameMenu);
        clearPadInput();
      });
      scope.$on('CrashSceneOpenDispatch', function () {
        if (staleInstance()) return;
        command.padActive = true;
        scope.openDispatchDesk();
      });
      scope.$on('ControllersChanged', clearPadInput);
      scope.$watch(function () { return command.mode; }, function (mode) {
        clearPadInput();
        padFocus = null;
        command.padCarrying = false;
        if (mode && command.padActive) window.requestAnimationFrame(padPoint);
      });
      var controllerCapture = false;
      scope.$watch(function () { return !!command.mode || ems.open || ems.historyOpen || fatalityControlsActive(); }, function (active) {
        if (staleInstance() || active === controllerCapture) return;
        controllerCapture = active;
        emsCommand('setGameMasterControls', active);
      });
      scope.$watch(padInWorld, function (active) {
        clearPadInput();
        if (active && command.padActive) window.requestAnimationFrame(padPoint);
      });
      window.addEventListener('blur', clearPadInput);
      window.addEventListener('resize', padPoint);
      scope.$on('$destroy', function () {
        clearPadInput();
        window.removeEventListener('blur', clearPadInput);
        window.removeEventListener('resize', padPoint);
        if (!staleInstance() && controllerCapture) emsCommand('setGameMasterControls', false);
      });
