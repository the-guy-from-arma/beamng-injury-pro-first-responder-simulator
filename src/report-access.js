      scope.injuryHasCurrentReport = function () { return !!lastFullReport; };

      function setFullReportOpen(open) {
        if (scope.fullscreen === open) return;
        scope.fullscreen = open;
        applyFullscreenDom(open);
        trackTimeout($timeout(paintReportFigures, 0));
      }

      function showLiveCrashReport(key) {
        if (lastFullReport && scope.hudState !== 'report') {
          pendingTimeouts.forEach(function (timer) { $timeout.cancel(timer); });
          pendingTimeouts = [];
          pendingSettleTimeout = null;
          flattenReportInjuries(lastFullReport).forEach(landInjury);
          enterReportState(lastFullReport);
        }
        if (key) scope.selectedReportSeat = key;
        if (scope.deathFadeActive) {
          scope.viewingReportPostMortem = true;
          scope.deathScreenDismissed = true;
        }
        setFullReportOpen(true);
      }

      scope.openReport = function (key) {
        if (!lastFullReport && !(scope.response && scope.response.crash) &&
            Array.isArray(sceneRecords) && sceneRecords.length) {
          scope.openCrashHistory(sceneRecords[0]);
          return;
        }
        showLiveCrashReport(key);
      };

      scope.toggleFullscreen = function () {
        if (scope.fullscreen) setFullReportOpen(false);
        else scope.openReport();
      };

      scope.openDeathReport = function () {
        if (scope.deathFadeActive) showLiveCrashReport();
      };

      scope.openHistoryFromReport = function () {
        setFullReportOpen(false);
        scope.openCrashHistory();
      };
