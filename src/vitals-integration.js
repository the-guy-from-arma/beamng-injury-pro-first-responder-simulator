      var monitorModel = window.BeamNGInjuryVitals;
      var monitorFrame = null;
      var monitorTime = null;
      var pulsePhase = { pulse: 0, breath: 0 };
      scope.injuryVitals = { bySeat: {}, current: null, seat: null };

      function drawVitalSigns(now) {
        monitorFrame = null;
        if (staleInstance()) return;
        if (scope.savedFullReport) {
          monitorTime = null;
          return;
        }
        var state = scope.injuryVitals;
        var sceneMonitor = scope.ems && scope.ems.open && !scope.fullscreen;
        var model = sceneMonitor ? state.bySeat[scope.ems.seat] : state.current;
        var task = sceneMonitor && scope.response.task;
        var cpr = task && task.key === scope.ems.seat && task.step === 2 && task.cpr;
        if (model && model.arrest && cpr && cpr.rate && scope.response.clock - cpr.lastAt <= 1) {
          model = Object.assign({}, model, { compressions: cpr.rate });
        }
        var canvas = portalRoot.querySelector(sceneMonitor ? '.injury-ems-waveforms' : '.injury-monitor-waveforms');
        if (!model || !canvas || !canvas.getClientRects().length) {
          monitorTime = null;
          return;
        }
        var deltaMs = monitorTime === null ? 0 : now - monitorTime;
        if (deltaMs >= 32 || state.paused || monitorTime === null) {
          var dt = state.paused ? 0 : Math.min(deltaMs / 1000, .12);
          pulsePhase.pulse = (pulsePhase.pulse + dt * (model.compressions || model.pulse) / 60) % 1;
          pulsePhase.breath = (pulsePhase.breath + dt * model.respiration / 60) % 1;
          monitorTime = now;
          monitorModel.drawMonitor(canvas, model, pulsePhase);
        }
        if (!state.paused && !model.dead) requestMonitorDraw();
        else monitorTime = null;
      }

      function requestMonitorDraw() {
        if (monitorFrame === null) monitorFrame = window.requestAnimationFrame(drawVitalSigns);
      }

      function syncVitalSigns() {
        var state = scope.injuryVitals;
        var seats = scope.reportSeats || [];
        var bySeat = {};
        seats.forEach(function (seat) {
          if(seat.fieldCare && seat.fieldCare.medicalDeath){seat.dead=true;seat.deathCause=seat.fieldCare.medicalCause;seat.stateText='Deceased';}

          bySeat[seat.key] = monitorModel.vitalSigns(seat, activeOccupants[seat.key], state.bySeat[seat.key], seat.patientElapsedS);
        });
        var response = scope.response || {};
        Object.keys(response.patients || {}).forEach(function (key) {
          var patient = response.patients[key];
          if (!patient.otherVehicle) return;
          var model = Object.assign({}, patient.vitals, {
            time: response.elapsed || 0, dead: patient.dead, arrest: patient.arrest, status: patient.priority,
            breathingFailing: patient.failingBreathing, assisted: !!(patient.fieldCare && patient.fieldCare.ventilation)
          });
          model.breathing = monitorModel.breathingObservation({
            absent: model.dead || model.arrest || model.respiration === 0,
            assisted: model.assisted, failing: model.breathingFailing, distressed: patient.distress
          });
          bySeat[key] = monitorModel.addTrend(model, state.bySeat[key]);
        });
        state.bySeat = bySeat;
        state.seat = seats.find(function (seat) { return seat.key === scope.selectedReportSeat; }) || seats[0] || null;
        state.current = state.seat ? bySeat[state.seat.key] : null;
        state.care = scope.ems ? bySeat[scope.ems.seat] : null;
        state.paused = simPaused;
        if (scope.fullscreen && scope.injuryReport.tab === 'occupants' ||
            scope.ems && scope.ems.open && !scope.ems.unit) requestMonitorDraw();
      }

      function resetVitalSigns() {
        if (!scope.injuryVitals) return;
        scope.injuryVitals.bySeat = {};
        scope.injuryVitals.current = null;
        scope.injuryVitals.seat = null;
        scope.injuryVitals.care = null;
        pulsePhase.pulse = pulsePhase.breath = 0;
        monitorTime = null;
      }

      scope.selectInjuryMonitorSeat = function (key) {
        scope.selectedReportSeat = key;
      };
      scope.injuryTrendDelta = function (value) {
        return (value > 0 ? '+' : '−') + Math.abs(value);
      };
      scope.$watchCollection('reportSeats', syncVitalSigns);
      scope.$watch('response', syncVitalSigns);
      scope.$watchGroup(['fullscreen', 'injuryReport.tab', 'selectedReportSeat', 'injuryReplayPlayback', 'ems.open', 'ems.seat', 'ems.unit', 'ems.care.tab',
        function () { return simPaused; }], syncVitalSigns);
      scope.$on('$destroy', function () {
        if (monitorFrame !== null) window.cancelAnimationFrame(monitorFrame);
      });
