      var command = scope.sceneCommand = {
        mode: '', x: 0, y: 0, zoom: 72, heading: 0, tilt: 0, elevation: 0, flightSpeed: 20, angle: 0, kind: 'cone', tool: 'grab',
        kinds: [{ key: 'cone', label: 'Cone' }, { key: 'barrier', label: 'Roadblock' }, { key: 'flare', label: 'Flare' }],
        catalog: [], catalogGroup: 'all', catalogQuery: '', catalogPage: 0,
        sceneTools: 'traffic', arrivedCount: 0, enRouteCount: 0,
        catalogGroups: [{key: 'all', label: 'All'}, {key: 'markers', label: 'Markers'},
          {key: 'barriers', label: 'Barriers'}, {key: 'signs', label: 'Signs'}],
        doors: [{ key: 'FL', label: 'Front left' }, { key: 'FR', label: 'Front right' },
          { key: 'RL', label: 'Rear left' }, { key: 'RR', label: 'Rear right' }],
        door: 'FL', unitKeys: ['police', 'engine', 'ladder', 'ems', 'tow', 'coroner'],
        unitNames: {police: 'Police 1', engine: 'Engine 1', ladder: 'Ladder 1', ems: 'Medic 1', tow: 'Tow 1', coroner: 'Coroner 1'},
        unitDuties: {police: 'Secure the scene', engine: 'Vehicle stabilization and extrication',
          ladder: 'Fire and rescue support', ems: 'Assess and treat occupants', coroner: 'Document and receive the deceased'},
        unitRoster: {}, dispatchGroup: 'local',
        selectedUnits: {police: true, engine: true, ladder: true, ems: true}
      };
      var commandCanvasFrame;
      var commandIncident;
      var crashSeen;
      var commandMap;
      var commandRequest;
      var dispatchRequest;
      var commandSequence = 0;
      var sceneGesture;
      var lastWorldUpdate = 0;
      var sceneZoomMin = .65;
      var sceneZoomMax = 1600;
      var sceneElevationMax = 1600;
      var sceneTiltMax = 180;

      function commandEngine(action, data, done) {
        if (!scope.response.active || command.pending) return;
        var id = scope.response.incidentId;
        var requestId = ++commandSequence;
        command.pending = true;
        command.error = '';
        commandRequest = { id: requestId, action: action, done: done };
        commandRequest.timeout = $timeout(function () {
          if (!commandRequest || requestId !== commandRequest.id) return;
          commandRequest = null;
          command.pending = false;
          command.error = 'The scene command timed out. Try again.';
        }, 5000);
        emsCommand('commandSceneFromHud', Object.assign({ action: action, incidentId: id, requestId: requestId }, data));
      }

      function releaseCommandRequest() {
        if (commandRequest) $timeout.cancel(commandRequest.timeout);
        commandRequest = null;
        command.pending = false;
      }

      scope.$on('CrashSceneCommandResult', function (event, data) {
        if (staleInstance() || !data || !commandRequest || data.requestId !== commandRequest.id ||
            data.incidentId !== scope.response.incidentId) return;
        var request = commandRequest;
        releaseCommandRequest();
        if (typeof data.result === 'string') command.error = data.result;
        else if (data.result === true ||
            (request.action === 'map' || request.action === 'pick') && data.result && typeof data.result === 'object') {
          if (request.done) request.done(data.result);
        } else command.error = 'BeamNG did not accept the scene command.';
      });

      function commandMode(mode) {
        if (command.mode !== mode && scope.cancelEmsSceneReset) scope.cancelEmsSceneReset();
        if (command.mode === 'scene' && mode !== 'scene') {
          if (sceneGesture) sceneGesture.cancelled = true;
          sceneGesture = null;
          command.catalogOpen = false;
          worldPreview(null);
        }
        command.mode = mode;
        document.body.classList.toggle('cip-gm-active', mode === 'scene' && !command.gameMenu);
        command.error = '';
        appRootEl.classList.toggle('injury-command-open', !!mode);
        if (mode) {
          $timeout(function () {
            var heading = portalRoot.querySelector('.injury-command-title');
            if (heading && command.mode === mode) heading.focus();
          }, 0, false);
        }
        refreshCommandMap();
      }

      scope.finishSceneReset = function () { commandMode(''); };

      function loadCommandMap() {
        if (commandMap) return;
        commandEngine('map', {}, function (data) {
          commandMap = data;
          command.catalog = data.catalog || [];
          command.capacity = data.capacity;
          refreshCommandMap();
        });
      }

      scope.dispatchDeskAvailable = function () {
        return !scope.injuryReplayPlayback && !scope.fullscreen && !command.gameMenu &&
          scope.injuryEffectsInGame !== false && !scope.response.settings.racingMode;
      };
      scope.dispatchDeskVisible = function () {
        return command.mode === 'dispatch' && scope.dispatchDeskAvailable() && !ems.open && !ems.historyOpen;
      };
      scope.openDispatchDesk = function () {
        if (!scope.dispatchDeskAvailable() || command.mode === 'dispatch') return;
        command.dispatchFrom = ems.open ? 'treatment' : (command.mode === 'scene' ? 'scene' : '');
        scope.emsClose();
        commandMode('dispatch');
      };

      scope.dispatchSceneUnits = function () {
        var units = scope.pendingDispatchUnits();
        if (!units.length || dispatchRequest) return;
        var request = dispatchRequest = { incidentId: scope.response.incidentId };
        command.dispatching = true;
        command.error = '';
        request.timeout = $timeout(function () {
          clearDispatchRequest();
          command.error = 'No response from dispatch. Check the unit status and try again.';
        }, 5000);
        emsCommand('dispatch', {incidentId: request.incidentId, units: units}, function (accepted) {
          if (staleInstance()) return;
          scope.$applyAsync(function () {
            if (dispatchRequest !== request) return;
            clearDispatchRequest();
            if (accepted !== true) command.error = 'Dispatch could not assign those units. Check their current status.';
          });
        });
      };

      function clearDispatchRequest() {
        if (dispatchRequest) $timeout.cancel(dispatchRequest.timeout);
        dispatchRequest = null;
        command.dispatching = false;
      }

      scope.dispatchUnit = function (key) {
        return command.unitRoster[key] || {label: command.unitNames[key], role: key};
      };

      scope.dispatchDepartment = function (key) {
        var unit = scope.dispatchUnit(key);
        return unit.department || ({ems: 'City EMS', police: 'City Police', engine: 'City Fire and Rescue',
          ladder: 'City Fire and Rescue', coroner: 'Coroner'})[unit.role];
      };
      scope.dispatchAvailableUnits = function (group, department) {
        var units = scope.response.units || {};
        return command.unitKeys.filter(function (key) {
          var unit = scope.dispatchUnit(key);
          if (key === 'tow' || (group === 'mutual' && !unit.department) || (group === 'local' && unit.department)) return false;
          if (department && scope.dispatchDepartment(key) !== department) return false;
          return units[key] ? units[key].status === 'available' : key !== 'coroner';
        });
      };
      scope.dispatchDepartments = function (group) {
        return Array.from(new Set(scope.dispatchAvailableUnits(group).map(scope.dispatchDepartment)));
      };
      scope.selectDispatchDepartment = function (department) {
        if (dispatchRequest) return;
        var keys = scope.dispatchAvailableUnits(null, department);
        var add = keys.some(function (key) { return !command.selectedUnits[key]; });
        keys.forEach(function (key) {
          if (!scope.dispatchUnitRequired(key)) command.selectedUnits[key] = add;
        });
      };

      scope.dispatchAssignedUnits = function () {
        var units = scope.response.units || {};
        return command.unitKeys.filter(function (key) {
          return units[key] && units[key].status !== 'available' && units[key].status !== 'locked';
        });
      };

      scope.pendingDispatchUnits = function () {
        var available = scope.dispatchAvailableUnits();
        var selected = available.filter(function (key) { return command.selectedUnits[key]; });
        var required = requiredDispatchMedic(available, selected);
        return required ? selected.concat(required) : selected;
      };

      function requiredDispatchMedic(available, selected) {
        if (typeof scope.injuryFatalityLocked !== 'function' || !scope.injuryFatalityLocked()) return;
        var units = scope.response.units || {};
        var isMedic = function (key) { return scope.dispatchUnit(key).role === 'ems'; };
        if (selected.some(isMedic) || scope.dispatchAssignedUnits().some(function (key) {
          return isMedic(key) && units[key].status !== 'unavailable';
        })) return;
        return available.find(isMedic);
      }

      scope.dispatchUnitRequired = function (key) {
        if (scope.dispatchUnit(key).role !== 'ems') return false;
        var available = scope.dispatchAvailableUnits();
        return key === requiredDispatchMedic(available, available.filter(function (id) { return command.selectedUnits[id]; }));
      };

      scope.toggleDispatchUnit = function (key) {
        if (!dispatchRequest && !scope.dispatchUnitRequired(key) && scope.dispatchAvailableUnits().indexOf(key) !== -1) {
          command.selectedUnits[key] = !command.selectedUnits[key];
        }
      };

      function viewParameters(view) {
        return {view: view, x: command.panX || 0, y: command.panY || 0,
          zoom: command.zoom, heading: command.heading, tilt: command.tilt, elevation: command.elevation,
          free: view === 'overhead', cx: command.freeX, cy: command.freeY, cz: command.freeZ};
      }

      function scaleSceneZoom(factor) {
        var previous = command.zoom;
        command.zoom = Math.max(sceneZoomMin, Math.min(sceneZoomMax, previous * factor));
        return command.zoom !== previous;
      }

      function moveFreeCamera(right, forward, vertical) {
        if (!scope.response.scene || scope.response.scene.view !== 'overhead' || !isFinite(command.freeX)) return false;
        var radians = command.heading * Math.PI / 180;
        command.freeX += right * Math.cos(radians) - forward * Math.sin(radians);
        command.freeY += right * Math.sin(radians) + forward * Math.cos(radians);
        command.freeZ += vertical;
        var camera = scope.response.scene.camera;
        if (camera && isFinite(camera.minCz)) command.freeZ = Math.max(command.freeZ, camera.minCz);
        return true;
      }

      function tiltSceneCamera(degrees) {
        command.tilt = Math.max(-sceneTiltMax, Math.min(sceneTiltMax, command.tilt + degrees));
      }

      function raiseSceneCamera(steps) {
        if (moveFreeCamera(0, 0, steps * Math.max(.6, command.flightSpeed * .1))) return true;
        var previous = command.elevation;
        command.elevation = Math.max(0, Math.min(sceneElevationMax, previous + steps * Math.max(.6, command.zoom * .09)));
        return command.elevation !== previous;
      }

      scope.openGameMaster = function () {
        if (command.gameMenu || scope.injuryReplayPlayback || scope.fullscreen ||
            scope.injuryEffectsInGame === false || scope.response.settings.racingMode) return;
        scope.emsClose();
        if (!scope.response.active || !scope.response.scene) {
          commandMode('');
          emsCommand('openGameMaster');
        } else if (scope.response.scene.view !== 'overhead') scope.setSceneView('overhead');
        else {
          commandMode('scene');
          loadCommandMap();
        }
      };

      scope.setSceneView = function (view) {
        var parameters = viewParameters(view);
        var enteringGround = view === 'ground' && scope.response.scene.view !== 'ground';
        if (enteringGround) Object.assign(parameters, {zoom: 8, tilt: 78, elevation: 0});
        commandEngine('view', parameters, function () {
          if (view === 'driver') {
            commandMode('');
          } else {
            if (enteringGround) {
              command.zoom = parameters.zoom;
              command.tilt = parameters.tilt;
              command.elevation = parameters.elevation;
            }
            commandMode('scene');
            loadCommandMap();
          }
        });
      };

      scope.sceneTopDown = function () {
        command.tilt = 0;
        scope.setSceneView('overhead');
      };

      scope.closeSceneCommand = function () {
        if (command.mode === 'dispatch') {
          var from = command.dispatchFrom;
          command.dispatchFrom = '';
          if (from === 'scene' && scope.response.scene && scope.response.scene.view !== 'driver') commandMode('scene');
          else {
            commandMode('');
            if (from === 'treatment') scope.emsOpen();
          }
          return;
        }
        if (command.mode === 'scene' && typeof scope.injuryFatalityLocked === 'function' && scope.injuryFatalityLocked()) {
          scope.openDispatchDesk();
        } else if (scope.response.scene && scope.response.scene.view !== 'driver') scope.setSceneView('driver');
        else commandMode('');
      };

      scope.toggleGameMasterView = function () {
        if (scope.response.scene && scope.response.scene.view !== 'driver') scope.closeSceneCommand();
        else scope.openGameMaster();
      };

      scope.adjustSceneCamera = function (control, amount) {
        if (command.pending || !scope.response.scene) return;
        if (control === 'recenter') {
          command.freeX = 0; command.freeY = 0; command.freeZ = 72;
          command.panX = 0;
          command.panY = 0;
          command.heading = 0;
          command.elevation = 0;
          command.zoom = scope.response.scene.view === 'ground' ? 8 : 72;
          command.tilt = scope.response.scene.view === 'ground' ? 78 : 0;
        } else if (control === 'center') {
          command.freeX = command.x; command.freeY = command.y;
          command.panX = command.x;
          command.panY = command.y;
        } else if (control === 'zoom') scaleSceneZoom(amount);
        else if (control === 'elevation') raiseSceneCamera(amount);
        else command.heading = (command.heading + amount) % 360;
        scope.setSceneView(scope.response.scene.view);
      };

      scope.selectSceneEquipment = function (kind) {
        command.catalogOpen = false;
        command.padCarrying = false;
        command.tool = 'place';
        command.kind = kind;
        command.item = null;
        command.angle = 0;
        refreshCommandMap();
      };

      scope.setSceneLaneClosed = function (laneId, closed) {
        commandEngine('traffic', {control: 'lane', laneId: laneId, closed: closed});
      };

      scope.setAllSceneLanesClosed = function (closed) {
        commandEngine('traffic', {control: 'all', closed: closed});
      };

      scope.setPoliceLaneControl = function (enabled) {
        commandEngine('traffic', {control: 'automatic', enabled: enabled});
      };

      scope.openTrafficEquipment = function (kind) {
        scope.selectSceneEquipment(kind);
        scope.openGameMaster();
      };

      scope.toggleSceneCatalog = function () {
        command.catalogOpen = !command.catalogOpen;
        command.catalogPage = 0;
        worldPreview(null);
        refreshCommandMap();
      };

      scope.sceneCatalogMatches = function (entry) {
        var query = (command.catalogQuery || '').trim().toLowerCase();
        return (command.catalogGroup === 'all' || entry.group === command.catalogGroup) &&
          (!query || entry.label.toLowerCase().indexOf(query) >= 0);
      };
      scope.sceneCatalogPages = function () {
        return Math.ceil(command.catalog.filter(scope.sceneCatalogMatches).length / 6);
      };

      scope.scenePlacementName = function () {
        var entry = command.catalog.find(function (item) { return item.key === command.kind; });
        return entry && entry.label || '';
      };

      scope.selectSceneItem = function (item) {
        command.padCarrying = false;
        command.tool = 'grab';
        command.item = item.id;
        command.kind = item.kind;
        command.angle = item.angle;
        command.x = item.x;
        command.y = item.y;
        refreshCommandMap();
      };

      scope.cycleSceneItem = function (step) {
        var props = scope.response.scene && scope.response.scene.props;
        if (!props || !props.length || command.pending) return;
        var index = props.findIndex(function (item) { return item.id === command.item; });
        var next = index < 0 ? (step > 0 ? 0 : props.length - 1) : (index + step + props.length) % props.length;
        scope.selectSceneItem(props[next]);
      };

      scope.selectedSceneItemLabel = function () {
        var props = scope.response.scene && scope.response.scene.props || [];
        var item = props.find(function (prop) { return prop.id === command.item; });
        return item ? item.label + ' ' + item.id : props.length + (props.length === 1 ? ' item placed' : ' items placed');
      };

      scope.selectSceneGrab = function () {
        command.padCarrying = false;
        command.tool = 'grab';
        command.item = null;
        worldPreview(null);
        refreshCommandMap();
      };

      scope.cancelScenePlacement = function () {
        if (command.catalogOpen) scope.toggleSceneCatalog();
        else if (command.padCarrying) {
          command.padCarrying = false;
          worldPreview(null);
        } else if (command.tool === 'place') scope.selectSceneGrab();
        else return false;
        return true;
      };

      scope.duplicateSceneEquipment = function () {
        if (!command.item || command.pending) return;
        var angle = command.angle;
        scope.selectSceneEquipment(command.kind);
        command.angle = angle;
      };

      function worldCoordinates(event, target) {
        var box = target.getBoundingClientRect();
        return {sx: (event.clientX - box.left) / box.width, sy: (event.clientY - box.top) / box.height,
          aspect: box.width / box.height};
      }

      function worldPreview(point) {
        if (!scope.response.active) return;
        emsCommand('commandScene', Object.assign({incidentId: scope.response.incidentId, action: 'preview', quiet: true,
          clear: !point, kind: command.kind, item: command.item, angle: command.angle}, point));
      }

      function sceneCameraMove() {
        emsCommand('commandScene', Object.assign({incidentId: scope.response.incidentId, action: 'view', quiet: true},
          viewParameters(scope.response.scene.view)));
      }

      function dollySceneCamera(amount) {
        var tilt = command.tilt * Math.PI / 180;
        return moveFreeCamera(0, amount * Math.sin(tilt), -amount * Math.cos(tilt));
      }

      function turnSceneLeftGesture(gesture) {
        if (!gesture.moved || gesture.latestX == null) return;
        command.heading = (command.heading - (gesture.latestX - gesture.x) * .3) % 360;
        tiltSceneCamera(-(gesture.latestY - gesture.y) * .23);
        gesture.x = gesture.latestX;
        gesture.y = gesture.latestY;
        sceneCameraMove();
      }

      function finishSceneLeft(gesture, point) {
        if (gesture.cancelled || gesture.finished || command.mode !== 'scene') return;
        if (gesture.picking) { gesture.drop = point; return; }
        gesture.finished = true;
        if (gesture.item) {
          if (gesture.moved) commitDrag(gesture, point);
        } else if (!gesture.moved && gesture.placeKind) {
          commandEngine('drop', Object.assign({kind: gesture.placeKind, angle: command.angle}, point), function () {
            worldPreview(point);
          });
        }
      }

      function cancelSceneGesture() {
        if (!sceneGesture) return;
        sceneGesture.cancelled = true;
        sceneGesture = null;
        worldPreview(null);
      }

      var nativeMouseState = null, nativeMouseLiveUntil = 0, lastWorldDomAt = 0;
      var rawMouse = {sx: .5, sy: .5, left: false, middle: false, right: false};
      var nativeMouseModifiers = {}, rawMouseStarted = false;
      function handleNativeMouse(event, data) {
        if (data && !data.raw && !data.reset) {
          nativeMouseModifiers = {shift: data.shift, ctrl: data.ctrl, alt: data.alt};
          if (!rawMouseStarted) { rawMouse.sx = data.sx; rawMouse.sy = data.sy; }
          if (!data.wheel) return;
          data = Object.assign({}, rawMouse, nativeMouseModifiers, {wheel: data.wheel});
        }
        if (!data || data.reset || command.mode !== 'scene' || command.gameMenu || ems.open || ems.historyOpen ||
            scope.fullscreen || scope.responseSettingsOpen || ems.resetPrompt || command.catalogOpen) {
          nativeMouseState = null;
          if (sceneGesture && sceneGesture.nativeBridge) cancelSceneGesture();
          return;
        }
        nativeMouseLiveUntil = Date.now() + 120;
        var previous = nativeMouseState;
        nativeMouseState = data;
        if (!previous) previous = {sx: data.sx, sy: data.sy, left: false, right: false, middle: false};
        var world = portalRoot.querySelector('.injury-gm-world');
        if (!world || !world.getClientRects().length) return;
        var x = data.sx * window.innerWidth, y = data.sy * window.innerHeight;
        var hit = document.elementFromPoint(x, y);
        var overWorld = hit && hit.closest && hit.closest('.injury-gm-world') === world;
        if (!overWorld && !sceneGesture) { worldPreview(null); return; }
        if (Date.now() - lastWorldDomAt < 70) return;
        function send(type, button, deltaY) {
          sceneWorldEvent({type: type, target: world, pointerId: 77124, clientX: x, clientY: y,
            button: button, deltaY: deltaY || 0, shiftKey: data.shift, ctrlKey: data.ctrl, altKey: data.alt,
            nativeBridge: true, preventDefault: function () {}});
        }
        [['left', 0], ['middle', 1], ['right', 2]].forEach(function (entry) {
          if (data[entry[0]] && !previous[entry[0]]) send('pointerdown', entry[1]);
        });
        if (data.sx !== previous.sx || data.sy !== previous.sy) send('pointermove', 0);
        [['left', 0], ['middle', 1], ['right', 2]].forEach(function (entry) {
          if (!data[entry[0]] && previous[entry[0]]) send('pointerup', entry[1]);
        });
        if (data.wheel) send('wheel', 0, -data.wheel * 120);
      }
      scope.$on('CrashSceneNativeMouse', handleNativeMouse);
      scope.$watch(function () { return command.mode + ':' + command.gameMenu; }, function () {
        nativeMouseState = null;
        rawMouse.left = rawMouse.middle = rawMouse.right = false;
        rawMouseStarted = false;
      });

      function sceneWorldEvent(event) {
        if (!event.nativeBridge && event.isTrusted) {
          if (Date.now() < nativeMouseLiveUntil) return;
          lastWorldDomAt = Date.now();
        }
        if (event.type === 'lostpointercapture') {
          if (sceneGesture && event.pointerId === sceneGesture.id) cancelSceneGesture();
          return;
        }
        var target = event.target.closest && event.target.closest('.injury-gm-world');
        if (!target || command.mode !== 'scene' || !scope.response.scene || ems.resetPrompt) return;
        if (event.type === 'contextmenu') { event.preventDefault(); return; }
        var point = worldCoordinates(event, target);
        if (event.type === 'pointerdown') {
          if (command.pending || command.catalogOpen || sceneGesture || event.button > 2) return;
          if (command.padActive) scope.$applyAsync(function () {
            command.padActive = false;
            command.padCarrying = false;
          });
          var gesture = sceneGesture = {id: event.pointerId, button: event.button, x: event.clientX, y: event.clientY,
            item: null, moved: false, nativeBridge: event.nativeBridge, placeKind: command.tool === 'place' ? command.kind : null};
          event.preventDefault();
          if (target.setPointerCapture) {
            try { target.setPointerCapture(event.pointerId); } catch (error) {
              if (error.name !== 'NotFoundError') throw error;
            }
          }
          if (event.button === 0) {
            gesture.picking = true;
            scope.$applyAsync(function () {
              commandEngine('pick', Object.assign({optional: true}, point), function (item) {
                gesture.picking = false;
                if (gesture.cancelled || command.mode !== 'scene') return;
                gesture.item = item.id || null;
                if (item.id) {
                  command.tool = 'grab';
                  command.kind = item.kind;
                  command.item = item.id;
                  command.angle = item.angle;
                  worldPreview(null);
                } else {
                  if (!gesture.placeKind) command.item = null;
                  turnSceneLeftGesture(gesture);
                }
                if (gesture.drop) finishSceneLeft(gesture, gesture.drop);
              });
            });
          }
        } else if (event.type === 'pointermove') {
          var active = sceneGesture;
          if (active && event.pointerId !== active.id) return;
          if (active) { active.latestX = event.clientX; active.latestY = event.clientY; }
          if (active && active.button === 0 && Math.hypot(event.clientX - active.x, event.clientY - active.y) > 5) active.moved = true;
          var turningLeft = active && active.button === 0 && active.moved && !active.picking && !active.item;
          if (active && (active.button !== 0 || turningLeft)) {
            var dx = event.clientX - active.x, dy = event.clientY - active.y;
            if (dx || dy) active.moved = true;
            if ((active.button === 2 || turningLeft) && !event.shiftKey) {
              command.heading = (command.heading - dx * .3) % 360;
              tiltSceneCamera(-dy * .23);
            } else {
              var radians = command.heading * Math.PI / 180, scale = Math.max(2, command.zoom) / target.clientHeight;
              if (!moveFreeCamera(-dx * scale, dy * scale, 0)) {
                command.panX += (dy * Math.sin(radians) - dx * Math.cos(radians)) * scale;
                command.panY += (dy * Math.cos(radians) + dx * Math.sin(radians)) * scale;
              }
            }
            active.x = event.clientX; active.y = event.clientY;
          } else if (active && Math.hypot(event.clientX - active.x, event.clientY - active.y) > 5) active.moved = true;
          var now = Date.now();
          if (now - lastWorldUpdate < 48) return;
          lastWorldUpdate = now;
          if (active && (active.button !== 0 || turningLeft)) sceneCameraMove();
          else if (!command.catalogOpen && (command.tool === 'place' || active && active.item)) worldPreview(point);
          scope.$applyAsync(refreshCommandMap);
        } else if (event.type === 'pointerup' || event.type === 'pointercancel') {
          var finished = sceneGesture;
          if (!finished || event.pointerId !== finished.id) return;
          sceneGesture = null;
          if (event.type === 'pointercancel') { finished.cancelled = true; worldPreview(null); return; }
          if (finished.button !== 0) {
            if (finished.button === 2 && !finished.moved) scope.$applyAsync(scope.cancelScenePlacement);
            else sceneCameraMove();
            return;
          }
          scope.$applyAsync(function () { finishSceneLeft(finished, point); });
        } else if (event.type === 'wheel') {
          event.preventDefault();
          if (!event.deltaY) return;
          if (event.ctrlKey) {
            if (raiseSceneCamera(event.deltaY < 0 ? 1 : -1)) sceneCameraMove();
          } else if (event.shiftKey && (command.item || command.tool === 'place')) {
            scope.rotateSceneEquipment(event.deltaY > 0 ? 15 : -15);
            if (command.item && !sceneGesture) {
              scope.$applyAsync(function () { commandEngine('rotate', {item: command.item, angle: command.angle}); });
            } else worldPreview(point);
          } else if (event.altKey) {
            command.flightSpeed = Math.max(1, Math.min(200, command.flightSpeed * (event.deltaY < 0 ? 1.2 : 1 / 1.2)));
          } else if (scope.response.scene.view === 'overhead') {
            if (dollySceneCamera((event.deltaY < 0 ? 1 : -1) * Math.max(1, command.flightSpeed * .4))) sceneCameraMove();
          } else if (scaleSceneZoom(event.deltaY > 0 ? 1.1 : 1 / 1.1)) sceneCameraMove();
          scope.$applyAsync();
        } else if (event.type === 'pointerout' && !sceneGesture) worldPreview(null);
      }

      function commitDrag(gesture, point) {
        if (gesture.item) commandEngine('drop', Object.assign({item: gesture.item, angle: command.angle}, point));
      }

      scope.sceneMapClick = function (event) {
        var box = event.currentTarget.getBoundingClientRect();
        var range = commandMap && commandMap.range || 84;
        command.x = Math.round((2 * (event.clientX - box.left) / box.width - 1) * range * 10) / 10;
        command.y = Math.round((1 - 2 * (event.clientY - box.top) / box.height) * range * 10) / 10;
        refreshCommandMap();
      };

      scope.sceneMapKey = function (event) {
        var offset = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, 2], ArrowDown: [0, -2] }[event.key];
        if (offset) {
          event.preventDefault();
          command.x = Math.max(-84, Math.min(84, command.x + offset[0]));
          command.y = Math.max(-84, Math.min(84, command.y + offset[1]));
          refreshCommandMap();
        } else if (event.key === 'Enter') {
          event.preventDefault();
          scope.placeSceneEquipment();
        }
      };

      scope.rotateSceneEquipment = function (amount) {
        command.angle = (command.angle + amount + 360) % 360;
        refreshCommandMap();
      };

      scope.rotateSceneSelection = function (amount) {
        scope.rotateSceneEquipment(amount);
        if (command.item && !command.padCarrying && !sceneGesture) {
          commandEngine('rotate', {item: command.item, angle: command.angle});
        }
      };

      scope.placeSceneEquipment = function () {
        commandEngine('place', { kind: command.kind, item: command.item, x: command.x, y: command.y, angle: command.angle });
      };

      scope.removeSceneEquipment = function () {
        if (command.item) commandEngine('remove', { item: command.item }, function () { command.item = null; });
      };

      scope.runSceneTool = function (action) {
        commandEngine(action, { door: command.door });
      };

      scope.openSceneTreatment = function (unit) {
        if (!scope.response.atScene) return;
        scope.emsOpen();
        if (unit) scope.emsSelectUnit(unit);
      };

      scope.reviewSceneCrash = function () {
        function open() {
          commandMode('');
          scope.openReport();
          scope.selectInjuryReportTab('reconstruction');
        }
        if (scope.response.scene && scope.response.scene.view !== 'driver') {
          commandEngine('view', { view: 'driver' }, open);
        } else open();
      };

      scope.sceneToolProgress = function () {
        var tool = scope.response.scene && scope.response.scene.tool;
        if (!tool) return 0;
        return Math.min(100, Math.max(0, 100 * (scope.response.clock - tool.started) / (tool.endsAt - tool.started)));
      };

      scope.sceneToolStage = function () {
        var tool = scope.response.scene && scope.response.scene.tool;
        if (!tool) return '';
        var progress = scope.sceneToolProgress();
        if (tool.door) return progress < 32 ? 'Positioning the hydraulic spreader' :
          progress < 80 ? 'Spreading the door away from the frame' : 'Checking the opening for access';
        return progress < 50 ? 'Checking the vehicle for movement' : 'Securing the vehicle for extrication';
      };

      function refreshCommandMap() {
        if (commandCanvasFrame) window.cancelAnimationFrame(commandCanvasFrame);
        commandCanvasFrame = window.requestAnimationFrame(function () {
          commandCanvasFrame = null;
          var canvas = portalRoot.querySelector('.injury-command-map');
          if (!canvas || command.mode !== 'scene') return;
          var ctx = canvas.getContext('2d'), size = canvas.width, center = size / 2;
          var range = commandMap && commandMap.range || 84;
          var scale = center / range;
          function x(value) { return center + value * scale; }
          function y(value) { return center - value * scale; }
          ctx.fillStyle = '#101b23';
          ctx.fillRect(0, 0, size, size);
          ctx.strokeStyle = '#233643';
          ctx.lineWidth = 1;
          for (var tick = -80; tick <= 80; tick += 20) {
            ctx.beginPath();
            ctx.moveTo(x(tick), 0); ctx.lineTo(x(tick), size);
            ctx.moveTo(0, y(tick)); ctx.lineTo(size, y(tick));
            ctx.stroke();
          }
          (commandMap && commandMap.roads || []).forEach(function (road) {
            ctx.beginPath();
            ctx.moveTo(x(road[0]), y(road[1]));
            ctx.lineTo(x(road[2]), y(road[3]));
            ctx.lineCap = 'round';
            ctx.lineWidth = Math.max(3, road[4] * scale * 1.6);
            ctx.strokeStyle = '#364b58';
            ctx.stroke();
          });
          ctx.fillStyle = '#edf4fa';
          ctx.fillRect(x(commandMap && commandMap.x || 0) - 4, y(commandMap && commandMap.y || 0) - 4, 8, 8);
          var props = scope.response.scene && scope.response.scene.props;
          (Array.isArray(props) ? props : []).forEach(function (item) {
            ctx.beginPath();
            ctx.arc(x(item.x), y(item.y), command.item === item.id ? 6 : 4, 0, Math.PI * 2);
            ctx.fillStyle = item.kind === 'flare' ? '#ff624f' : item.kind === 'barrier' ? '#ffe279' : '#ffa557';
            ctx.fill();
          });
          ctx.strokeStyle = '#a1f9ee';
          ctx.lineWidth = 2;
          var crossX = x(command.x), crossY = y(command.y);
          ctx.beginPath();
          ctx.arc(crossX, crossY, 9, 0, Math.PI * 2);
          ctx.moveTo(crossX - 14, crossY); ctx.lineTo(crossX + 14, crossY);
          ctx.moveTo(crossX, crossY - 14); ctx.lineTo(crossX, crossY + 14);
          ctx.stroke();
        });
      }

      scope.$on('CrashEmergencyResponse', function (event, data) {
        if (staleInstance() || !data) return;
        if (Array.isArray(data.unitRoster) && command.rosterSource !== data.unitRoster.length) {
          command.rosterSource = data.unitRoster.length;
          command.unitKeys = data.unitRoster.map(function (unit) {
            command.unitRoster[unit.key] = unit;
            return unit.key;
          });
        }
        var changed = data.incidentId !== commandIncident;
        var newCrash = data.crash && data.incidentId !== crashSeen;
        if (newCrash) crashSeen = data.incidentId;
        if (changed) {
          if (dispatchRequest && dispatchRequest.incidentId) clearDispatchRequest();
          commandIncident = data.incidentId;
          commandMap = null;
          command.item = null;
          command.catalog = [];
          command.catalogOpen = false;
          command.catalogPage = 0;
          command.dispatchLogOpen = false;
          releaseCommandRequest();
          command.freeX = command.freeY = command.freeZ = undefined;
          command.panX = command.panY = 0;
          command.heading = command.tilt = command.elevation = 0;
          command.zoom = 72;
          command.x = command.y = 0;
        }
        var incomingCamera = data.scene && data.scene.camera;
        if (incomingCamera && incomingCamera.free && !isFinite(command.freeX)) {
          command.freeX = incomingCamera.cx; command.freeY = incomingCamera.cy; command.freeZ = incomingCamera.cz;
        }
        var view = data.scene && data.scene.view;
        if (view !== command.sceneView) {
          command.sceneView = view;
          command.sceneTools = view === 'ground' ? 'rescue' : 'traffic';
        }
        var units = Object.values(data.units || {});
        command.arrivedCount = units.filter(function (unit) { return unit.status === 'on_scene'; }).length;
        command.enRouteCount = units.filter(function (unit) { return unit.status === 'dispatching' || unit.status === 'responding'; }).length;
        command.patientCount = Object.keys(data.patients || {}).length;
        command.deceasedCount = Object.keys(data.patients || {}).filter(function (key) {
          return data.patients[key].dead;
        }).length;
        command.injuredCount = Object.keys(data.patients || {}).filter(function (key) {
          return data.patients[key].injured && !data.patients[key].dead;
        }).length;
        if (!data.active && command.mode === 'scene') commandMode('');
        if ((!command.mode || newCrash) && data.scene && data.scene.view !== 'driver' && !scope.injuryReplayPlayback) {
          var camera = data.scene.camera;
          if (camera) {
            command.panX = camera.x; command.panY = camera.y;
            command.heading = camera.heading; command.tilt = camera.tilt; command.zoom = camera.zoom;
            command.elevation = camera.elevation || 0;
            command.freeX = camera.cx; command.freeY = camera.cy; command.freeZ = camera.cz;
          }
          commandMode('scene');
          loadCommandMap();
        }
        if (command.mode === 'scene') refreshCommandMap();
      });

      scope.$watch('injuryReplayPlayback', function (active) {
        if (active && command.mode) commandMode('');
      });
      function commandEscape(event) {
        var inScene = command.mode === 'scene' && !command.gameMenu && !ems.open && !ems.historyOpen && !scope.fullscreen &&
          !scope.responseSettingsOpen && !ems.resetPrompt && !/^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
        var key = String(event.key || '').toLowerCase();
        if (inScene && !event.repeat && (key === 'tab' || key === 'i' || key === 'v' || key === 'f')) {
          event.preventDefault();
          scope.$applyAsync(function () {
            if (key === 'tab') scope.toggleSceneCatalog();
            else if (key === 'i') command.hudHidden = !command.hudHidden;
            else if (key === 'v') scope.openDispatchDesk();
            else scope.adjustSceneCamera('recenter');
          });
          return;
        }
        var canEdit = command.mode === 'scene' && !command.gameMenu && !command.catalogOpen && !ems.open &&
          !scope.fullscreen && !ems.historyOpen && !scope.responseSettingsOpen &&
          scope.injuryEffectsInGame !== false && !/^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
        if (canEdit && event.key === 'Delete' && command.item) {
          event.preventDefault();
          scope.$evalAsync(scope.removeSceneEquipment);
        }
        if (canEdit && (event.key === '[' || event.key === ']')) {
          event.preventDefault();
          scope.$applyAsync(function () {
            scope.rotateSceneSelection(event.key === '[' ? -15 : 15);
          });
        }
        if (canEdit && flightKey(event, true)) return;
        if (event.key === 'Escape' && command.mode && !command.gameMenu && !ems.open && !scope.fullscreen && !ems.historyOpen && !scope.responseSettingsOpen &&
            scope.injuryEffectsInGame !== false) {
          event.preventDefault();
          scope.$evalAsync(function () {
            if (ems.resetPrompt) scope.cancelEmsSceneReset();
            else if (command.mode !== 'scene' || !scope.cancelScenePlacement()) scope.closeSceneCommand();
          });
        }
      }
      var flightKeys = {}, flightFrame = null, flightTime = null;
      function clearFlightInput() {
        flightKeys = {}; flightTime = null;
        if (flightFrame != null) window.cancelAnimationFrame(flightFrame);
        flightFrame = null;
      }
      function flightKey(event, down) {
        var key = String(event.key || '').toLowerCase();
        if (!/^(w|a|s|d|q|z|shift)$/.test(key) || !padInWorld()) return false;
        flightKeys[key] = down;
        event.preventDefault();
        if (down && flightFrame == null) flightFrame = window.requestAnimationFrame(flightCameraFrame);
        return true;
      }
      function flightKeyUp(event) { flightKey(event, false); }
      function flightCameraFrame(timestamp) {
        flightFrame = null;
        if (!padInWorld() || !Object.keys(flightKeys).some(function (key) { return key !== 'shift' && flightKeys[key]; })) {
          flightTime = null; return;
        }
        var dt = flightTime == null ? 1 / 60 : Math.min(.065, (timestamp - flightTime) / 1000);
        if (flightTime != null && timestamp - flightTime < 30) {
          flightFrame = window.requestAnimationFrame(flightCameraFrame); return;
        }
        flightTime = timestamp;
        var right = Number(!!flightKeys.d) - Number(!!flightKeys.a);
        var forward = Number(!!flightKeys.w) - Number(!!flightKeys.s);
        var vertical = Number(!!flightKeys.q) - Number(!!flightKeys.z);
        var length = Math.hypot(right, forward, vertical) || 1;
        var step = command.flightSpeed * (flightKeys.shift ? 3 : 1) * dt / length;
        if (moveFreeCamera(right * step, forward * step, vertical * step)) sceneCameraMove();
        flightFrame = window.requestAnimationFrame(flightCameraFrame);
      }
      document.addEventListener('keyup', flightKeyUp);
      window.addEventListener('blur', clearFlightInput);
      scope.$watch(padInWorld, clearFlightInput);
      scope.$on('$destroy', function () {
        clearFlightInput();
        document.removeEventListener('keyup', flightKeyUp);
        window.removeEventListener('blur', clearFlightInput);
      });
      var worldEvents = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture', 'pointerout', 'wheel', 'contextmenu'];
      worldEvents.forEach(function (name) { document.addEventListener(name, sceneWorldEvent, {passive: false}); });
      document.addEventListener('keydown', commandEscape);
      window.addEventListener('blur', cancelSceneGesture);
      scope.$on('$destroy', function () {
        worldEvents.forEach(function (name) { document.removeEventListener(name, sceneWorldEvent); });
        document.removeEventListener('keydown', commandEscape);
        window.removeEventListener('blur', cancelSceneGesture);
        releaseCommandRequest();
        clearDispatchRequest();
        if (commandCanvasFrame) window.cancelAnimationFrame(commandCanvasFrame);
        appRootEl.classList.remove('injury-command-open');
        if (!staleInstance()) document.body.classList.remove('cip-gm-active');
      });
