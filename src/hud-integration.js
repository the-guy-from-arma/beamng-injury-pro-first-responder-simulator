      var driverHud = window.BeamNGInjuryDriverHud.add(portalRoot);
      var driverStreams = ['electrics'];
      var lastDriverUpdate = 0;
      var hasVehicleReading = false;
      var drivingRoute = true;
      var gameUiVisible = true;
      if (window.StreamsManager) window.StreamsManager.add(driverStreams);

      function refreshDriverLayout() {
        var info = scope.vehicleInfo;
        scope.injuryEffectsInGame = gameUiVisible && drivingRoute;
        driverHud.layout(!staleInstance() && hasVehicleReading && scope.injuryEffectsInGame &&
          !(info && info.model === 'unicycle') && !scope.fullscreen && !scope.settingsOpen &&
          !scope.seatPanelOpen && !scope.responseSettingsOpen && !injuryEffectsApi.blackoutActive(scope) &&
          !(scope.injuryDriverView && scope.deathFadeActive && !scope.deathScreenDismissed));
      }

      scope.$on('streamsUpdate', function (event, streams) {
        var now = Date.now();
        if (!streams || !streams.electrics || now - lastDriverUpdate < 75) return;
        lastDriverUpdate = now;
        var first = !hasVehicleReading;
        hasVehicleReading = true;
        driverHud.update(streams.electrics);
        if (first) refreshDriverLayout();
      });
      scope.$on('VehicleFocusChanged', function () {
        hasVehicleReading = false;
        driverHud.update(null);
        refreshDriverLayout();
      });
      function driverRouteChanged(event, data) {
        var resolved = data && data.resolved;
        var policy = resolved && resolved.ui && resolved.ui.uiApps;
        var route = data && ((resolved || {}).name || (data.request || {}).name || (data.toRoute || {}).name);
        if (policy && typeof policy.shown === 'boolean') drivingRoute = policy.shown;
        else if (typeof route === 'string') drivingRoute = !route || route === 'play' || route.indexOf('play.') === 0;
        refreshDriverLayout();
      }
      scope.$on('ui_router_routeChange', driverRouteChanged);
      scope.$on('ui_router_routeRefresh', driverRouteChanged);
      scope.$on('UiAppsRouteUpdate', function (event, data) {
        if (!data || typeof data.shown !== 'boolean') return;
        drivingRoute = data.shown;
        refreshDriverLayout();
      });
      scope.$on('onCefVisibilityChanged', function (event, visible) {
        gameUiVisible = visible !== false;
        refreshDriverLayout();
      });
      var driverLayoutTimer = $interval(refreshDriverLayout, 350, 0, false);
      scope.$on('$destroy', function () {
        $interval.cancel(driverLayoutTimer);
        if (window.StreamsManager) window.StreamsManager.remove(driverStreams);
        driverHud.destroy();
      });
