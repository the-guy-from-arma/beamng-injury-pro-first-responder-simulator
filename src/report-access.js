      scope.savedFullReport = null;
      scope.injuryHasCurrentReport = function () { return !!lastFullReport && !scope.savedFullReport; };
      scope.reportMonitorViews = function () {
        var saved = scope.savedFullReport;
        if (!scope.fullscreen || (saved ? saved.tab : scope.injuryReport.tab) !== 'occupants') return [];
        return [saved ? saved.monitor : scope.injuryVitals];
      };

      function setFullReportOpen(open) {
        if (open) scope.closeCrashHistory();
        else scope.savedFullReport = null;
        if (scope.fullscreen === open) {
          if (open) trackTimeout($timeout(paintReportFigures, 0));
          return;
        }
        scope.fullscreen = open;
        applyFullscreenDom(open);
        trackTimeout($timeout(paintReportFigures, 0));
      }

      function showLiveCrashReport(key) {
        scope.savedFullReport = null;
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
        if (!lastFullReport && Array.isArray(sceneRecords)) {
          var response = scope.response || {};
          var record = response.active && response.crash
            ? sceneRecords.find(function (item) { return item.key === response.recordKey; })
            : sceneRecords[0];
          if (record) {
            scope.openSavedFullReport(record, key);
            return;
          }
        }
        showLiveCrashReport(key);
      };

      scope.openSavedFullReport = function (record, key) {
        if (!record) return;
        scope.savedFullReport = {record: record, tab: 'occupants', seatKey: key, page: 0,
          monitor: buildSavedReportMonitor(record)};
        refreshSavedFullReport();
        setFullReportOpen(true);
      };

      function refreshSavedFullReport() {
        var report = scope.savedFullReport;
        var section = report.tab === 'reconstruction' ? 'impact' : report.tab;
        report.model = window.BeamNGHistoryViewer.build(report.record, section, report.seatKey, {
          width: window.innerWidth || 1440,
          height: window.innerHeight || 900
        });
        var seat = report.model.seat;
        report.seatKey = seat.key || seat.label;
        var monitor = report.monitor;
        monitor.seat = monitor.seats.find(function (item) { return item.key === report.seatKey; }) || null;
        monitor.current = monitor.seat ? monitor.bySeat[monitor.seat.key] : null;
        report.page = Math.min(report.model.pages.length - 1, Math.max(0, report.page));
      }

      scope.selectFullReportTab = function (tab) {
        var report = scope.savedFullReport;
        if (!report) {
          scope.selectInjuryReportTab(tab);
          return;
        }
        report.tab = tab;
        report.page = 0;
        refreshSavedFullReport();
      };

      scope.selectSavedReportSeat = function (key) {
        var report = scope.savedFullReport;
        report.tab = 'occupants';
        report.seatKey = key;
        report.page = 0;
        refreshSavedFullReport();
      };

      scope.stepSavedFullReport = function (step) {
        var report = scope.savedFullReport;
        report.page = Math.min(report.model.pages.length - 1, Math.max(0, report.page + step));
      };

      scope.toggleFullscreen = function () {
        if (scope.fullscreen) setFullReportOpen(false);
        else scope.openReport();
      };

      scope.openDeathReport = function () {
        if (scope.deathFadeActive) showLiveCrashReport();
      };
