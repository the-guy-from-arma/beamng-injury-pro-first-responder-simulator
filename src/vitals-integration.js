      var monitorModel = window.BeamNGInjuryVitals;
      var monitorFrame = null;
      var monitorTime = null;
      var monitorPatientKey = null;
      var pulsePhase = { pulse: 0, breath: 0 };
      scope.injuryVitals = { bySeat: {}, current: null, seat: null };
      scope.reportOtherMonitor = null;

      function syncOtherVehicleMonitor() {
        var view = scope.reportOtherVehicles;
        var patient = scope.fullscreen && scope.showReportOtherVehicles() && view.patient;
        if (!patient) {
          scope.reportOtherMonitor = null;
          return;
        }
        if (view.archived) {
          if (scope.reportOtherMonitor && scope.reportOtherMonitor.record === patient.recordedPatient) return;
          var recorded = buildSavedReportMonitor({ occupants: [patient.recordedPatient] }, true);
          scope.reportOtherMonitor = { archived: true, paused: true, record: patient.recordedPatient,
            current: recorded.bySeat[patient.key] };
          return;
        }
        scope.reportOtherMonitor = { archived: false, paused: simPaused || scope.injuryReplayPlayback,
          current: scope.injuryVitals.bySeat[patient.key] };
        if (scope.reportOtherMonitor.current) requestMonitorDraw();
      }

      function drawVitalSigns(now) {
        monitorFrame = null;
        if (staleInstance()) return;
        var other = scope.fullscreen && scope.showReportOtherVehicles() && scope.reportOtherMonitor;
        if (scope.savedFullReport || (other && other.archived)) {
          monitorTime = null;
          return;
        }
        var state = scope.injuryVitals;
        var sceneMonitor = scope.ems && scope.ems.open && !scope.fullscreen;
        var model = other ? other.current : sceneMonitor ? state.bySeat[scope.ems.seat] : state.current;
        var patientKey = other ? scope.reportOtherVehicles.patientKey : sceneMonitor ? scope.ems.seat : state.seat && state.seat.key;
        if (patientKey !== monitorPatientKey) {
          monitorPatientKey = patientKey;
          monitorTime = null;
          pulsePhase.pulse = pulsePhase.breath = 0;
        }
        var task = sceneMonitor && scope.response.task;
        var cpr = task && task.key === scope.ems.seat && task.step === 2 && task.cpr;
        if (model && model.arrest && cpr && cpr.rate && scope.response.clock - cpr.lastAt <= 1) {
          model = Object.assign({}, model, { compressions: cpr.rate });
        }
        var selector = other ? '.injury-involved-monitor .injury-monitor-waveforms'
          : sceneMonitor ? '.injury-ems-waveforms' : '.cip-body-row .injury-monitor-waveforms';
        var canvas = portalRoot.querySelector(selector);
        if (!model || !canvas || !canvas.getClientRects().length) {
          monitorTime = null;
          return;
        }
        var deltaMs = monitorTime === null ? 0 : now - monitorTime;
        var paused = other ? other.paused : state.paused;
        if (deltaMs >= 32 || paused || monitorTime === null) {
          var dt = paused ? 0 : Math.min(deltaMs / 1000, .12);
          pulsePhase.pulse = (pulsePhase.pulse + dt * (model.compressions || model.pulse) / 60) % 1;
          pulsePhase.breath = (pulsePhase.breath + dt * model.respiration / 60) % 1;
          monitorTime = now;
          monitorModel.drawMonitor(canvas, model, pulsePhase);
        }
        if (!paused && !model.dead) requestMonitorDraw();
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
          var model = {};
          var readings = patient.vitals || {};
          ['pulse', 'oxygen', 'respiration', 'systolic', 'diastolic', 'remainingMl', 'lostMl', 'bleed'].forEach(function (key) {
            model[key] = Number.isFinite(readings[key]) ? readings[key] : null;
          });
          var baseline = model.remainingMl !== null && model.lostMl !== null ? model.remainingMl + model.lostMl : null;
          Object.assign(model, {
            time: response.elapsed || 0, dead: patient.dead, arrest: patient.arrest,
            status: patient.dead ? 'dead' : patient.arrest ? 'arrest' : patient.priority === 'Immediate' ? 'critical'
              : patient.priority === 'Delayed' ? 'watch' : 'stable',
            baselineMl: baseline, bloodShare: baseline > 0 ? model.remainingMl / baseline : null,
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
        syncOtherVehicleMonitor();
        if (scope.fullscreen && scope.injuryReport.tab === 'occupants' ||
            scope.ems && scope.ems.open && !scope.ems.unit) requestMonitorDraw();
      }

      function resetVitalSigns() {
        if (!scope.injuryVitals) return;
        scope.injuryVitals.bySeat = {};
        scope.injuryVitals.current = null;
        scope.injuryVitals.seat = null;
        scope.injuryVitals.care = null;
        scope.reportOtherMonitor = null;
        monitorPatientKey = null;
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
      scope.$watch('reportOtherVehicles', syncOtherVehicleMonitor);
      scope.$watchGroup(['fullscreen', 'injuryReport.tab', 'selectedReportSeat', 'injuryReplayPlayback', 'ems.open', 'ems.seat', 'ems.unit', 'ems.care.tab',
        function () { return simPaused; }], syncVitalSigns);
      scope.$on('$destroy', function () {
        if (monitorFrame !== null) window.cancelAnimationFrame(monitorFrame);
      });
