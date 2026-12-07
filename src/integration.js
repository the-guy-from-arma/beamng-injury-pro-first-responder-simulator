      var injuryEffectsApi = window.BeamNGInjuryEffects;
      var injuryEffectsStorage = window.localStorage;
      var injuryEffectsDefaults = { enabled: __INJURY_EFFECTS_DEFAULT__ };
      var ageStorageKey = 'beamngInjuryEffects.occupantAges.v1';
      var effectStorageKey = 'beamngInjuryEffects.graphics.v1';
      var savedAges = injuryEffectsApi.readPreference(injuryEffectsStorage, ageStorageKey, {});
      var savedEffects = injuryEffectsApi.readPreference(injuryEffectsStorage, effectStorageKey, injuryEffectsDefaults);
      var activeAges = {};
      var ageSeats = [
        { key: 'driver', label: 'Driver' },
        { key: 'frontRight', label: 'Front passenger' },
        { key: 'rearLeft', label: 'Rear left' },
        { key: 'rearRight', label: 'Rear right' }
      ];

      scope.injuryEffectsOptions = {
        enabled: !!(savedEffects && savedEffects.enabled === true),
        pulse: !savedEffects || savedEffects.pulse !== false
      };
      scope.injuryEffectsAgeSeats = ageSeats;
      scope.injuryEffectsAges = {};
      scope.injuryEffectsQueuedAges = false;

      function baselineAge(key, fallback) {
        if (typeof testProfileFor === 'function') {
          return injuryEffectsApi.readAge(testProfileFor(key).age, fallback);
        }
        return fallback;
      }

      ageSeats.forEach(function (seat) {
        var key = seat.key;
        var age = injuryEffectsApi.readAge(savedAges && savedAges[key], baselineAge(key, 35));
        scope.injuryEffectsAges[key] = age;
        activeAges[key] = age;
      });

      function ageCanApplyNow() {
        return !(sessionEvents && sessionEvents.length) &&
          !(sessionInjuries && sessionInjuries.length) &&
          !(bufferQueue && bufferQueue.length);
      }

      function setAgeForNextCrash(key) {
        var age = injuryEffectsApi.readAge(scope.injuryEffectsAges[key], null);
        if (age === null || !Object.prototype.hasOwnProperty.call(activeAges, key)) return;
        var prefs = Object.assign({}, savedAges);
        prefs[key] = age;
        savedAges = prefs;
        injuryEffectsApi.savePreference(injuryEffectsStorage, ageStorageKey, prefs);
        if (ageCanApplyNow()) activeAges[key] = age;
        scope.injuryEffectsQueuedAges = ageSeats.some(function (seat) {
          return injuryEffectsApi.readAge(savedAges[seat.key], activeAges[seat.key]) !== activeAges[seat.key];
        });
      }

      function activateSavedAges() {
        ageSeats.forEach(function (seat) {
          activeAges[seat.key] = injuryEffectsApi.readAge(savedAges && savedAges[seat.key], baselineAge(seat.key, 35));
        });
        scope.injuryEffectsQueuedAges = false;
      }

      scope.injuryEffectsSaveAge = setAgeForNextCrash;
      scope.injuryEffectsUsePreset = function (key) {
        var selected = scope.testProfiles[key];
        var preset = scope.testOccupantPresets.find(function (item) { return item.key === selected; });
        if (!preset) return;
        if (ageCanApplyNow()) activeTestProfiles = angular.copy(scope.testProfiles);
        scope.injuryEffectsAges[key] = preset.age;
        setAgeForNextCrash(key);
      };
      scope.injuryEffectsRestoreAgeInput = function (key) {
        scope.injuryEffectsAges[key] = injuryEffectsApi.readAge(
          scope.injuryEffectsAges[key], injuryEffectsApi.readAge(savedAges && savedAges[key], activeAges[key])
        );
      };

      var windshieldEffects = injuryEffectsApi.addEffects(portalRoot);
      var inInjuryEffectsCockpit = false;
      scope.$on('onCameraNameChanged', function (event, data) {
        inInjuryEffectsCockpit = !!(data && data.name === 'driver');
      });
      scope.$on('BeamNGInjuryEffectsCamera', function (event, firstPerson) {
        inInjuryEffectsCockpit = firstPerson === true;
      });
      if (window.bngApi && typeof window.bngApi.engineLua === 'function') {
        window.bngApi.engineLua("guihooks.trigger('BeamNGInjuryEffectsCamera', core_camera.getActiveCamName(0) == 'driver' and not commands.isFreeCamera())");
      }
      scope.injuryEffectsSaveGraphics = function () {
        injuryEffectsApi.savePreference(injuryEffectsStorage, effectStorageKey, scope.injuryEffectsOptions);
        if (!scope.injuryEffectsOptions.enabled) windshieldEffects.clear();
        else if (!scope.injuryEffectsOptions.pulse) windshieldEffects.pulse('', '', 0);
      };

      scope.$watchGroup([
        function () {
          return scope.injuryEffectsOptions.enabled && (typeof scope.inDriverCamera === 'boolean'
            ? scope.inDriverCamera : inInjuryEffectsCockpit) &&
            !scope.fullscreen && !scope.settingsOpen && !scope.seatPanelOpen &&
            !scope.responseSettingsOpen && (!scope.deathFadeActive || scope.deathScreenDismissed) &&
            !scope.unconsciousFadeVisible;
        },
        function () { return simPaused; }
      ], function (state) { windshieldEffects.view(state[0], state[1]); });

      scope.$on('$destroy', function () { windshieldEffects.destroy(); });

      function drawInjuryEffects(result) {
        if (!scope.injuryEffectsOptions.enabled || cipReplaying || !result ||
            !result.report || result.newEventCount <= 0) return;
        var events = result.report.events || [];
        var start = Math.max(0, events.length - result.newEventCount);
        for (var index = start; index < events.length; index++) {
          windshieldEffects.add(injuryEffectsApi.impactMark(
            events[index], sessionEventMeta[index], activeAges.driver, scope.driverOnRight
          ));
        }
      }

      function updateInjuryPulse(report) {
        if (!scope.injuryEffectsOptions.enabled || !scope.injuryEffectsOptions.pulse) return;
        var effects = report.systemicEffects || {};
        windshieldEffects.pulse(
          effects.pain && effects.pain.level,
          effects.bloodLoss && effects.bloodLoss.level,
          scope.patientBleedMlMin
        );
      }
