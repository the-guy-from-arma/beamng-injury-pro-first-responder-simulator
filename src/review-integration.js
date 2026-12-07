      var reviewNeedsClockBaseline = false;

      function syncInjuryPause() {
        setSimPaused(physicsPaused || scope.injuryReviewPaused);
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

      scope.$watchGroup(['fullscreen', 'injuryReport.tab', 'injuryReplayPlayback'], function () {
        if (staleInstance()) return;
        var reconstructing = scope.fullscreen && scope.injuryReport.tab === 'reconstruction';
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
