      var reportVehicle = null;
      var pendingReportVehicleId = null;
      var analyzedBuffers = null;
      var analyzedCount = 0;
      var analyzedEvents = [];
      var reconstructionTimer = null;
      var reconstructionFrame = null;
      var structureToken = Date.now();
      var structureTimer = null;
      scope.injuryReport = { tab: 'occupants', region: 'us', labor: 'market', valueOverride: null,
        lossRule: 'threshold', salvage: null, estimate: null,
        reconstruction: { events: [], zones: [], impact: 0, view: 'top', playing: false, layer: 'zones',
          structure: null, loadingStructure: false },
        tabs: [{ key: 'occupants', label: 'Occupants' }, { key: 'medical', label: 'Medical bills' },
          { key: 'insurance', label: 'Insurance' }, { key: 'repair', label: 'Vehicle repair' },
          { key: 'reconstruction', label: 'Reconstruction' }, { key: 'replay', label: 'Replay' },
          { key: 'otherVehicles', label: 'Other vehicles' }] };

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
        if (!scope.fullscreen || scope.savedFullReport) return;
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
        state.hasCrash = !!(sessionEvents.length || lastFullReport || state.injured ||
          (sessionCrush && sessionCrashPeakG >= 8));
        state.estimate = window.BeamNGInjuryReportCosts.estimate({
          seats: seats, vehicle: vehicle, region: state.region, labor: state.labor,
          valueOverride: state.valueOverride, lossRule: state.lossRule, salvage: state.salvage,
          hasCrash: state.hasCrash, crush: state.hasCrash ? sessionCrush : null
        });
        requestTotalLossTow(state.estimate);
      }

      function drawReconstruction() {
        if (reconstructionFrame !== null) window.cancelAnimationFrame(reconstructionFrame);
        reconstructionFrame = window.requestAnimationFrame(function () {
          reconstructionFrame = null;
          var canvas = portalRoot.querySelector('.injury-reconstruction-diagram');
          var model = scope.injuryReport.reconstruction;
          var structure = model.layer === 'structure' ? model.structure : null;
          if (canvas) window.BeamNGInjuryReconstruction.draw(canvas, model.view, model.events[model.impact], model.zones, structure);
        });
      }

      function stopReconstruction() {
        if (reconstructionTimer !== null) clearTimeout(reconstructionTimer);
        reconstructionTimer = null;
        scope.injuryReport.reconstruction.playing = false;
      }

      function currentImpactEvents() {
        var items = replayStore().items;
        if (items !== analyzedBuffers || items.length !== analyzedCount) {
          analyzedBuffers = items;
          analyzedCount = items.length;
          analyzedEvents = window.BeamNGInjuryReconstruction.collect(items, window.CrashInjuryProPipeline,
            function (payload) { return buildCrashTrace(payload, true); });
        }
        return analyzedEvents;
      }

      function updateReconstruction() {
        if (!scope.fullscreen || scope.injuryReport.tab !== 'reconstruction') return;
        var model = scope.injuryReport.reconstruction;
        var events = currentImpactEvents();
        if (model.events !== events) stopReconstruction();
        model.events = events;
        model.impact = Math.min(model.impact, Math.max(0, events.length - 1));
        model.zones = window.BeamNGInjuryReconstruction.damageZones(sessionCrush);
        drawReconstruction();
      }

      function advanceReconstruction() {
        var model = scope.injuryReport.reconstruction;
        reconstructionTimer = setTimeout(function () {
          scope.$evalAsync(function () {
            if (staleInstance() || !model.playing || !scope.fullscreen || scope.injuryReport.tab !== 'reconstruction') {
              stopReconstruction();
              return;
            }
            if (model.impact + 1 >= model.events.length) {
              stopReconstruction();
              return;
            }
            model.impact++;
            drawReconstruction();
            advanceReconstruction();
          });
        }, 1250);
      }

      scope.setReconstructionImpact = function (index) {
        var model = scope.injuryReport.reconstruction;
        if (index < 0 || index >= model.events.length) return;
        stopReconstruction();
        model.impact = index;
        drawReconstruction();
      };
      scope.setReconstructionView = function (view) {
        scope.injuryReport.reconstruction.view = view;
        drawReconstruction();
      };
      function clearStructureSnapshot() {
        if (!scope.injuryReport) return;
        var model = scope.injuryReport.reconstruction;
        structureToken++;
        clearTimeout(structureTimer);
        model.loadingStructure = false;
        model.structure = null;
        model.layer = 'zones';
      }
      scope.requestInjuryStructure = function () {
        var model = scope.injuryReport.reconstruction;
        var id = reportVehicleId();
        if (!id || !window.bngApi || !window.bngApi.engineLua || model.loadingStructure) return;
        model.loadingStructure = true;
        var token = ++structureToken;
        window.bngApi.engineLua('if extensions.beamngInjuryRepair then extensions.beamngInjuryRepair.requestStructure(' +
          id + ',' + token + ') end');
        structureTimer = setTimeout(function () {
          scope.$evalAsync(function () {
            if (token === structureToken) model.loadingStructure = false;
          });
        }, 2200);
      };
      scope.setInjuryStructureLayer = function (layer) {
        var model = scope.injuryReport.reconstruction;
        model.layer = layer;
        if (layer === 'structure' && !model.structure) scope.requestInjuryStructure();
        drawReconstruction();
      };
      scope.$on('BeamNGInjuryStructure', function (event, data) {
        if (staleInstance() || !data || data.token !== structureToken || data.id !== reportVehicleId()) return;
        var model = scope.injuryReport.reconstruction;
        clearTimeout(structureTimer);
        model.loadingStructure = false;
        ['reference', 'bent', 'failed'].forEach(function (key) {
          if (!Array.isArray(data[key])) data[key] = [];
        });
        model.structure = data.total > 0 ? data : null;
        drawReconstruction();
      });
      scope.toggleReconstructionPlayback = function () {
        var model = scope.injuryReport.reconstruction;
        if (model.playing) { stopReconstruction(); return; }
        if (model.events.length < 2) return;
        if (model.impact + 1 === model.events.length) model.impact = 0;
        model.playing = true;
        drawReconstruction();
        advanceReconstruction();
      };

      scope.injuryReportProfile = function (seat) { return activeOccupants[seat]; };
      scope.selectInjuryReportTab = function (tab) {
        stopReconstruction();
        scope.injuryReport.tab = tab;
        requestReportVehicle();
        refreshCostEstimate();
        updateReconstruction();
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
      scope.setInjuryReportSalvage = function (value) {
        scope.injuryReport.salvage = Number.isFinite(value) && value >= 0 ? Math.min(5000000, value) : null;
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
          scope.savedFullReport = null;
          stopReconstruction();
          scope.injuryReport.tab = 'occupants';
          pendingReportVehicleId = null;
          return;
        }
        if (scope.savedFullReport) return;
        requestReportVehicle();
        refreshCostEstimate();
      });
      scope.$watchCollection('reportSeats', refreshCostEstimate);
      scope.$watch(function () {
        if (!scope.fullscreen || scope.injuryReport.tab !== 'reconstruction') return;
        return currentImpactEvents();
      }, updateReconstruction);
      scope.$on('VehicleFocusChanged', function () {
        clearStructureSnapshot();
        reportVehicle = null;
        pendingReportVehicleId = null;
        scope.injuryReport.valueOverride = null;
        scope.injuryReport.salvage = null;
      });
      scope.$on('$destroy', function () {
        stopReconstruction();
        clearTimeout(structureTimer);
        if (reconstructionFrame !== null) window.cancelAnimationFrame(reconstructionFrame);
      });
