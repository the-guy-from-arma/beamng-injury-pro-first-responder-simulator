      var tinnitusMaster = Number.isFinite(window.__cipTinnitusMaster) ? window.__cipTinnitusMaster : 1;
      var tinnitusPreview = null;

      function hasTinnitusSession() {
        var replay = window.__cipReplayStore;
        return sessionEvents.length > 0 || !!(replay && replay.items && replay.items.length);
      }

      function readTinnitusMaster() {
        if (!window.bngApi || !window.bngApi.engineLua || hasTinnitusSession() || scope.deathFadeActive) return;
        window.bngApi.engineLua("VariableRegistry.get('$pref::SFX::AudioChannelMaster')", function (value) {
          if (value == null || value === '' || hasTinnitusSession()) return;
          var gain = Number(value);
          if (Number.isFinite(gain)) {
            tinnitusMaster = Math.max(0, Math.min(1, gain));
            window.__cipTinnitusMaster = tinnitusMaster;
          }
        });
      }

      scope.$on('SettingsChanged', readTinnitusMaster);
      readTinnitusMaster();

      function unlockInjuryAudio() {
        var ctx = ensureRingingAudioContext();
        if (ctx && ctx.state === 'suspended') ctx.resume().catch(function () {});
        return ctx;
      }

      function stopTinnitusPreview() {
        if (!tinnitusPreview) return;
        var preview = tinnitusPreview;
        tinnitusPreview = null;
        try { preview.stop(); } catch (e) {}
      }

      scope.previewInjuryTinnitus = function () {
        if (!scope.injuryDriverView || scope.injuryReplayPlayback || !scope.injuryTinnitus.enabled || !scope.injuryTinnitus.volume) return;
        var ctx = unlockInjuryAudio();
        if (!ctx) return;
        stopTinnitusPreview();
        var source = ctx.createOscillator();
        var gain = ctx.createGain();
        var now = ctx.currentTime;
        var volume = RINGING_TONE_PEAK_GAIN * tinnitusMaster * scope.injuryTinnitus.volume / 100;
        source.frequency.value = 4000;
        source.connect(gain);
        gain.connect(ctx.destination);
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(volume, now + .05);
        gain.gain.setValueAtTime(volume, now + .46);
        gain.gain.linearRampToValueAtTime(0, now + .65);
        tinnitusPreview = source;
        source.onended = function () {
          if (tinnitusPreview === source) tinnitusPreview = null;
          source.disconnect();
          gain.disconnect();
        };
        source.start(now);
        source.stop(now + .65);
      };

      if (typeof document !== 'undefined') {
        document.addEventListener('pointerdown', unlockInjuryAudio, { capture: true, once: true });
        document.addEventListener('keydown', unlockInjuryAudio, { capture: true, once: true });
        scope.$on('$destroy', function () {
          document.removeEventListener('pointerdown', unlockInjuryAudio, true);
          document.removeEventListener('keydown', unlockInjuryAudio, true);
          stopTinnitusPreview();
        });
      }

      function startRingingTone() {
        if (ringingSourceNode || !scope.injuryDriverView || scope.injuryReplayPlayback || !scope.injuryTinnitus.enabled ||
            !scope.injuryTinnitus.volume || !scope.realisticMode || simPaused || scope.deathFadeActive || ringingFraction <= 0) return;
        var ctx = unlockInjuryAudio();
        if (!ctx) return;
        var source = ctx.createOscillator();
        var gain = ctx.createGain();
        source.type = 'sine';
        source.frequency.value = 4000;
        gain.gain.value = 0;
        source.connect(gain);
        gain.connect(ctx.destination);
        ringingSourceNode = source;
        ringingGainNode = gain;
        source.start();
        updateRingingGain(ringingFraction);
      }

      function updateRingingGain(fraction) {
        if (!scope.injuryDriverView || scope.injuryReplayPlayback || !scope.injuryTinnitus.enabled || !scope.injuryTinnitus.volume || scope.deathFadeActive) {
          stopTinnitusPreview();
          stopRingingTone();
          return;
        }
        if (!ringingGainNode) {
          if (!simPaused && fraction > 0) startRingingTone();
          return;
        }
        var now = ringingAudioCtx.currentTime;
        var target = simPaused ? 0 : Math.max(0, Math.min(1, fraction)) *
          RINGING_TONE_PEAK_GAIN * tinnitusMaster * scope.injuryTinnitus.volume / 100;
        ringingGainNode.gain.cancelScheduledValues(now);
        ringingGainNode.gain.setTargetAtTime(target, now, .045);
      }
