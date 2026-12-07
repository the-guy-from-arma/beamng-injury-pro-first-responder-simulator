      var nativeCapture = null;
      var nativeCaptureTimer = null;

      function queueNativeCaptureHistory() {
        clearTimeout(nativeCaptureTimer);
        nativeCaptureTimer = setTimeout(function () {
          if (staleInstance() || !reportVehicleId() || replayStore().items.length || bufferQueue.length ||
              !window.bngApi || !window.bngApi.engineLua) return;
          window.bngApi.engineLua('if extensions.beamngInjuryRepair then extensions.beamngInjuryRepair.requestCaptureHistory() end');
        }, 1500);
      }

      function rememberNativeCaptureSeed(id, seed) {
        if (!Number.isFinite(Number(id)) || !Number.isFinite(seed) || !window.bngApi || !window.bngApi.engineLua) return;
        window.bngApi.engineLua('if extensions.beamngInjuryRepair then extensions.beamngInjuryRepair.rememberScenarioSeed(' +
          Number(id) + ',' + seed + ') end');
      }

      scope.$on('BeamNGInjuryHistoryBuffer', function (event, data) {
        if (staleInstance() || !data || data.objID !== reportVehicleId() || replayStore().items.length || bufferQueue.length) return;
        var repaired = window.__cipLastRepair;
        if (repaired && repaired.objID === data.objID && data.serial < repaired.serial) return;
        if (data.index === 1) nativeCapture = { id: data.objID, serial: data.serial, items: [] };
        if (!nativeCapture || nativeCapture.id !== data.objID || nativeCapture.serial !== data.serial ||
            data.index !== nativeCapture.items.length + 1) return;
        nativeCapture.items.push(data.payload);
        if (data.index !== data.count) return;
        var store = replayStore();
        store.vehId = data.objID;
        store.seed = Number.isFinite(data.seed) ? data.seed : null;
        store.items = nativeCapture.items;
        nativeCapture = null;
        restoreFromReplayStore();
        if (scope.fullscreen) refreshReportSeats();
      });
      scope.$watch(reportVehicleId, queueNativeCaptureHistory);
      scope.$on('$destroy', function () { clearTimeout(nativeCaptureTimer); });
