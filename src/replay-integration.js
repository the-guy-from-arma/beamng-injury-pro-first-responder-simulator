      var replayApi = window.bngApi;
      var replaySeekAt = 0;
      var replayRetentionKey = 'beamngInjuryEffects.deleteViewedReplay';
      scope.injuryReplay = {
        state: 'inactive', files: [], selected: '', postRoll: 8, position: 0, positionSeconds: 0,
        speed: 1, speedSlider: 11, speeds: [.001, .002, .005, .01, .02, .031, .063, .125, .25, .5, .75, 1, 1.5, 2, 4, 8],
        deleteViewed: injuryEffectsApi.readPreference(injuryEffectsStorage, replayRetentionKey, false) === true
      };
      scope.saveReplayRetention = function () {
        injuryEffectsApi.savePreference(injuryEffectsStorage, replayRetentionKey, scope.injuryReplay.deleteViewed);
      };
      function saveSceneReplay(callback) {
        var r = scope.injuryReplay;
        if (r.state !== 'recording') {
          callback(r.sceneReplay && r.files.some(function (file) { return file.filename === r.sceneReplay; }) ? r.sceneReplay : '');
          return;
        }
        replayApi.engineLua('extensions.beamngInjuryReplay and extensions.beamngInjuryReplay.saveForScene()', function (file) {
          if (!staleInstance()) scope.$evalAsync(function () { callback(typeof file === 'string' ? file : null); });
        });
      }
      scope.fatalReplayAvailable = function () {
        var r = scope.injuryReplay;
        return r.state === 'recording' ||
          !!(r.sceneReplay && r.files.some(function (file) { return file.filename === r.sceneReplay; }));
      };
      scope.viewFatalReplay = function () {
        if (!scope.fatalReplayAvailable()) return;
        saveSceneReplay(function (file) {
          if (file) scope.runInjuryReplay('watch', file);
          else {
            scope.openDeathReport();
            scope.selectInjuryReportTab('replay');
          }
        });
      };

      function applyNativeReplayState(data) {
        if (!data) return;
        var r = scope.injuryReplay;
        var wasPlayback = r.state === 'playback';
        r.state = data.state || 'inactive';
        r.paused = data.paused === true;
        r.totalSeconds = Number(data.totalSeconds) || 0;
        r.speed = Number(data.speed) || 1;
        r.speedSlider = r.speeds.reduce(function (best, speed, index) {
          return Math.abs(Math.log(speed / r.speed)) < Math.abs(Math.log(r.speeds[best] / r.speed)) ? index : best;
        }, 0);
        r.filename = (data.loadedFile || '').split('/').pop();
        var nativePosition = Number(data.positionSeconds) || 0;
        if (wasPlayback !== (r.state === 'playback') || Date.now() - replaySeekAt > 450 ||
            Math.abs(nativePosition - r.positionSeconds) < .12) {
          r.positionSeconds = nativePosition;
          r.position = r.totalSeconds > 0 ? Math.min(1, r.positionSeconds / r.totalSeconds) : 0;
          var slider = portalRoot.querySelector('.injury-native-replay-slider');
          if (slider && !slider.matches(':active')) slider.valueAsNumber = r.position;
        }
        scope.injuryReplayPlayback = r.state === 'playback';
        if (wasPlayback !== scope.injuryReplayPlayback) {
          portalRoot.classList.toggle('injury-replay-playing', scope.injuryReplayPlayback);
          updateRingingGain(ringingFraction);
          sendRealisticAudioState({ dead: scope.deathFadeActive, unconscious: isCurrentlyUnconscious() });
          if (scope.injuryReplayPlayback) {
            r.mini = true;
            if (scope.fullscreen) scope.toggleFullscreen();
            if (typeof stopDeathMonitor === 'function') stopDeathMonitor();
          } else if (r.mini) scope.refreshInjuryReplays();
        }
      }

      scope.$on('replayStateChanged', function (event, data) {
        if (!staleInstance()) applyNativeReplayState(data);
      });
      scope.$on('BeamNGInjuryReplay', function (event, data) {
        if (staleInstance() || !data) return;
        var r = scope.injuryReplay;
        if (data.reset) r.mini = false;
        if (data.completedCrashReplay && typeof recordCrash === 'function') recordCrash('Open', data.completedCrashReplay);
        applyNativeReplayState(data.state);
        r.armed = data.armed === true;
        r.afterImpact = data.afterImpact === true;
        var savedNewFile = data.lastSaved && data.lastSaved !== r.lastSaved;
        r.lastSaved = data.lastSaved || '';
        r.sceneReplay = data.sceneReplay || '';
        r.error = data.error || null;
        if (data.files) {
          r.files = Array.isArray(data.files) ? data.files : [];
          if (savedNewFile && r.files.some(function (file) { return file.filename === r.lastSaved; })) r.selected = r.lastSaved;
          else if (!r.files.some(function (file) { return file.filename === r.selected; })) r.selected = r.files.length ? r.files[0].filename : '';
        }
      });

      scope.refreshInjuryReplays = function () {
        if (replayApi && replayApi.engineLua) replayApi.engineLua(
          "extensions.load('beamngInjuryReplay'); if extensions.beamngInjuryReplay then setExtensionUnloadMode('beamngInjuryReplay','manual'); extensions.beamngInjuryReplay.requestStatus() end"
        );
      };
      scope.toggleInjuryReplayMini = function () {
        scope.injuryReplay.mini = !scope.injuryReplay.mini;
        if (scope.injuryReplay.mini) scope.refreshInjuryReplays();
      };
      scope.runInjuryReplay = function (action, value) {
        var r = scope.injuryReplay;
        if (!replayApi || !replayApi.engineLua || !replayApi.serializeToLua) return;
        r.error = null;
        var returning = action === 'returnToGame';
        if (returning) value = r.deleteViewed === true;
        var showReplay = action === 'watch' || (action === 'pause' && r.state === 'playback' && r.paused);
        if (action === 'seek') replaySeekAt = Date.now();
        if (action === 'library' && scope.fullscreen) scope.toggleFullscreen();
        replayApi.engineLua('extensions.beamngInjuryReplay and extensions.beamngInjuryReplay.command(' +
          replayApi.serializeToLua(action) + ',' + (value == null ? 'nil' : replayApi.serializeToLua(value)) + ')',
        function (accepted) {
          if (staleInstance() || accepted !== true || (!showReplay && !returning)) return;
          scope.$evalAsync(function () {
            r.mini = !returning;
            if (scope.fullscreen) scope.toggleFullscreen();
            if (showReplay && scope.damagePanelOpen === false && typeof scope.toggleDamagePanel === 'function') scope.toggleDamagePanel();
          });
        });
      };
      function onReplaySliderChange(event) {
        var slider = event.target;
        if (!slider.classList.contains('injury-native-replay-slider') || !Number.isFinite(slider.valueAsNumber)) return;
        var position = slider.valueAsNumber;
        scope.$evalAsync(function () {
          var r = scope.injuryReplay;
          if (staleInstance() || r.state !== 'playback') return;
          r.position = position;
          r.positionSeconds = position * r.totalSeconds;
          scope.runInjuryReplay('seek', position);
        });
      }
      function onReplaySpeedInput(event) {
        var slider = event.target;
        if (!slider.classList.contains('injury-native-replay-speed') || !Number.isFinite(slider.valueAsNumber)) return;
        var index = Math.max(0, Math.min(scope.injuryReplay.speeds.length - 1, Math.round(slider.valueAsNumber)));
        scope.$evalAsync(function () {
          var r = scope.injuryReplay;
          if (staleInstance() || r.state !== 'playback') return;
          r.speedSlider = index;
          r.speed = r.speeds[index];
          scope.runInjuryReplay('speed', r.speed);
        });
      }
      portalRoot.addEventListener('input', onReplaySpeedInput);
      scope.$on('$destroy', function () { portalRoot.removeEventListener('input', onReplaySpeedInput); });
      portalRoot.addEventListener('change', onReplaySliderChange);
      scope.$on('$destroy', function () { portalRoot.removeEventListener('change', onReplaySliderChange); });
      scope.$watch('injuryReport.tab', function (tab) {
        if (tab === 'replay') scope.refreshInjuryReplays();
      });
      if (replayApi && replayApi.engineLua) {
        replayApi.engineLua("if extensions.beamngInjuryReplay and extensions.beamngInjuryReplay.version ~= 7 then extensions.unload('beamngInjuryReplay') end; extensions.load('beamngInjuryReplay'); if extensions.beamngInjuryReplay then setExtensionUnloadMode('beamngInjuryReplay','manual'); extensions.beamngInjuryReplay.requestStatus() end");
      }
