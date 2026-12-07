      var monitorModel = window.BeamNGInjuryVitals;
      var monitorFrame = null;
      var monitorTime = null;
      var pulsePhase = { pulse: 0, breath: 0 };
      scope.injuryVitals = { bySeat: {}, current: null, seat: null };
      try { scope.injuryVitals.hud = localStorage.getItem('cipVitalsHud') !== 'off'; }
      catch (error) { scope.injuryVitals.hud = true; }

      function drawVitalSigns(now) {
        monitorFrame = null;
        if (staleInstance()) return;
        var state = scope.injuryVitals;
        var fullMonitor = scope.fullscreen && scope.injuryReport.tab === 'occupants';
        var model = fullMonitor ? state.current : state.bySeat.driver;
        var canvas = portalRoot.querySelector(fullMonitor ? '.injury-monitor-waveforms' : '.injury-monitor-hud-waveforms');
        if (!model || !canvas || !canvas.getClientRects().length) {
          monitorTime = null;
          return;
        }
        var deltaMs = monitorTime === null ? 0 : now - monitorTime;
        if (deltaMs >= 32 || state.paused || monitorTime === null) {
          var dt = state.paused ? 0 : Math.min(deltaMs / 1000, .12);
          pulsePhase.pulse = (pulsePhase.pulse + dt * model.pulse / 60) % 1;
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
        var time = Number.isFinite(patientClockS) ? patientClockS : 0;
        var bySeat = {};
        seats.forEach(function (seat) {
          bySeat[seat.key] = monitorModel.vitalSigns(seat, activeOccupants[seat.key], state.bySeat[seat.key], time);
        });
        state.bySeat = bySeat;
        state.seat = seats.find(function (seat) { return seat.key === scope.selectedReportSeat; }) || seats[0] || null;
        state.current = state.seat ? bySeat[state.seat.key] : null;
        state.paused = simPaused || scope.injuryReplayPlayback === true;
        if (scope.fullscreen && scope.injuryReport.tab === 'occupants' ||
            scope.injuryDriverView && state.hud && bySeat.driver && bySeat.driver.active) requestMonitorDraw();
      }

      function resetVitalSigns() {
        if (!scope.injuryVitals) return;
        scope.injuryVitals.bySeat = {};
        scope.injuryVitals.current = null;
        scope.injuryVitals.seat = null;
        pulsePhase.pulse = pulsePhase.breath = 0;
        monitorTime = null;
      }

      scope.selectInjuryMonitorSeat = function (key) {
        scope.selectedReportSeat = key;
      };
      scope.toggleInjuryVitalsHud = function () {
        scope.injuryVitals.hud = !scope.injuryVitals.hud;
        try { localStorage.setItem('cipVitalsHud', scope.injuryVitals.hud ? 'on' : 'off'); }
        catch (error) {}
        requestMonitorDraw();
      };
      scope.$watchCollection('reportSeats', syncVitalSigns);
      scope.$watchGroup(['fullscreen', 'injuryReport.tab', 'selectedReportSeat', 'injuryDriverView', 'injuryReplayPlayback',
        function () { return simPaused; }], syncVitalSigns);
      scope.$on('$destroy', function () {
        if (monitorFrame !== null) window.cancelAnimationFrame(monitorFrame);
      });
