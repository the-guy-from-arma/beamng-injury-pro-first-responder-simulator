      var emsApi = window.bngApi;
      var ems = scope.ems = { open: false, seat: null, roster: [], offered: null, options: {}, coronerNotes: {}, careNotes: {} };
      ems.uiVersion = '0.3.2';
      ems.theme = 'dark';
      try { ems.theme = localStorage.getItem('cipClinicalTheme') === 'light' ? 'light' : 'dark'; } catch (e) {}
      scope.setEmsTheme = function (theme) {
        ems.theme = theme === 'light' ? 'light' : 'dark';
        try { localStorage.setItem('cipClinicalTheme', ems.theme); } catch (e) {}
      };
      scope.toggleEmsTheme = function () { scope.setEmsTheme(ems.theme === 'dark' ? 'light' : 'dark'); };
      var careWorkspace = window.BeamNGCareWorkspace;
      var clinicalVisuals = window.BeamNGClinicalVisuals;
      ems.care = {tab:'patient',page:0,noteOpen:false};
      ems.careTabs = careWorkspace.tabs;
      ems.patientAssignments = {};
      function refreshCareWorkspace() {
        var state=scope.response||{},patient=(state.patients||{})[ems.seat]||{};
        ems.patientAssignments=careWorkspace.assignments(state);
        var c=ems.care,owner=ems.patientAssignments[ems.seat]||{provider:'Medic 1',status:'Select a patient',locked:false};
        c.patient=patient;c.owner=owner;c.locked=owner.locked;
        c.readings=!!(patient.assessed && (patient.monitor || owner.kind==='crew'));
        c.next=careWorkspace.suggestion(patient,owner,state);
        c.task=state.task || owner.task || null;if(c.task)c.optionsOpen=false;c.automated=!!(c.task && c.task!==state.task);
        c.step=c.task && (c.task.steps||[])[c.task.step-1] || {};
        c.taskProgress=careWorkspace.progress(c.task,state.clock);
        c.actions=careWorkspace.actions(patient);
        var viewportHeight=window.innerHeight||900;var height=viewportHeight>800?Math.min(viewportHeight-32,892):viewportHeight,width=Math.min(window.innerWidth||1440,1520);
        var model=careWorkspace.build(state,ems.seat,c.tab,{height:height-((c.tab==='patient' || c.locked && c.tab!=='team' && c.tab!=='radio')?70:0),width:width},ems.unitForms,ems.unit);
        var perPage=Math.max(2,Math.min(6,Math.floor((height-370)/100)));
        var radioPerPage=Math.max(1,Math.min(5,Math.floor((height-350)/110)));
        var radio=careWorkspace.radioMessages(c.radioSnapshot || state.log,width,height,radioPerPage);
        c.actionCount=c.actions.length;
        c.pageCount=c.tab==='care'?Math.max(1,Math.ceil(c.actions.length/perPage)):c.tab==='radio'?Math.max(1,Math.ceil(radio.length/radioPerPage)):model.pages.length;
        c.page=Math.max(0,Math.min(Math.floor(c.page||0),c.pageCount-1));
        c.pageData=model.pages[Math.min(c.page,model.pages.length-1)];
        c.visibleActions=c.actions.slice(c.page*perPage,(c.page+1)*perPage);
        c.identity=patient.key && typeof occupantIdentity==='function' ? occupantIdentity(patient.key) : {};
        c.region=c.region||'all';c.zones=clinicalVisuals.body(patient);
        var region=c.zones.find(function(z){return z.key===c.region;});
        c.regionLabel=region?region.label:'Injuries found';
        var findings=patient.assessed?(region?region.findings:Array.isArray(patient.findings)?patient.findings:[]):[];
        var findingCount=height<=700?1:2;
        c.findingPages=Math.max(1,Math.ceil(findings.length/findingCount));c.findingPage=Math.max(0,Math.min(c.findingPage||0,c.findingPages-1));
        c.bodyFindings=findings.slice(c.findingPage*findingCount,(c.findingPage+1)*findingCount);
        var kitCount=width<=1250?4:6;c.kitPages=Math.max(1,Math.ceil(c.actions.length/kitCount));c.kitPage=Math.max(0,Math.min(c.kitPage||0,c.kitPages-1));
        c.kitActions=c.actions.slice(c.kitPage*kitCount,(c.kitPage+1)*kitCount).map(function(a){return Object.assign({},a,{icon:clinicalVisuals.kitPaths[a.id]||clinicalVisuals.kitPaths.assess});});
        c.taskIcon=clinicalVisuals.kitPaths[c.task&&c.task.id]||clinicalVisuals.kitPaths.assess;
        var entries=(Array.isArray(patient.chart&&patient.chart.entries)?patient.chart.entries:[]).slice().reverse();c.chartCount=entries.length;c.chartIndex=Math.max(0,Math.min(c.chartIndex||0,Math.max(0,entries.length-1)));c.chartEntry=entries[c.chartIndex];
        c.chartWindow=entries.slice(Math.floor(c.chartIndex/5)*5,Math.floor(c.chartIndex/5)*5+5);
        c.chartTexts=clinicalVisuals.textPages(c.chartEntry&&c.chartEntry.text||'',height<=640?85:Math.max(100,Math.floor((width-620)/7)*Math.max(2,Math.floor((height-540)/20))));c.chartTextPage=Math.max(0,Math.min(c.chartTextPage||0,c.chartTexts.length-1));c.chartText=c.chartTexts[c.chartTextPage];
        c.chartMetrics=[['pulse','Pulse'],['oxygen','Oxygen'],['systolic','Systolic'],['bleed','Blood loss']].map(function(pair){var before=c.chartEntry&&c.chartEntry.before||{},after=c.chartEntry&&c.chartEntry.after||{};return {label:pair[1],before:before[pair[0]],after:after[pair[0]],plot:clinicalVisuals.plot([before,after],pair[0],140,48)};});
        c.radioEntries=radio.slice(c.page*radioPerPage,(c.page+1)*radioPerPage);
      }
      scope.careSelectRegion=function(region){ems.care.region=region;ems.care.findingPage=0;refreshCareWorkspace();};
      scope.careFindingStep=function(step){ems.care.findingPage=(ems.care.findingPage||0)+step;refreshCareWorkspace();};
      scope.careKitStep=function(step){ems.care.kitPage=(ems.care.kitPage||0)+step;refreshCareWorkspace();};
      scope.careSelectChart=function(id){var entries=(Array.isArray(ems.care.patient.chart&&ems.care.patient.chart.entries)?ems.care.patient.chart.entries:[]).slice().reverse();ems.care.chartIndex=Math.max(0,entries.findIndex(function(e){return e.id===id;}));ems.care.chartTextPage=0;refreshCareWorkspace();};
      scope.careChartStep=function(step){ems.care.chartIndex=(ems.care.chartIndex||0)+step;ems.care.chartTextPage=0;refreshCareWorkspace();};
      scope.careChartTextStep=function(step){ems.care.chartTextPage=(ems.care.chartTextPage||0)+step;refreshCareWorkspace();};
      scope.careSelectTab=function(tab){ems.care.tab=tab;ems.care.page=0;ems.care.radioSnapshot=null;if(tab!=='team')ems.unit=null;refreshCareWorkspace();};
      scope.carePageStep=function(step){var c=ems.care;if(c.tab==='radio'){if(c.page+step>0&&!c.radioSnapshot)c.radioSnapshot=JSON.parse(JSON.stringify(scope.response.log||[]));if(c.page+step<=0)c.radioSnapshot=null;}c.page+=step;refreshCareWorkspace();};
      scope.careSuggestedAction=function(){var c=ems.care;if(c.locked)return;if(c.next.monitor)scope.emsPatientMonitor('attach',ems.seat);else if(c.next.action)scope.emsAction(c.next.action,ems.seat);};
      function resizeCare(){if(ems.open)scope.$evalAsync(refreshCareWorkspace);}
      window.addEventListener('resize',resizeCare);
      scope.$watchGroup(['ems.seat','ems.unit','ems.open'],function(){if(ems.unit)ems.care.tab='team';refreshCareWorkspace();});
      scope.$on('$destroy',function(){window.removeEventListener('resize',resizeCare);});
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

      scope.emsSelectSeat = function (key) { ems.seat = key; ems.unit = null; ems.error = ''; ems.care.tab='patient'; ems.care.page=0; ems.care.noteOpen=false; ems.care.region='all'; ems.care.chartIndex=0; ems.care.kitPage=0; ems.care.optionsOpen=false; refreshCareWorkspace(); };
      scope.emsPatientMonitor = function (action, key) {
        if (ems.patientAssignments[key] && ems.patientAssignments[key].locked) return;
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
        if (ems.patientAssignments[key] && ems.patientAssignments[key].locked) return;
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
        emsInteraction('writeCareNote', { key: key, notes: ems.careNotes[key] }, function () { ems.careNotes[key] = ''; ems.care.noteOpen=false; });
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
        refreshCareWorkspace();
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
