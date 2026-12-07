      var reportVehicle = null;
      var pendingReportVehicleId = null;
      scope.injuryReport = { tab: 'occupants', region: 'us', labor: 'market', valueOverride: null, estimate: null,
        tabs: [{ key: 'occupants', label: 'Occupants' }, { key: 'medical', label: 'Medical bills' },
          { key: 'insurance', label: 'Insurance' }, { key: 'repair', label: 'Vehicle repair' }] };

      function reportVehicleId() {
        var id = Number(currentVehId || scope.vehicleInfo && scope.vehicleInfo.objID);
        return Number.isFinite(id) && id > 0 ? id : null;
      }

      function requestReportVehicle() {
        var id = reportVehicleId();
        if (!id || (reportVehicle && reportVehicle.id === id) || pendingReportVehicleId === id ||
            !window.bngApi || !window.bngApi.engineLua) return;
        pendingReportVehicleId = id;
        window.bngApi.engineLua('if extensions.beamngInjuryRepair then extensions.beamngInjuryRepair.requestReportVehicle(' + id + ') end');
      }

      function refreshCostEstimate() {
        if (!scope.fullscreen) return;
        var state = scope.injuryReport;
        var info = scope.vehicleInfo || {};
        var vehicle = reportVehicle && reportVehicle.id === reportVehicleId()
          ? reportVehicle : { key: info.model, name: info.model };
        state.vehicle = vehicle;
        var seats = scope.reportSeats || [];
        state.injured = seats.filter(function (seat) { return seat.dead || seat.injuries.length > 0; }).length;
        state.findingCount = seats.reduce(function (count, seat) { return count + seat.injuries.length; }, 0);
        state.impactMph = Math.round(Math.hypot(sessionImpactDvXMs, sessionImpactDvYMs, sessionImpactDvZMs) / .44704);
        state.peakG = sessionCrashPeakG;
        state.hasCrash = !!(sessionEvents.length || lastFullReport || state.injured);
        state.estimate = window.BeamNGInjuryReportCosts.estimate({
          seats: seats, vehicle: vehicle, region: state.region, labor: state.labor,
          valueOverride: state.valueOverride, crush: state.hasCrash ? sessionCrush : {}
        });
      }

      scope.injuryReportProfile = function (seat) { return activeOccupants[seat]; };
      scope.selectInjuryReportTab = function (tab) {
        scope.injuryReport.tab = tab;
        requestReportVehicle();
        refreshCostEstimate();
        var scroller = portalRoot.querySelector('.cip-body-row');
        if (scroller) scroller.scrollTop = 0;
      };
      scope.setInjuryReportRate = function (kind, value) {
        scope.injuryReport[kind] = value;
        if (kind === 'region') scope.injuryReport.regionChosen = true;
        refreshCostEstimate();
      };
      scope.setInjuryReportValue = function (value) {
        scope.injuryReport.valueOverride = Number.isFinite(value) && value > 0 ? Math.min(5000000, value) : null;
        refreshCostEstimate();
      };
      scope.$on('BeamNGInjuryReportVehicle', function (event, data) {
        if (staleInstance() || !data || data.id !== reportVehicleId()) return;
        reportVehicle = data;
        pendingReportVehicleId = null;
        if (!scope.injuryReport.regionChosen) {
          scope.injuryReport.region = data.level === 'west_coast_usa' ? 'california' : 'us';
        }
        refreshCostEstimate();
      });
      scope.$watch('fullscreen', function (open) {
        if (!open) {
          scope.injuryReport.tab = 'occupants';
          pendingReportVehicleId = null;
          return;
        }
        requestReportVehicle();
        refreshCostEstimate();
      });
      scope.$watchCollection('reportSeats', refreshCostEstimate);
      scope.$on('VehicleFocusChanged', function () {
        reportVehicle = null;
        pendingReportVehicleId = null;
        scope.injuryReport.valueOverride = null;
      });
