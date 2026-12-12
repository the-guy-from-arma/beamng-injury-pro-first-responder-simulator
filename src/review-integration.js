      var reviewNeedsClockBaseline = false;
      var sceneExposureClock = null;

      function clearSceneExposureClock() {
        if (sceneExposureClock) patientClockS = null;
        sceneExposureClock = null;
      }

      function tickSceneExposure(data) {
        if (!data.active || !data.crash || Number(data.vehicleId) !== Number(currentVehId) ||
            !Number.isFinite(data.clock) || simPaused || scope.injuryReviewPaused || cipReplaying) {
          clearSceneExposureClock();
          return;
        }
        if (!sceneExposureClock || sceneExposureClock.id !== data.incidentId || data.clock < sceneExposureClock.time) {
          sceneExposureClock = {id: data.incidentId, time: data.clock};
          return;
        }
        var elapsed = data.clock - sceneExposureClock.time;
        if (elapsed < .5) return;
        sceneExposureClock.time = data.clock;
        exposureHandler(null, {vehicleId: data.vehicleId, sceneElapsedS: elapsed});
      }

      function syncInjuryPause() {
        var paused = physicsPaused || scope.injuryReviewPaused;
        setSimPaused(paused);
        if (paused) clearSceneExposureClock();
      }

      function skipInjuryReviewExposure(payload) {
        if (cipReplaying) return false;
        if (scope.injuryReviewPaused) return true;
        if (reviewNeedsClockBaseline && Number.isFinite(payload.simulationTimeS)) {
          patientClockS = payload.simulationTimeS;
          reviewNeedsClockBaseline = false;
        }
        return false;
      }

      function setReconstructionHold(active) {
        if (replayApi && replayApi.engineLua) replayApi.engineLua(
          'if extensions.beamngInjuryReplay then extensions.beamngInjuryReplay.setReviewPaused(' + active + ') end'
        );
      }

      scope.$watchGroup(['fullscreen', 'injuryReport.tab', 'injuryReplayPlayback', function () { return !!scope.savedFullReport; }], function () {
        if (staleInstance()) return;
        var reconstructing = scope.fullscreen && !scope.savedFullReport && scope.injuryReport.tab === 'reconstruction';
        var paused = scope.injuryReplayPlayback || reconstructing;
        if (paused && !scope.injuryReviewPaused) reviewNeedsClockBaseline = true;
        if (!paused && scope.injuryReviewPaused && bufferQueue.length && !bufferDrainScheduled) {
          bufferDrainScheduled = true;
          setTimeout(drainBuffers, 0);
        }
        scope.injuryReviewPaused = paused;
        syncInjuryPause();
        setReconstructionHold(reconstructing);
      });
      scope.$on('$destroy', function () { if (!staleInstance()) setReconstructionHold(false); });
