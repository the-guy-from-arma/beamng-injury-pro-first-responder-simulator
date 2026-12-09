      var command = scope.sceneCommand = {
        mode: '', x: 0, y: 0, zoom: 72, heading: 0, angle: 0, kind: 'cone',
        kinds: [{ key: 'cone', label: 'Cone' }, { key: 'barrier', label: 'Roadblock' }, { key: 'flare', label: 'Flare' }],
        doors: [{ key: 'FL', label: 'Front left' }, { key: 'FR', label: 'Front right' },
          { key: 'RL', label: 'Rear left' }, { key: 'RR', label: 'Rear right' }],
        door: 'FL', unitKeys: ['police', 'engine', 'ladder', 'ems', 'tow']
      };
      var commandCanvasFrame;
      var commandIncident;
      var commandOffered;
      var commandMap;
      var commandRequest;
      var commandSequence = 0;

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
        else if (data.result === true || request.action === 'map' && data.result && typeof data.result === 'object') {
          if (request.done) request.done(data.result);
        } else command.error = 'BeamNG did not accept the scene command.';
      });

      function commandMode(mode) {
        command.mode = mode;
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

      function loadCommandMap() {
        if (commandMap) return;
        commandEngine('map', {}, function (data) {
          commandMap = data;
          refreshCommandMap();
        });
      }

      scope.openDispatchDesk = function () {
        if (scope.injuryReplayPlayback || scope.fullscreen || scope.response.settings.racingMode) return;
        scope.emsClose();
        commandMode('dispatch');
      };

      scope.dispatchSceneUnits = function () {
        if (!scope.response.active) scope.emsDispatch();
      };

      scope.setSceneView = function (view) {
        commandEngine('view', { view: view, x: command.panX || 0, y: command.panY || 0,
          zoom: command.zoom, heading: command.heading }, function () {
          if (view === 'driver') {
            commandMode('');
          } else {
            commandMode('scene');
            loadCommandMap();
          }
        });
      };

      scope.closeSceneCommand = function () {
        if (scope.response.scene && scope.response.scene.view !== 'driver') scope.setSceneView('driver');
        else commandMode('');
      };

      scope.adjustSceneCamera = function (control, amount) {
        if (command.pending || !scope.response.scene) return;
        if (control === 'recenter') {
          command.panX = 0;
          command.panY = 0;
        } else if (control === 'center') {
          command.panX = Math.max(-55, Math.min(55, command.x));
          command.panY = Math.max(-55, Math.min(55, command.y));
        } else if (control === 'zoom') command.zoom = Math.max(26, Math.min(145, command.zoom + amount));
        else command.heading = (command.heading + amount) % 360;
        scope.setSceneView(scope.response.scene.view);
      };

      scope.selectSceneEquipment = function (kind) {
        command.kind = kind;
        command.item = null;
        command.angle = 0;
        refreshCommandMap();
      };

      scope.selectSceneItem = function (item) {
        command.item = item.id;
        command.kind = item.kind;
        command.angle = item.angle;
        command.x = item.x;
        command.y = item.y;
        refreshCommandMap();
      };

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
        if (data.incidentId !== commandIncident) {
          commandIncident = data.incidentId;
          commandMap = null;
          command.item = null;
          releaseCommandRequest();
          command.panX = command.panY = 0;
          command.x = command.y = 0;
        }
        if (!data.active && command.mode === 'scene') commandMode('');
        if (data.active && command.mode) commandOffered = data.incidentId;
        if (!command.mode && data.scene && data.scene.view !== 'driver' && !scope.injuryReplayPlayback) {
          commandMode('scene');
          loadCommandMap();
        }
        if (data.active && data.scene && !command.mode && !ems.open && !scope.fullscreen && !scope.injuryReplayPlayback &&
            !scope.seatPanelOpen && !scope.settingsOpen && !scope.responseSettingsOpen && !scope.deathFadeActive &&
            scope.injuryEffectsInGame !== false && emsSpeed < 3 && ems.options.dispatchDesk &&
            commandOffered !== data.incidentId) {
          commandOffered = data.incidentId;
          scope.openDispatchDesk();
        }
        if (command.mode === 'scene') refreshCommandMap();
      });

      scope.$watch('injuryReplayPlayback', function (active) {
        if (active && command.mode) commandMode('');
      });
      function commandEscape(event) {
        if (event.key === 'Escape' && command.mode && !ems.open && !scope.fullscreen && !ems.historyOpen &&
            scope.injuryEffectsInGame !== false) {
          event.preventDefault();
          scope.$evalAsync(scope.closeSceneCommand);
        }
      }
      document.addEventListener('keydown', commandEscape);
      scope.$on('$destroy', function () {
        document.removeEventListener('keydown', commandEscape);
        releaseCommandRequest();
        if (commandCanvasFrame) window.cancelAnimationFrame(commandCanvasFrame);
        appRootEl.classList.remove('injury-command-open');
      });
