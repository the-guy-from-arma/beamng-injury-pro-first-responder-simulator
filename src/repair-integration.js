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

      // Request the last repair when the app mounts so a repair made while a
      // pause screen owned the UI cannot leave behind a replayable report.
      if (window.bngApi && typeof window.bngApi.engineLua === 'function') {
        window.bngApi.engineLua("if extensions.beamngInjuryRepair and extensions.beamngInjuryRepair.version ~= 11 then extensions.unload('beamngInjuryRepair') end; extensions.load('beamngInjuryRepair'); if extensions.beamngInjuryRepair then setExtensionUnloadMode('beamngInjuryRepair', 'manual'); extensions.beamngInjuryRepair.requestState(); extensions.beamngInjuryRepair.requestCameraState() end");
        scope.$on('VehicleFocusChanged', function () {
          if (!staleInstance()) window.bngApi.engineLua('if extensions.beamngInjuryRepair then extensions.beamngInjuryRepair.requestCameraState() end');
        });
      }
