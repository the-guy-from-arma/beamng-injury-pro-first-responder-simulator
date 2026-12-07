      var injuryEffectsApi = window.BeamNGInjuryEffects;
      var injuryEffectsStorage = window.localStorage;
      var injuryEffectsDefaults = { enabled: __INJURY_EFFECTS_DEFAULT__ };
      var occupantStorageKey = 'beamngInjuryEffects.occupants.v1';
      var effectStorageKey = 'beamngInjuryEffects.graphics.v1';
      var priorAges = injuryEffectsApi.readPreference(injuryEffectsStorage, 'beamngInjuryEffects.occupantAges.v1', {});
      var savedOccupants = injuryEffectsApi.readPreference(injuryEffectsStorage, occupantStorageKey, {}) || {};
      var savedEffects = injuryEffectsApi.readPreference(injuryEffectsStorage, effectStorageKey, injuryEffectsDefaults);
      var activeOccupants = {};
      var occupantSeats = [
        { key: 'driver', label: 'Driver' },
        { key: 'frontRight', label: 'Front passenger' },
        { key: 'rearLeft', label: 'Rear left' },
        { key: 'rearRight', label: 'Rear right' }
      ];

      scope.injuryEffectsOptions = {
        enabled: !!(savedEffects && savedEffects.enabled === true),
        pulse: !savedEffects || savedEffects.pulse !== false
      };
      scope.injuryEffectsSeats = occupantSeats;
      scope.injuryEffectsOccupants = {};
      scope.injuryEffectsQueuedOccupants = false;

      occupantSeats.forEach(function (seat) {
        var key = seat.key;
        var preset = typeof testProfileFor === 'function' ? testProfileFor(key) : {};
        var priorAge = injuryEffectsApi.readAge(priorAges && priorAges[key], injuryEffectsApi.readAge(preset.age, 35));
        var saved = savedOccupants[key] || {};
        savedOccupants[key] = {
          age: injuryEffectsApi.readAge(saved.age, priorAge),
          massKg: injuryEffectsApi.readWeight(saved.massKg, injuryEffectsApi.readWeight(preset.massKg, 75))
        };
        scope.injuryEffectsOccupants[key] = Object.assign({}, savedOccupants[key]);
      });

      function occupantsCanApplyNow() {
        return !(sessionEvents && sessionEvents.length) &&
          !(sessionInjuries && sessionInjuries.length) &&
          !(bufferQueue && bufferQueue.length);
      }

      function activateSavedOccupants() {
        occupantSeats.forEach(function (seat) {
          activeOccupants[seat.key] = Object.assign({}, savedOccupants[seat.key]);
        });
        scope.injuryEffectsQueuedOccupants = false;
      }
      activateSavedOccupants();

      function validateOccupantInput(key, field, fallback) {
        var raw = scope.injuryEffectsOccupants[key][field];
        return field === 'age' ? injuryEffectsApi.readAge(raw, fallback) : injuryEffectsApi.readWeight(raw, fallback);
      }

      scope.injuryEffectsSaveOccupant = function (key, field) {
        var value = validateOccupantInput(key, field, null);
        if (value === null) return;
        savedOccupants[key][field] = value;
        injuryEffectsApi.savePreference(injuryEffectsStorage, occupantStorageKey, savedOccupants);
        if (occupantsCanApplyNow()) activeOccupants[key][field] = value;
        scope.injuryEffectsQueuedOccupants = occupantSeats.some(function (seat) {
          var saved = savedOccupants[seat.key];
          var active = activeOccupants[seat.key];
          return saved.age !== active.age || saved.massKg !== active.massKg;
        });
      };

      scope.injuryEffectsRestoreOccupantInput = function (key, field) {
        scope.injuryEffectsOccupants[key][field] = validateOccupantInput(key, field, savedOccupants[key][field]);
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

      function clearInjuryEffectsReport() {
        lastFullReport = null;
        lastOccupantStateFlatInjuries = [];
        lastOccupantStateEventMeta = [];
        scope.selectedReportSeat = null;
        dropHeldTimers();
        windshieldEffects.clear();
      }

      function clearInjuryEffectsResponse() {
        if (!scope.response) return;
        scope.response = { active: false, units: {}, patients: {}, settings: scope.response.settings };
        scope.responseNotices = [];
        scope.radioLog = [];
        if (typeof nextRadio !== 'function') return;
        radioQueue = [];
        clearTimeout(radioTimer);
        if (radioAudio) radioAudio.pause();
        if (radioFinish) radioFinish();
        scannerToneGains.forEach(function (node) {
          node.gain.cancelScheduledValues(0);
          node.gain.value = 0;
        });
      }

      function drawInjuryEffects(result) {
        if (!scope.injuryEffectsOptions.enabled || cipReplaying || !result ||
            !result.report || result.newEventCount <= 0) return;
        var events = result.report.events || [];
        var start = Math.max(0, events.length - result.newEventCount);
        for (var index = start; index < events.length; index++) {
          windshieldEffects.add(injuryEffectsApi.impactMark(
            events[index], sessionEventMeta[index], activeOccupants.driver.age, scope.driverOnRight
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
