      scope.savedFullReport = null;
      scope.reportOtherVehicles = { vehicles: [] };
      var otherReportCase = null;

      function liveOtherResponse() {
        var response = scope.response;
        var id = reportVehicleId();
        return id && response && response.active && response.crash && Number(response.vehicleId) === id ? response : null;
      }

      function liveOtherAvailable() {
        var response = liveOtherResponse();
        return response && Object.values(response.vehicles || {}).some(function (vehicle) {
          return vehicle && vehicle.id != null && String(vehicle.id) !== String(response.vehicleId);
        });
      }

      scope.showReportOtherVehicles = function () {
        var saved = scope.savedFullReport;
        return (saved ? saved.tab : scope.injuryReport.tab) === 'otherVehicles';
      };

      function refreshReportOtherVehicles(key, vehicleId) {
        var saved = scope.savedFullReport;
        var response = !saved && liveOtherResponse();
        var current = scope.ems;
        var knownKey = response && response.recordKey || (current &&
          Number(current.activeRecordVehicle) === reportVehicleId() && current.activeRecordKey);
        var archive = saved ? saved.record : !liveOtherAvailable() && knownKey && Array.isArray(sceneRecords)
          && sceneRecords.find(function (record) { return record.key === knownKey; });
        var source = archive || response;
        var incident = saved ? archive : archive && archive.key || response && (knownKey || response.incidentId);
        var selected = incident === otherReportCase ? scope.reportOtherVehicles : {};
        var otherVehicles = window.BeamNGOtherVehicles;
        otherReportCase = incident;
        scope.reportOtherVehicles = otherVehicles.build(source, !!archive,
          vehicleId || (key && otherVehicles.otherPatientVehicleId({ key: key })) || selected.vehicleId,
          key || selected.patientKey, !saved && scope.ems && scope.ems.patientAssignments);
      }

      scope.selectReportOtherVehicle = function (id) { refreshReportOtherVehicles(null, id); };
      scope.selectReportOtherPatient = function (key) { refreshReportOtherVehicles(key); };
      scope.injuryHasCurrentReport = function () { return !scope.savedFullReport && (!!lastFullReport || !!liveOtherAvailable()); };
      scope.reportMonitorViews = function () {
        var saved = scope.savedFullReport;
        if (!scope.fullscreen || (saved ? saved.tab : scope.injuryReport.tab) !== 'occupants') return [];
        return [saved ? saved.monitor : scope.injuryVitals];
      };

      function setFullReportOpen(open) {
        if (open) scope.closeCrashHistory();
        else {
          scope.savedFullReport = null;
          scope.reportOtherVehicles = { vehicles: [] };
          otherReportCase = null;
        }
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
        if (window.BeamNGOtherVehicles.otherPatientVehicleId({ key: key }) || (!lastFullReport && liveOtherAvailable())) {
          scope.selectInjuryReportTab('otherVehicles');
          refreshReportOtherVehicles(key);
        } else {
          if (key) scope.selectedReportSeat = key;
          if (key && scope.showReportOtherVehicles()) scope.selectInjuryReportTab('occupants');
          if (scope.showReportOtherVehicles()) refreshReportOtherVehicles();
        }
        if (scope.deathFadeActive) {
          scope.viewingReportPostMortem = true;
          scope.deathScreenDismissed = true;
        }
        setFullReportOpen(true);
      }

      scope.openReport = function (key) {
        if (!lastFullReport && !liveOtherAvailable() && Array.isArray(sceneRecords)) {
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
        var secondary = window.BeamNGOtherVehicles.otherPatientVehicleId({ key: key });
        scope.savedFullReport = {record: record, tab: secondary ? 'otherVehicles' : 'occupants', seatKey: key, page: 0,
          monitor: buildSavedReportMonitor(record)};
        refreshSavedFullReport();
        if (secondary) refreshReportOtherVehicles(key);
        setFullReportOpen(true);
      };

      function refreshSavedFullReport() {
        var report = scope.savedFullReport;
        if (report.tab === 'otherVehicles') return;
        var section = report.tab === 'reconstruction' ? 'impact' : report.tab;
        var record = section === 'occupants' ? Object.assign({}, report.record, {
          occupants: (report.record.occupants || []).filter(function (patient) {
            return !window.BeamNGOtherVehicles.otherPatientVehicleId(patient);
          })
        }) : report.record;
        report.model = window.BeamNGHistoryViewer.build(record, section, report.seatKey, {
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
          if (tab === 'otherVehicles') refreshReportOtherVehicles();
          return;
        }
        report.tab = tab;
        report.page = 0;
        refreshSavedFullReport();
        if (tab === 'otherVehicles') refreshReportOtherVehicles();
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
