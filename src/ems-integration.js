      var emsApi = window.bngApi;
      var ems = scope.ems = { open: false, seat: null, roster: [], offered: null, options: {}, coronerNotes: {}, careNotes: {} };
      var emsOptionsKey = 'cipResponseSettings';
      var emsConfigured = false;
      var emsSpeed = 0;
      var passengerModelSnapshot = '';
      var passengerModelAt = 0;
      var passengerVisualsKey = 'beamngInjuryEffects.realisticPassengers';
      scope.injuryPassengerVisuals = injuryEffectsApi.readPreference(injuryEffectsStorage, passengerVisualsKey, true) !== false;
      scope.saveInjuryPassengerVisuals = function () {
        injuryEffectsApi.savePreference(injuryEffectsStorage, passengerVisualsKey, scope.injuryPassengerVisuals === true);
      };
      scope.response = { active: false, settings: { racingMode: false, autoGameMaster: true, delay: 0 } };
      scope.emsSeatCondition = function (seat) {
        return seat.dead ? 'Deceased' : (shortStateText(seat.stateText) || 'Fine');
      };
      scope.responseCountdownUnits = function () {
        var units = scope.response.units || {};
        return Object.keys(units).filter(function (key) {
          return /^(dispatching|responding|unavailable)$/.test(units[key].status);
        });
      };

      var noticeStack = portalRoot.querySelector('.cip-notification-stack');
      var noticeMenu = portalRoot.querySelector('.cip-app');
      if (noticeStack && noticeMenu) {
        var positionNotices = function () {
          var rect = noticeMenu.getBoundingClientRect();
          var bottom = rect.height ? Math.max(16, Math.ceil(window.innerHeight - rect.top) + 8) : 16;
          noticeStack.style.setProperty('--injury-notice-bottom', bottom + 'px');
        };
        positionNotices();
        var noticeObserver = new window.ResizeObserver(positionNotices);
        noticeObserver.observe(noticeMenu);
        window.addEventListener('resize', positionNotices);
        scope.$on('$destroy', function () {
          noticeObserver.disconnect();
          window.removeEventListener('resize', positionNotices);
        });
      }

      function emsCommand(command, value, callback) {
        if (!emsApi || !emsApi.engineLua) return;
        var extension = 'extensions.crashEmergencyResponse';
        var invocation = extension + '.' + command + '(' + (value == null ? '' : emsApi.serializeToLua(JSON.stringify(value))) + ')';
        if (callback) emsApi.engineLua(extension + ' and ' + invocation, callback);
        else emsApi.engineLua('if ' + extension + ' then ' + invocation + ' end');
      }

      var towRequestedFor;
      function requestTotalLossTow(estimate) {
        var response = scope.response;
        if (!estimate || estimate.decision.status !== 'total' || !response || !response.active || response.dispatched === false ||
            !response.incidentId || response.vehicleId !== Number(currentVehId) ||
            response.units && response.units.tow || towRequestedFor === response.incidentId) return;
        towRequestedFor = response.incidentId;
        emsCommand('requestTotalLossTow', { incidentId: response.incidentId, vehicleId: response.vehicleId });
      }

      function emsCareFor(key) {
        var state = scope.response;
        if (!state || !state.active || state.vehicleId !== Number(currentVehId)) return {};
        var patient = state.patients && state.patients[key];
        return patient ? Object.assign({}, patient.fieldCare) : {};
      }

      function emsInjuryNeeds(injuries) {
        var external = false, internal = false, limb = false;
        var bleedingInjury, limbInjury;
        injuries.forEach(function (injury) {
          var name = injury.name || '';
          var region = injury.region;
          var severity = injury.aisSeverity || 0;
          var deep = region === 'aorta' || (/^(abdomen|pelvis|kidney|femur)$/.test(region) && severity >= 3);
          if (deep) internal = true;
          else if (/laceration/i.test(name)) {
            external = true;
            if (!bleedingInjury || severity > bleedingInjury.aisSeverity) bleedingInjury = injury;
          }
          else if ((/^(lung|abdomen|bowel|pancreas|kidney|pelvis)$/.test(region) && severity >= 2) ||
                   (region === 'chest' && severity >= 4)) internal = true;
          if (/^(upperArm|forearm|wrist|hand|femur|lowerLeg|ankle|foot)$/.test(region) &&
              severity >= 2 && /fractur|broken|crush/i.test(name)) {
            limb = true;
            if (!limbInjury || severity > limbInjury.aisSeverity) limbInjury = injury;
          }
        });
        return {
          external: external, internal: internal, limb: limb,
          bleedingTarget: bleedingInjury && hudLabel(bleedingInjury),
          bleedingLimb: !!(bleedingInjury && /^(upperArm|forearm|wrist|hand|thigh|femur|lowerLeg|ankle|foot)$/.test(bleedingInjury.region)),
          limbTarget: limbInjury && hudLabel(limbInjury)
        };
      }

      function sendEmsSnapshot() {
        if (staleInstance() || scope.injuryReviewPaused || currentVehId == null) return;
        refreshReportSeats();
        var seats = scope.reportSeats || [];
        syncPassengerModels(seats);
        var patients = seats.map(function (seat) {
          var patient = seat.key === 'driver' ? patientState : paxRecords[seat.key] && paxRecords[seat.key].patient;
          var needs = patient && patient.emsNeeds || {};
          var findings = seat.injuries || [];
          var conditions = seat.condition || [];
          var breathing = conditions.find(function (entry) { return entry.key === 'breathing'; }) || {};
          var awareness = conditions.find(function (entry) { return entry.key === 'consciousness'; }) || {};
          var monitor = scope.injuryVitals && scope.injuryVitals.bySeat[seat.key] || {};
          return {
            key: seat.key, age: occupantForSeat(seat).age,
            neckRisk: sessionCrashPeakG >= 12 || sessionRolloverQuarterTurns > 0 || findings.some(function (f) { return /neck|cervical/i.test(f.region || f.title || ''); }), dead: !!seat.dead, deathCause: seat.deathCause,
            injured: findings.length > 0, bleeding: seat.bloodLossMlMin || 0,
            maxSeverity: findings.reduce(function (worst, injury) { return Math.max(worst, injury.aisSeverity || 0); }, 0),
            unconscious: awareness.level === 'unresponsive' || monitor.arrest === true,
            arrest: monitor.arrest === true,
            bloodShare: monitor.bloodShare,
            distress: breathing.level === 'laboured' || /^(struggling|failing)$/.test(breathing.levelText || ''),
            failingBreathing: breathing.level === 'failing' || breathing.levelText === 'failing',
            internal: !!needs.internal, external: !!needs.external, limb: !!needs.limb,
            bleedingTarget: needs.bleedingTarget, limbTarget: needs.limbTarget, bleedingLimb: needs.bleedingLimb === true,
            vitals: { pulse: monitor.pulse, oxygen: monitor.oxygen, respiration: monitor.respiration, systolic: monitor.systolic,
              diastolic: monitor.diastolic, bleed: monitor.bleed, lostMl: monitor.lostMl, remainingMl: monitor.remainingMl },
            findings: findings.slice(0, 16).map(function (finding) {
              return { title: finding.title, region: finding.region, severity: finding.severityWord };
            }),
            critical: !!(seat.care && seat.care.key === 'critical'),
            summary: findings.length ? findings.slice(0, 2).map(function (injury) { return injury.title; }).join('. ') + '.'
              : 'No injury findings on this assessment.'
          };
        });
        emsCommand('updatePatients', { vehicleId: Number(currentVehId), patients: patients });
      }

      function syncPassengerModels(seats) {
        if (!emsApi || !emsApi.engineLua || scope.injuryReplayPlayback) return;
        var occupied = {};
        seats.forEach(function (seat) {
          var profile = activeOccupants[seat.key];
          if (seat.key !== 'driver' && profile) occupied[seat.key] = { mass: profile.massKg, age: profile.age };
        });
        var payload = JSON.stringify({ id: Number(currentVehId), seats: occupied, realistic: scope.injuryPassengerVisuals });
        var now = Date.now();
        if (payload === passengerModelSnapshot && now - passengerModelAt < 2500) return;
        passengerModelSnapshot = payload;
        passengerModelAt = now;
        emsApi.engineLua('if extensions.beamngInjuryRepair then extensions.beamngInjuryRepair.syncPassengerModels(' +
          emsApi.serializeToLua(payload) + ') end');
      }

      scope.emsTime = function (seconds) {
        var value = Math.max(0, Math.ceil(seconds || 0));
        return Math.floor(value / 60) + ':' + ('0' + value % 60).slice(-2);
      };
      scope.emsSeatCodes = { driver: 'D', frontRight: 'FP', rearLeft: 'RL', rearRight: 'RR' };
      scope.emsProgress = function (task) {
        task = task || scope.response.task;
        if (!task || task.endsAt <= task.startedAt) return 0;
        var elapsed = task.awaitingChoice ? task.steps[task.step - 1].at : scope.response.clock - task.startedAt;
        var progress = elapsed / (task.endsAt - task.startedAt);
        return Math.round(Math.max(0, Math.min(1, progress)) * 100);
      };
      scope.emsUnitText = function (unit) {
        if (unit.status === 'dispatching') return 'Dispatch in ' + scope.emsTime(unit.dispatchAt - scope.response.clock);
        if (unit.status === 'responding' && unit.arrivalDue > scope.response.clock) {
          return 'En route · ' + scope.emsTime(Math.ceil(unit.arrivalDue - scope.response.clock));
        }
        if (unit.status === 'responding' && Number.isFinite(unit.distance)) return unit.message + ' · ' + unit.distance + ' m';
        return unit.message;
      };
      scope.emsUnitRole = function (key) {
        var unit = scope.response.units && scope.response.units[key];
        return unit && unit.role || key;
      };
      scope.emsRosterKeys = function () {
        var units = scope.response.units || {};
        return (scope.response.unitRoster || []).map(function (spec) { return spec.key; }).filter(function (key) {
          return units[key] && units[key].status !== 'available' && units[key].status !== 'locked';
        });
      };
      scope.emsAiCare = function () {
        var tasks = scope.response.aiTasks || {};
        return Object.keys(tasks).map(function (medic) { return tasks[medic]; });
      };
      scope.emsAiTask = function (key) {
        return scope.emsAiCare().find(function (task) { return task.key === key; });
      };

      scope.emsSelectSeat = function (key) { ems.seat = key; ems.unit = null; ems.error = ''; };
      scope.emsPatientMonitor = function (action, key) {
        emsInteraction('patientMonitor', { action: action, key: key });
      };
      scope.emsCompress = function () {
        var task = scope.response.task;
        if (!task || !task.cpr || task.step !== 2 || scope.injuryReviewPaused) return;
        emsCommand('performCompression', { incidentId: scope.response.incidentId, token: task.token });
      };
      scope.emsResuscitationSupport = function () {
        var task = scope.response.task;
        if (task && task.cpr) emsInteraction('resuscitationSupport', { token: task.token });
      };
      scope.emsTreatmentVisible = function () {
        return !!(ems.open && scope.response.active && scope.response.atScene && !scope.fullscreen &&
          !scope.injuryReplayPlayback && scope.injuryEffectsInGame !== false);
      };
      var treatmentMapHidden = false;
      function setTreatmentMapHidden(hidden) {
        if (hidden === treatmentMapHidden) return;
        treatmentMapHidden = hidden;
        portalRoot.classList.toggle('injury-treatment-open', hidden);
        emsCommand('setTreatmentMapHidden', hidden);
      }
      scope.$watch(function () {
        return scope.emsTreatmentVisible() || ems.historyOpen || !!(scope.dispatchDeskVisible && scope.dispatchDeskVisible());
      }, setTreatmentMapHidden);
      var menuCursorActive = false;
      function setInjuryMenuCursor(active) {
        if (active === menuCursorActive) return;
        menuCursorActive = active;
        emsCommand('setMenuCursor', active);
      }
      scope.$watch(function () {
        if (staleInstance()) return false;
        return !!(scope.fullscreen || scope.settingsOpen || scope.seatPanelOpen || scope.responseSettingsOpen ||
          ems.historyOpen || scope.emsTreatmentVisible() || (scope.sceneCommand && scope.sceneCommand.mode) ||
          (scope.injuryReplay && scope.injuryReplay.mini) ||
          (scope.injuryFatalityVisible && scope.injuryFatalityVisible()));
      }, setInjuryMenuCursor);
      scope.emsOpen = function () {
        if (!scope.response.active || !scope.response.atScene || scope.injuryReplayPlayback) return;
        ems.previousFocus = document.activeElement;
        ems.open = true;
        ems.offered = scope.response.incidentId;
        $timeout(function () {
          var heading = portalRoot.querySelector('.injury-ems-dialog h2');
          if (heading && ems.open) heading.focus();
        }, 0, false);
      };
      scope.emsClose = function () {
        ems.open = false;
        ems.concludePrompt = false;
        if (ems.previousFocus && ems.previousFocus.isConnected) ems.previousFocus.focus();
        ems.previousFocus = null;
      };
      scope.emsOpenOccupant = function (key) {
        scope.emsClose();
        scope.openReport(key);
      };
      scope.emsClearTraffic = function () { if (scope.response.active) emsCommand('clearNearbyTraffic'); };
      scope.emsRetryAccess = function () { if (scope.response.active) emsCommand('retryAccess'); };
      scope.emsSaveSettings = function () {
        injuryEffectsApi.savePreference(injuryEffectsStorage, emsOptionsKey, ems.options);
        emsCommand('setSettings', ems.options);
      };
      function emsInteraction(command, fields, accepted) {
        if (!scope.response.atScene || scope.injuryReviewPaused || ems.pending) return;
        ems.error = '';
        ems.pending = true;
        fields.incidentId = scope.response.incidentId;
        emsCommand(command, fields, function (result) {
          if (staleInstance()) return;
          scope.$evalAsync(function () {
            ems.pending = false;
            if (scope.response.incidentId !== fields.incidentId) return;
            if (result === true) {
              if (accepted) accepted();
            } else ems.error = typeof result === 'string' ? result : 'The action could not be completed.';
          });
        });
      }
      scope.emsAction = function (action, key) {
        emsInteraction('startAction', { action: action, key: key, interactive: true });
      };
      scope.emsChooseCare = function (choice) {
        var task = scope.response.task;
        if (task && task.awaitingChoice) emsInteraction('chooseCare', { token: task.token, choice: choice });
      };
      var careContact = null;
      function releaseCareContact() {
        if (!careContact) return;
        $interval.cancel(careContact.timer);
        emsCommand('setCareContact', Object.assign({}, careContact.task, { held: false }));
        careContact = null;
      }
      scope.emsBeginContact = function (event) {
        var task = scope.response.task;
        if (!task || !task.contact || careContact || (event.type === 'mousedown' && event.button !== 0)) return;
        if (event.type === 'keydown' && event.key !== ' ' && event.key !== 'Enter') return;
        if (event.type === 'keydown') event.preventDefault();
        var request = { incidentId: scope.response.incidentId, token: task.token, held: true };
        emsCommand('setCareContact', request);
        careContact = { task: request, timer: $interval(function () {
          var current = scope.response.task;
          if (ems.open && !scope.injuryReviewPaused && current && current.contact && current.token === request.token &&
              scope.response.incidentId === request.incidentId) emsCommand('setCareContact', request);
          else releaseCareContact();
        }, 250, 0, false) };
      };
      scope.emsCancelCare = function () {
        var task = scope.response.task;
        if (task) emsInteraction('cancelCare', { token: task.token });
      };
      scope.emsRequestCoroner = function () {
        emsInteraction('requestCoroner', {}, function () { scope.emsSelectUnit('coroner'); });
      };
      scope.emsCoronerCase = function (action, key, identification) {
        emsInteraction('coronerCase', { action: action, key: key, identification: identification, notes: ems.coronerNotes[key] });
      };
      scope.emsWriteCareNote = function (key) {
        emsInteraction('writeCareNote', { key: key, notes: ems.careNotes[key] }, function () { ems.careNotes[key] = ''; });
      };

      function offerEmsArrival() {
        if (!ems.options.arrivalPopup || scope.sceneCommand && scope.sceneCommand.mode ||
            !scope.response.atScene || ems.offered === scope.response.incidentId ||
            (emsSpeed > 3 && !scope.deathFadeActive) || scope.injuryEffectsInGame === false || scope.fullscreen ||
            scope.settingsOpen || scope.seatPanelOpen || scope.responseSettingsOpen || scope.injuryReplayPlayback) return;
        scope.emsOpen();
      }

      scope.$on('streamsUpdate', function (event, streams) {
        if (streams && streams.electrics) emsSpeed = Math.abs(Number(streams.electrics.wheelspeed) || 0) * 2.23694;
      });
      scope.$on('CrashEmergencyResponse', function (event, data) {
        if (staleInstance() || !data) return;
        if (!emsConfigured) {
          emsConfigured = true;
          var saved = injuryEffectsApi.readPreference(injuryEffectsStorage, emsOptionsKey, {}) || {};
          ems.options = Object.assign({ arrivalPopup: true }, data.settings, saved);
          emsCommand('setSettings', ems.options);
        } else angular.extend(ems.options, data.settings);
        if (data.incidentId !== scope.response.incidentId) {
          ems.coronerNotes = {};
          ems.careNotes = {};
        }
        scope.response = data;
        ems.canRetryAccess = Object.keys(data.units || {}).some(function (key) { return data.units[key].status === 'unavailable'; });
        ems.roster = Object.keys(data.patients || {}).map(function (key) { return data.patients[key]; });
        var priority = { Immediate: 0, Delayed: 1, Minor: 2, Deceased: 3 };
        ems.roster.sort(function (a, b) { return priority[a.priority] - priority[b.priority]; });
        ems.coronerRoster = ems.roster.filter(function (patient) { return patient.dead && patient.coroner; });
        if (!data.active || !data.atScene || scope.injuryReplayPlayback) ems.open = false;
        if (!ems.roster.some(function (patient) { return patient.key === ems.seat; })) {
          ems.seat = ems.roster[0] && ems.roster[0].key;
        }
        offerEmsArrival();
      });

      scope.$on('VehicleFocusChanged', function () { ems.open = false; });
      scope.$watch('injuryReplayPlayback', function (active) { if (active) ems.open = false; });
      function emsKeyboard(event) {
        if (ems.historyOpen) {
          if (event.key === 'Escape') {
            event.preventDefault();
            scope.$evalAsync(scope.closeCrashHistory);
          }
          return;
        }
        if (scope.responseSettingsOpen) {
          if (event.key === 'Escape') {
            event.preventDefault();
            scope.$evalAsync(scope.toggleResponseSettings);
          }
          return;
        }
        if (!ems.open) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          scope.$evalAsync(scope.emsClose);
          return;
        }
        if (event.key !== 'Tab') return;
        var dialog = portalRoot.querySelector('.injury-ems-dialog');
        if (!dialog || !dialog.offsetWidth) return;
        var controls = Array.from(dialog.querySelectorAll('button:not(:disabled), input, textarea, summary, ol[tabindex="0"]'))
          .filter(function (control) { return control.getClientRects().length > 0; });
        var first = controls[0], last = controls[controls.length - 1];
        var focused = document.activeElement;
        if (!first || (focused !== (event.shiftKey ? first : last) && dialog.contains(focused) && focused.tagName !== 'H2')) return;
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
      document.addEventListener('keydown', emsKeyboard);
      function releaseCareKey(event) {
        if (event.key === ' ' || event.key === 'Enter') releaseCareContact();
      }
      document.addEventListener('mouseup', releaseCareContact);
      document.addEventListener('keyup', releaseCareKey);
      window.addEventListener('blur', releaseCareContact);
      var emsTimer = $interval(sendEmsSnapshot, 500);
      scope.$on('$destroy', function () {
        setInjuryMenuCursor(false);
        setTreatmentMapHidden(false);
        releaseCareContact();
        document.removeEventListener('keydown', emsKeyboard);
        document.removeEventListener('mouseup', releaseCareContact);
        document.removeEventListener('keyup', releaseCareKey);
        window.removeEventListener('blur', releaseCareContact);
        $interval.cancel(emsTimer);
      });
      if (emsApi && emsApi.engineLua) {
        emsApi.engineLua([
          "local response, fleet, scene, care = extensions.crashEmergencyResponse, extensions.crashEmergencyFleet, extensions.crashSceneCommand, extensions.crashPatientCare",
          "local oldFleet = fleet and fleet.version ~= 8",
          "local oldScene = scene and scene.version ~= 12",
          "local oldCare = care and care.version ~= 2",
          "if response and (response.version ~= 37 or oldFleet or oldScene or oldCare) then extensions.unload('crashEmergencyResponse') end",
          "if oldFleet then extensions.unload('crashEmergencyFleet') end",
          "if oldScene then extensions.unload('crashSceneCommand') end",
          "if extensions.crashMedicalInterventions and extensions.crashMedicalInterventions.version ~= 1 then extensions.unload('crashMedicalInterventions') end",
          "if oldCare then extensions.unload('crashPatientCare') end",
          "extensions.load('crashMedicalInterventions')",
          "extensions.load('crashPatientCare')",
          "extensions.load('crashEmergencyFleet', 'crashSceneCommand', 'crashEmergencyResponse')",
          "if extensions.crashEmergencyResponse then extensions.crashEmergencyResponse.requestState() end"
        ].join('; '));
      }
