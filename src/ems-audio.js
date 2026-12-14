var emsAudioKey = 'beamngInjuryEffects.emsAudio.v1';
      var emsAudioPath = '/ui/modules/apps/CrashInjuryPro/audio/dispatch/';
      var emsAudioSaved = injuryEffectsApi.readPreference(injuryEffectsStorage, emsAudioKey, {}) || {};
      var recordingsEnabled = emsAudioSaved.thunderLink;
      if (typeof recordingsEnabled !== 'boolean') recordingsEnabled = emsAudioSaved.blueLine;
      if (typeof recordingsEnabled !== 'boolean') {
        recordingsEnabled = injuryEffectsApi.readPreference(injuryEffectsStorage, 'cipBlueLineVoiceEnabled', true) !== false;
      }
      var emsAudio = scope.emsAudio = Object.assign({
        enabled: injuryEffectsApi.readPreference(injuryEffectsStorage, 'cipScannerEnabled', true) !== false,
        voice: injuryEffectsApi.readPreference(injuryEffectsStorage, 'cipScannerVoiceEnabled', true) !== false,
        volume: injuryEffectsApi.readPreference(injuryEffectsStorage, 'cipScannerVolume', 40),
        sceneVoice: false,
        death: true,
        deathVolume: injuryEffectsApi.readPreference(injuryEffectsStorage, 'cipDeathMonitorVolume', 65)
      }, emsAudioSaved, { thunderLink: recordingsEnabled, hasThunderLink: __HAS_THUNDERLINK__, hasSceneVoice: __HAS_SCENE_VOICE__ });
      delete emsAudio.blueLine;
      delete emsAudio.hasBlueLine;
      var emsAudioQueue = [];
      var fatalityRadioIncidents = new Set();
      var emsAudioCurrent = null;
      var nativeRadioSerial = 0;
      var deathAudio = null;
      var deathMonitorPlayed = false;
      var recordingLookup = null;
      var optionalThunderLinkCalls = {
        dispatch_ems_collision: 'thunderlink_ems_injured_civilian',
        dispatch_ems_assistance: 'thunderlink_ems_medical_emergency'
      };
      var thunderLinkCalls = {
        dispatch: 'thunderlink_crash_one',
        dispatch_assistance: 'thunderlink_medical_request',
        dispatch_ems_collision: 'thunderlink_crash_one',
        dispatch_ems_assistance: 'thunderlink_medical_request',
        engine_responding: 'thunderlink_engine_turnout',
        ladder_responding: 'thunderlink_ladder_turnout',
        police_responding: 'thunderlink_police_turnout',
        ems_responding: 'thunderlink_medic_turnout',
        police_scene: 'thunderlink_officers_on_scene',
        engine_scene: 'thunderlink_arrival_ack',
        ladder_scene: 'thunderlink_cad_ack',
        ems_scene: 'thunderlink_arrival_ack',
        doa: 'thunderlink_fatality_confirmed',
        deceased: 'thunderlink_fatality_confirmed',
        assessed_fatality: 'thunderlink_fatality_confirmed',
        confirmed_death: 'thunderlink_fatality_confirmed'
      };

      function includeOptionalRecordings(clips) {
        Object.keys(optionalThunderLinkCalls).forEach(function (call) {
          var clip = optionalThunderLinkCalls[call];
          if (clips.includes(clip)) thunderLinkCalls[call] = clip;
        });
      }

      includeOptionalRecordings(__THUNDERLINK_EMS_CLIPS__);

      function discoverThunderLinkRecordings() {
        var api = window.bngApi;
        if (emsAudio.hasThunderLink || !api || !api.engineLua) return;

        // A UI built in a clean profile can run alongside an existing voice pack.
        var clips = Array.from(new Set(Object.values(thunderLinkCalls).concat(Object.values(optionalThunderLinkCalls))));
        var names = clips.map(function (clip) { return JSON.stringify(clip); }).join(',');
        var lookup = recordingLookup = { messages: [] };
        function finish(available) {
          clearTimeout(lookup.timer);
          if (scope.$$destroyed || staleInstance()) return;
          scope.$evalAsync(function () {
            if (scope.$$destroyed || staleInstance()) return;
            if (Array.isArray(available) && available.length) {
              emsAudio.hasThunderLink = true;
              includeOptionalRecordings(available);
            }
            if (recordingLookup !== lookup) return;
            recordingLookup = null;
            if (emsAudio.previewStatus === 'Checking for installed recordings…') emsAudio.previewStatus = '';
            lookup.messages.forEach(function (message) {
              if (emsAudioAllowed(message, false)) queueEmsVoice(message);
            });
          });
        }
        lookup.timer = setTimeout(finish, 2000);
        api.engineLua('(function() local available = {}; for _, clip in ipairs({' + names + '}) do ' +
          'if FS:fileExists(' + JSON.stringify(emsAudioPath) + ' .. clip .. ".wav") then ' +
          'available[#available + 1] = clip end end; return available end)()', finish);
      }

      scope.responseSettingsOpen = false;
      scope.toggleResponseSettings = function () {
        scope.responseSettingsOpen = !scope.responseSettingsOpen;
        if (!scope.responseSettingsOpen) {
          emsAudio.previewStatus = '';
          if (emsAudioCurrent && emsAudioCurrent.entry.preview) finishEmsAudio(emsAudioCurrent);
          if (deathAudio && deathAudio.preview) stopDeathMonitor();
        }
      };
      scope.saveEmsAudio = function () {
        var settings = Object.assign({}, emsAudio);
        delete settings.previewStatus;
        delete settings.hasThunderLink;
        delete settings.hasSceneVoice;
        injuryEffectsApi.savePreference(injuryEffectsStorage, emsAudioKey, settings);
        if (emsAudioCurrent && !emsAudioAllowed(emsAudioCurrent.entry, true)) finishEmsAudio(emsAudioCurrent);
        if (emsAudioCurrent) emsAudioCurrent.sound.volume = audioVolume(emsAudio.volume);
        if (deathAudio) {
          if (!emsAudio.death || !emsAudio.deathVolume) stopDeathMonitor();
          else deathAudio.sound.volume = audioVolume(emsAudio.deathVolume);
        }
        updateDeathMonitor();
      };

      function audioVolume(percent) {
        return Math.max(0, Math.min(1, (Number(percent) || 0) / 100 * gameMasterVolume));
      }

      function emsAudioAllowed(entry, started) {
        if (!emsAudio.enabled || !emsAudio.volume || scope.injuryReviewPaused) return false;
        if (entry.preview) return true;
        var response = scope.response;
        if (!response.active || response.incidentId !== entry.incidentId || response.settings.racingMode) return false;
        if (entry.unit) {
          var status = response.units[entry.unit] && response.units[entry.unit].status;
          if (status !== entry.status && !(entry.status === 'responding' && status === 'on_scene')) return false;
        }
        if (!started && entry.task) {
          var task = response.task;
          return !!task && task.token === entry.task.token && task.step === entry.task.step;
        }
        return true;
      }

      function queueEmsVoice(message) {
        var alert = /^(dispatch|dispatch_assistance|dispatch_ems_collision|dispatch_ems_assistance)$/.test(message.clip);
        var unit = /^(engine|ladder|police|ems)_(responding|scene)$/.exec(message.clip);
        var useThunderLink = emsAudio.hasThunderLink && emsAudio.thunderLink;
        var main = useThunderLink && thunderLinkCalls[message.clip];
        if (!useThunderLink && emsAudio.hasSceneVoice && emsAudio.sceneVoice) main = message.voice;
        // These statuses share one incident-wide recording, even with multiple patients/units.
        var fatality = /^(doa|deceased|assessed_fatality|confirmed_death)$/.test(message.clip);
        var fatalityKey = String(message.incidentId);
        if (fatality && fatalityRadioIncidents.has(fatalityKey)) return;
        var caption = unit && unit[2] === 'scene' ? message.speaker + ' · ' + message.text : message.text;
        if (alert) emsAudioQueue.push({ clip: 'ems_dispatch_tones', incidentId: message.incidentId });
        if (emsAudio.voice && main && emsAudioQueue.length < 18) {
          emsAudioQueue.push({
            clip: main, caption: caption, incidentId: message.incidentId, voice: true,
            unit: !message.wave && unit && unit[1], status: unit && (unit[2] === 'scene' ? 'on_scene' : 'responding'), task: fatality ? null : message.task
          });
        }
        if (fatality && emsAudio.voice && main && emsAudioQueue.some(function (entry) {
          return entry.voice && entry.incidentId === message.incidentId && entry.clip === main;
        })) {
          fatalityRadioIncidents.add(fatalityKey);
          if (fatalityRadioIncidents.size > 64) fatalityRadioIncidents.delete(fatalityRadioIncidents.values().next().value);
        }
        nextEmsAudio();
      }

      function nextEmsAudio() {
        if (emsAudioCurrent) return;
        var entry;
        while (emsAudioQueue.length) {
          entry = emsAudioQueue.shift();
          if (emsAudioAllowed(entry, false) && (!entry.voice || emsAudio.voice)) break;
          entry = null;
        }
        if (!entry) return;
        var sound = new Audio(emsAudioPath + entry.clip + '.wav');
        var current = emsAudioCurrent = { entry: entry, sound: sound };
        sound.volume = audioVolume(emsAudio.volume);
        sound.onplaying = function () {
          if (emsAudioCurrent !== current) return;
          scope.$evalAsync(function () {
            if (emsAudioCurrent !== current) return;
            scope.radioNow = entry.caption || '';
            if (entry.preview) emsAudio.previewStatus = 'Playing scanner sample…';
          });
        };
        sound.onended = function () {
          if (entry.preview) scope.$evalAsync(function () { emsAudio.previewStatus = 'Scanner sample finished.'; });
          finishEmsAudio(current);
        };
        function failed() {
          if (emsAudioCurrent !== current) return;
          if (entry.preview) scope.$evalAsync(function () { emsAudio.previewStatus = 'Scanner audio could not play.'; });
          finishEmsAudio(current);
        }
        sound.onerror = failed;
        current.timeout = setTimeout(failed, 15000);
        sound.play().catch(function(error) {
          if (!error || error.name !== 'NotAllowedError' || !window.bngApi || !window.bngApi.engineLua) { failed(); return; }
          clearTimeout(current.timeout);
          var token = Date.now() + '-' + (++nativeRadioSerial);
          current.nativeToken = token;
          current.timeout = setTimeout(failed, 8000);
          window.bngApi.engineLua('extensions.crashSceneRadio and extensions.crashSceneRadio.play(' +
            JSON.stringify(entry.clip) + ',' + Math.max(0,Math.min(1,Number(emsAudio.volume)/100)) + ',' + JSON.stringify(token) + ')', function(result) {
            if (emsAudioCurrent !== current) {
              window.bngApi.engineLua('extensions.crashSceneRadio and extensions.crashSceneRadio.stop(' + JSON.stringify(token) + ')');
              return;
            }
            if (!result || result.ok !== true) { failed(); return; }
            clearTimeout(current.timeout);
            current.nativeActive = true;
            if (sound.onplaying) sound.onplaying();
            current.timeout = setTimeout(function(){if(sound.onended)sound.onended();}, Math.max(100, result.duration*1000+100));
          });
        });
      }

      function finishEmsAudio(current) {
        if (emsAudioCurrent !== current) return;
        clearTimeout(current.timeout);
        if (current.nativeToken && window.bngApi) window.bngApi.engineLua('extensions.crashSceneRadio and extensions.crashSceneRadio.stop(' + JSON.stringify(current.nativeToken) + ')');
        current.sound.onended = current.sound.onplaying = current.sound.onerror = null;
        current.sound.pause();
        emsAudioCurrent = null;
        scope.radioNow = '';
        if (!staleInstance()) scope.$evalAsync();
        nextEmsAudio();
      }

      function stopEmsAudio() {
        emsAudioQueue.length = 0;
        if (recordingLookup) recordingLookup.messages.length = 0;
        if (emsAudioCurrent) finishEmsAudio(emsAudioCurrent);
      }

      function stopDeathMonitor() {
        if (!deathAudio) return;
        var current = deathAudio;
        deathAudio = null;
        var sound = current.sound;
        sound.onended = sound.onplaying = sound.onerror = null;
        sound.pause();
        if (current.native) {
          clearTimeout(current.timer);
          window.bngApi.engineLua('if extensions.beamngInjuryRepair then extensions.beamngInjuryRepair.stopFatalityTone() end');
        }
      }

      function playDeathMonitor(preview) {
        if (!emsAudio.death || !emsAudio.deathVolume) {
          if (preview) emsAudio.previewStatus = 'Enable the death tone and raise its volume.';
          return;
        }
        stopDeathMonitor();
        var sound = new Audio(emsAudioPath + 'ems_death_tone.wav');
        var current = deathAudio = { sound: sound, preview: preview };
        sound.volume = audioVolume(emsAudio.deathVolume);
        sound.onplaying = function () {
          if (deathAudio !== current) return;
          if (preview) scope.$evalAsync(function () { emsAudio.previewStatus = 'Playing death tone…'; });
          else deathMonitorPlayed = true;
        };
        sound.onended = function () {
          if (deathAudio !== current) return;
          stopDeathMonitor();
          if (preview) scope.$evalAsync(function () { emsAudio.previewStatus = 'Death tone preview finished.'; });
        };
        function failed() {
          if (deathAudio !== current) return;
          stopDeathMonitor();
          if (preview) scope.$evalAsync(function () { emsAudio.previewStatus = 'The death tone could not play.'; });
        }
        sound.onerror = failed;
        sound.play().catch(function (error) {
          if (deathAudio !== current) return;
          if (preview || !error || error.name !== 'NotAllowedError' || !window.bngApi || !window.bngApi.engineLua) {
            failed();
            return;
          }
          // Controller driving can trigger a fatality before CEF has a user gesture.
          current.native = true;
          var gain = Math.max(0, Math.min(1, (Number(emsAudio.deathVolume) || 0) / 100));
          window.bngApi.engineLua('extensions.beamngInjuryRepair and extensions.beamngInjuryRepair.playFatalityTone(' + gain + ')',
            function (played) {
              if (deathAudio !== current) return;
              if (played !== true) { failed(); return; }
              deathMonitorPlayed = true;
              current.timer = setTimeout(function () {
                if (deathAudio === current) stopDeathMonitor();
              }, 3500);
            });
        });
      }

      var fatalityScreenLatched = false;
      scope.injuryFatalityLocked = function () {
        return !!(scope.deathFadeActive && scope.realisticMode);
      };
      scope.injuryFatalityVisible = function () {
        if (!scope.injuryFatalityLocked()) fatalityScreenLatched = false;
        else if (scope.injuryDriverView) fatalityScreenLatched = true;
        return !!(fatalityScreenLatched && !scope.fullscreen && !scope.injuryReviewPaused &&
          !scope.injuryReplayPlayback && !(scope.sceneCommand && scope.sceneCommand.mode) &&
          !(scope.ems && scope.ems.open) && scope.injuryEffectsInGame !== false);
      };

      function updateDeathMonitor() {
        if (!scope.deathFadeActive) deathMonitorPlayed = false;
        var visible = scope.injuryFatalityVisible();
        if (visible && !deathMonitorPlayed && !deathAudio) {
          stopRingingTone();
          playDeathMonitor(false);
        } else if (!visible && deathAudio && !deathAudio.preview) {
          stopDeathMonitor();
        }
      }

      scope.previewEmsAudio = function (sample) {
        if (scope.injuryReviewPaused) return;
        if (sample === 'death') { playDeathMonitor(true); return; }
        if (!emsAudio.enabled || !emsAudio.volume) {
          emsAudio.previewStatus = 'Enable scanner audio and raise its volume.';
          return;
        }
        if (recordingLookup) {
          emsAudio.previewStatus = 'Checking for installed recordings…';
          return;
        }
        if (emsAudioCurrent || emsAudioQueue.length) {
          emsAudio.previewStatus = 'Wait for the current radio call to finish.';
          return;
        }
        var generated = { dispatch: 'scene_dispatch', ems_responding: 'scene_medic_responding', ems_scene: 'scene_medic_scene' };
        var voice = emsAudio.hasThunderLink && emsAudio.thunderLink ? thunderLinkCalls[sample] :
          (emsAudio.hasSceneVoice && emsAudio.sceneVoice ? generated[sample] : null);
        emsAudioQueue.push({ clip: emsAudio.voice && voice ? voice : 'ems_dispatch_tones', preview: true });
        nextEmsAudio();
      };

      scope.$on('CrashEmergencyRadio', function (event, message) {
        if (!message || !emsAudioAllowed(message, false)) return;
        scope.radioLog = [message.text].concat(scope.radioLog || []).slice(0, 8);
        if (recordingLookup) {
          if (recordingLookup.messages.length < 18) recordingLookup.messages.push(message);
        } else queueEmsVoice(message);
      });
      scope.$on('CrashEmergencyResponse', function () {
        if (emsAudioCurrent && !emsAudioAllowed(emsAudioCurrent.entry, true)) finishEmsAudio(emsAudioCurrent);
      });
      scope.$watch('injuryReviewPaused', function (paused) { if (paused) stopEmsAudio(); });
      scope.$watchGroup(['deathFadeActive', scope.injuryFatalityVisible], updateDeathMonitor);
      scope.$on('$destroy', function () {
        if (recordingLookup) clearTimeout(recordingLookup.timer);
        recordingLookup = null;
        stopEmsAudio();
        stopDeathMonitor();
      });
      discoverThunderLinkRecordings();
