      scope.$on('BeamNGInjuryRepair', function (event, data) {
        if (staleInstance() || !data) return;
        var id = resetIdOf(data);
        if (!Number.isFinite(id) || !Number.isFinite(data.serial)) return;
        var previous = window.__cipLastRepair;
        if (previous && previous.serial === data.serial && previous.objID === id) return;
        window.__cipLastRepair = data;

        delete vehStash()[id];
        var trackedId = currentVehId == null ? replayStore().vehId : currentVehId;
        if (trackedId != null && Number(trackedId) !== id) return;
        resetNowFor(event, data);
      });

      var driverInjuryControl = {};
      var lastDriverInjuryPayload;
      function sendDriverInjuryControl(active) {
        if (!window.bngApi || !window.bngApi.engineLua || staleInstance() || currentVehId == null) return;
        var payload = JSON.stringify({
          vehicleId: Number(currentVehId), active: active,
          unconscious: !!(scope.unconsciousFadeActive || scope.shockBlackoutVisible || scope.deathFadeActive ||
            scope.injuryVitals && scope.injuryVitals.bySeat.driver && scope.injuryVitals.bySeat.driver.arrest),
          fatal: !!scope.deathFadeActive,
          sceneRecovery: !(scope.response && scope.response.settings.racingMode),
          armsBrokenSides: driverInjuryControl.armsBrokenSides,
          legDegraded: driverInjuryControl.legDegraded,
          shockSluggish: driverInjuryControl.shockSluggish,
          medKitBusy: !!scope.medKitBusy
        });
        if (payload === lastDriverInjuryPayload) return;
        lastDriverInjuryPayload = payload;
        window.bngApi.engineLua('if extensions.beamngInjuryRepair then extensions.beamngInjuryRepair.setDriverControlState(' +
          window.bngApi.serializeToLua(payload) + ') end');
      }
      function syncDriverInjuryControl() {
        sendDriverInjuryControl(!!scope.realisticMode && !scope.injuryReplayPlayback);
      }
      function updateDriverInjuryControl(state) {
        driverInjuryControl = state;
        syncDriverInjuryControl();
      }
      scope.$watchGroup(['realisticMode', 'unconsciousFadeActive', 'shockBlackoutVisible', 'deathFadeActive', 'medKitBusy',
        'injuryReplayPlayback', 'response.settings.racingMode', 'injuryVitals.bySeat.driver.arrest',
        function () { return currentVehId; }], syncDriverInjuryControl);
      scope.$on('$destroy', function () { sendDriverInjuryControl(false); });

      // Request the last repair when the app mounts so a repair made while a
      // pause screen owned the UI cannot leave behind a replayable report.
      if (window.bngApi && typeof window.bngApi.engineLua === 'function') {
        window.bngApi.engineLua("if extensions.beamngInjuryRepair and extensions.beamngInjuryRepair.version ~= 14 then extensions.unload('beamngInjuryRepair') end; extensions.load('beamngInjuryRepair'); if extensions.beamngInjuryRepair then setExtensionUnloadMode('beamngInjuryRepair', 'manual'); extensions.beamngInjuryRepair.requestState(); extensions.beamngInjuryRepair.requestCameraState() end");
        scope.$on('VehicleFocusChanged', function () {
          if (!staleInstance()) window.bngApi.engineLua('if extensions.beamngInjuryRepair then extensions.beamngInjuryRepair.requestCameraState() end');
        });
      }
