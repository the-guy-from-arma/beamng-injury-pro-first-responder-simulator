      var tinnitusLoad = null;

      function startRingingTone() {
        if (ringingSourceNode || tinnitusLoad || !scope.injuryTinnitus.enabled ||
            !scope.injuryTinnitus.volume || !scope.realisticMode || scope.deathFadeActive || ringingFraction <= 0) return;
        var ctx = ensureRingingAudioContext();
        if (!ctx) return;
        if (ctx.state === 'suspended') ctx.resume().catch(function () {});
        var pending = {};
        tinnitusLoad = pending;
        loadRingingBuffer().then(function (buffer) {
          if (tinnitusLoad !== pending) return;
          tinnitusLoad = null;
          if (!buffer || ringingSourceNode || !scope.injuryTinnitus.enabled ||
              !scope.injuryTinnitus.volume || !scope.realisticMode || scope.deathFadeActive || ringingFraction <= 0) return;
          var source = ctx.createBufferSource();
          var gain = ctx.createGain();
          source.buffer = buffer;
          source.loop = true;
          gain.gain.value = 0;
          source.connect(gain);
          gain.connect(ctx.destination);
          ringingSourceNode = source;
          ringingGainNode = gain;
          source.start();
          updateRingingGain(ringingFraction);
        });
      }

      function updateRingingGain(fraction) {
        if (!scope.injuryTinnitus.enabled || !scope.injuryTinnitus.volume || scope.deathFadeActive) {
          stopRingingTone();
          return;
        }
        if (!ringingGainNode) {
          if (!simPaused && fraction > 0) startRingingTone();
          return;
        }
        var now = ringingAudioCtx.currentTime;
        var target = simPaused ? 0 : Math.max(0, Math.min(1, fraction)) *
          RINGING_TONE_PEAK_GAIN * gameMasterVolume * scope.injuryTinnitus.volume / 100;
        ringingGainNode.gain.cancelScheduledValues(now);
        ringingGainNode.gain.setTargetAtTime(target, now, .035);
      }
