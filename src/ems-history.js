      var sceneHistoryKey = 'beamngInjuryEffects.crashHistory.v1';
      var historyModel = window.BeamNGInjuryHistory;
      var sceneRecords = injuryEffectsApi.readPreference(injuryEffectsStorage, sceneHistoryKey, []);
      if (!Array.isArray(sceneRecords)) sceneRecords = [];
      sceneRecords = sceneRecords.filter(function (record) { return record && record.key; });
      ems.sceneRecords = sceneRecords;
      ems.history = { key: '', query: '', tab: 'brief', seat: '', page: 0, indexPage: 0, filter: 'All' };
      var historyViewer = window.BeamNGHistoryViewer;
      var caseVisuals=window.BeamNGClinicalVisuals;
      var caseNarrative=window.BeamNGCaseReconstruction;
      ems.historySections = historyViewer.sections;
      var latestHistoryGauges = null;
      var lastHistorySample = 0;

      scope.$on('streamsUpdate', function (event, streams) {
        var now = Date.now();
        if (now - lastHistorySample < 500 || scope.injuryReplayPlayback || !streams || !streams.electrics) return;
        lastHistorySample = now;
        latestHistoryGauges = window.BeamNGInjuryDriverHud.sample(streams.electrics);
      });
      scope.$on('VehicleFocusChanged', function () { latestHistoryGauges = null; });

      function saveCrashHistory(next) {
        try {
          injuryEffectsStorage.setItem(sceneHistoryKey, JSON.stringify(next));
        } catch (error) { ems.historyStorageError = 'The archive could not be saved. Existing saved cases have been preserved; local storage may be full.'; return false; }
        ems.historyStorageError = '';
        sceneRecords = next;
        ems.sceneRecords = sceneRecords;
        refreshHistoryBrowser();
        return true;
      }

      function retainVitalReadings(previous, current) {
        var readings = Object.values(previous && previous.readings || {}).filter(Boolean);
        var last = readings[readings.length - 1];
        if (!last || (current.time > last.time && (current.time >= last.time + 10 || current.status !== last.status))) {
          readings.push(current);
        }
        return readings.length > 16 ? [readings[0]].concat(readings.slice(-15)) : readings;
      }

      function recordCrash(status, replayPath) {
        if (staleInstance() || scope.injuryReviewPaused || scope.injuryReplayPlayback || currentVehId == null) return false;
        var response = scope.response && Number(scope.response.vehicleId) === Number(currentVehId) ? scope.response : {};
        var otherVehicleModel = window.BeamNGOtherVehicles;
        var involvedVehicles = otherVehicleModel.snapshotVehicles(response);
        var seats = scope.reportSeats || [];
        var impacted = seats.some(function (seat) { return seat.dead || (seat.injuries && seat.injuries.length); });
        if (!impacted && !(sessionCrashPeakG >= 8) && !(response.crash && involvedVehicles.length)) return false;
        var items = replayStore().items;
        var capture = items.find(function (item) { return item && item.injuryHistoryKey; });
        var linked = response.vehicleId === Number(currentVehId) ? response.recordKey : null;
        var previousKey = ems.activeRecordVehicle === currentVehId ? ems.activeRecordKey : null;
        var key = (capture && capture.injuryHistoryKey) || linked || previousKey || 'crash-' + Date.now() + '-' + currentVehId;
        ems.activeRecordKey = key;
        ems.activeRecordVehicle = currentVehId;
        var old = sceneRecords.find(function (record) { return record.key === key; });
        if (old && (old.status === 'Concluded' || old.status === 'Reset')) return key;
        requestReportVehicle();
        var info = scope.vehicleInfo || {};
        var nativeVehicle = reportVehicle && reportVehicle.id === reportVehicleId() ? reportVehicle : {};
        var vehicle = historyModel.vehicleStats(info, nativeVehicle, latestHistoryGauges);
        if (!nativeVehicle.name && old && old.vehicleData) {
          vehicle = Object.assign({}, old.vehicleData, { gauges: latestHistoryGauges || old.vehicleData.gauges });
        }
        vehicle.year = vehicleYear() || vehicle.year;
        var impacts = historyModel.impactStats(items, currentImpactEvents(),
          window.BeamNGInjuryReconstruction.damageZones(sessionCrush), sessionCrashPeakG,
          Math.hypot(sessionImpactDvXMs, sessionImpactDvYMs, sessionImpactDvZMs),
          scope.injuryReport.reconstruction.structure || old && old.impacts && old.impacts.structure);
        var estimate = window.BeamNGInjuryReportCosts.estimate({
          seats: seats, vehicle: vehicle, region: scope.injuryReport.region, labor: scope.injuryReport.labor,
          valueOverride: scope.injuryReport.valueOverride, lossRule: scope.injuryReport.lossRule,
          salvage: scope.injuryReport.salvage, hasCrash: true, crush: sessionCrush
        });
        requestTotalLossTow(estimate);
        var unitAssessments = Object.keys(ems.unitForms || {}).map(function (id) {
          var form = ems.unitForms[id];
          return { label: response.units && response.units[id] ? response.units[id].label : id, assessment: form.saved };
        }).filter(function (unit) { return unit.assessment; });
        var patients = seats.map(function (seat) {
          var lastVitals = scope.injuryVitals.bySeat[seat.key];
          var enrich = response.patients && response.patients[seat.key] || {};
          var profile = activeOccupants[seat.key] || {};
          var vital = lastVitals || window.BeamNGInjuryVitals.vitalSigns(seat, profile, null, seat.patientElapsedS);
          var saved = historyModel.patientSnapshot(seat, profile, vital, enrich);
          var previous = old && (old.occupants || []).find(function (patient) { return patient.key === seat.key; });
          saved.assignment = ems.patientAssignments && ems.patientAssignments[seat.key] ? {provider:ems.patientAssignments[seat.key].provider,action:ems.patientAssignments[seat.key].action,stage:ems.patientAssignments[seat.key].stage,status:ems.patientAssignments[seat.key].status} : previous && previous.assignment || null;
          saved.identity = previous && previous.identity || occupantIdentity(seat.key);
          saved.chart = saved.chart || previous && previous.chart || null;
          saved.coroner = saved.coroner || previous && previous.coroner || null;
          saved.readings = retainVitalReadings(previous, saved.vitals);
          return saved;
        });
        var secondaryPatients = new Map();
        (old && old.occupants || []).forEach(function (patient) {
          if (otherVehicleModel.otherPatientVehicleId(patient)) secondaryPatients.set(patient.key, patient);
        });
        Object.values(response.patients || {}).forEach(function (patient) {
          if (!otherVehicleModel.otherPatientVehicleId(patient)) return;
          var previous = secondaryPatients.get(patient.key) || {};
          var seat = { key: patient.key, label: patient.label, dead: patient.dead, stateText: patient.priority,
            deathCause: patient.cause, patientElapsedS: response.elapsed, fieldCare: patient.fieldCare,
            restraintLabel: patient.restraint, injuries: Object.values(patient.findings || {}).filter(Boolean).map(function (finding) {
              return { title: finding.title, region: finding.region, severityWord: finding.severity,
                aisSeverity: finding.ais, cause: finding.cause, plainDescription: finding.description };
            }) };
          var vital = scope.injuryVitals.bySeat[patient.key] || Object.assign({
            arrest: patient.arrest, status: patient.dead ? 'dead' : patient.arrest ? 'arrest' : patient.priority
          }, patient.vitals);
          var saved = historyModel.patientSnapshot(seat, { age: patient.age, massKg: patient.massKg }, vital, patient);
          saved.readings = retainVitalReadings(previous, saved.vitals);
          var assignment = ems.patientAssignments && ems.patientAssignments[patient.key];
          secondaryPatients.set(patient.key, Object.assign(saved, {
            otherVehicle: true, vehicleId: patient.vehicleId, vehicleLabel: patient.vehicleLabel, seatLabel: patient.seatLabel,
            evidence: patient.evidence, identity: patient.identity || previous.identity, summary: patient.summary,
            assignment: assignment ? { provider: assignment.provider, action: assignment.action,
              stage: assignment.stage, status: assignment.status } : previous.assignment,
            chart: saved.chart || previous.chart, coroner: saved.coroner || previous.coroner
          }));
        });
        secondaryPatients.forEach(function (patient) { patients.push(patient); });
        var savedVehicles = new Map((old && old.otherVehicles || []).map(function (vehicle) { return [String(vehicle.id), vehicle]; }));
        involvedVehicles.forEach(function (vehicle) { savedVehicles.set(String(vehicle.id), vehicle); });
        var scene = {
          elapsed: response.elapsed,
          equipment: response.scene && Array.isArray(response.scene.props) ? response.scene.props.slice() : [],
          access: response.scene && response.scene.openDoors || {},
          units: Object.keys(response.units || {}).map(function (id) {
            var unit = response.units[id];
            function offset(t) { return Number.isFinite(t) && Number.isFinite(response.clock) && Number.isFinite(response.elapsed) ? Math.max(0, t-response.clock+response.elapsed) : null; }
            return { label: unit.label, status: unit.status, arrived: unit.arrivedAt, department: unit.department,
              arrivalOffset: offset(unit.arrivedAt), dispatchOffset: offset(unit.dispatchAt), role: unit.role, message: unit.message };
          }),
          log: (response.log || []).slice(-48).map(function (entry) {
            return { time: entry.time, speaker: entry.speaker, text: entry.text };
          })
        };
        var arrivalTimes = scene.units.map(function(u){return u.arrivalOffset;}).filter(Number.isFinite);
        scene.firstArrival = arrivalTimes.length ? Math.min.apply(null,arrivalTimes) : null;
        scene.lastArrival = arrivalTimes.length ? Math.max.apply(null,arrivalTimes) : null;
        var record = {
          version: 6, release: ems.uiVersion,
          key: key,
          date: old ? old.date : Date.now(),
          updated: Date.now(),
          status: status,
          location: response.location || old && old.location || 'Crash scene',
          vehicle: vehicle.name, vehicleData: vehicle, impacts: impacts, occupants: patients,
          otherVehicles: Array.from(savedVehicles.values()),
          estimate: historyModel.estimateSnapshot(estimate), scene: scene.log.length ? scene : old && old.scene || scene,
          injuryCount: patients.filter(function (patient) { return patient.dead || patient.findings.length; }).length,
          deaths: patients.filter(function (patient) { return patient.dead; }).length,
          units: unitAssessments.length ? unitAssessments : old && old.units || [],
          citations: (ems.citations || []).filter(function (citation) {
            return citation.incident === key || (linked && citation.incident === linked);
          }).map(function (citation) { return citation.id; }),
          replay: replayPath || scope.injuryReplay && scope.injuryReplay.sceneReplay || old && old.replay || ''
        };
        var next = [record].concat(sceneRecords.filter(function (item) { return item.key !== key; }))
          .sort(function (a, b) { return b.date - a.date; }).slice(0, 60);
        return saveCrashHistory(next) && key;
      }

      scope.openCrashHistory = function () {
        if (scope.fullscreen) return;
        recordCrash('Open', '');
        if (!sceneRecords.some(function (record) { return record.key === ems.history.key; })) {
          scope.selectCrashRecord(sceneRecords[0]);
        }
        ems.historyOpen = true;
        refreshHistoryBrowser();
        scope.refreshInjuryReplays();
      };
      scope.closeCrashHistory = function () { ems.historyOpen = false; };
      scope.historyMatches = function (record) {
        var query = String(ems.history.query || '').trim().toLowerCase();
        return !query || [record.vehicle, record.location, record.status, scope.emsDispositionLabel(record.vehicleDisposition),
          record.vehicleData && record.vehicleData.config, record.key, (record.occupants || []).map(function(p){return p.identity && p.identity.name || '';}).join(' ')]
          .join(' ').toLowerCase().includes(query);
      };
      scope.selectCrashRecord = function (record) {
        ems.history.key = record ? record.key : '';
        ems.history.seat = record && record.occupants && record.occupants.length ? record.occupants[0].key || record.occupants[0].label : '';
        ems.history.page = 0;
        ems.history.pulse=0;ems.history.reportPage=0;ems.history.detail=false;
        refreshHistoryBrowser();
      };
      function historyViewport() { var h=window.innerHeight||900; return {width:Math.min(window.innerWidth||1440,1560),height:h>800?Math.min(h-32,912):h}; }
      function refreshHistoryBrowser() {
        var v=historyViewport(), count=Math.max(2,Math.floor((v.height-270)/86));
        var filtered=sceneRecords.filter(function(r){return scope.historyMatches(r) && (ems.history.filter==='All' || ems.history.filter==='Fatal' && r.deaths>0 || ems.history.filter==='Open' && r.status==='Open');});
        ems.historyFilteredCount=filtered.length;ems.historyIndexPages=Math.max(1,Math.ceil(filtered.length/count));
        ems.history.indexPage=Math.max(0,Math.min(ems.history.indexPage,ems.historyIndexPages-1));
        ems.historyVisible=filtered.slice(ems.history.indexPage*count,(ems.history.indexPage+1)*count);
        ems.historyRecord=sceneRecords.find(function(r){return r.key===ems.history.key;}) || null;
        var model=historyViewer.build(ems.historyRecord,ems.history.tab,ems.history.seat,v);
        ems.historyPages=model.pages;ems.history.page=Math.max(0,Math.min(Math.floor(ems.history.page),model.pages.length-1));
        ems.historyPage=model.pages[ems.history.page];ems.historyJump=ems.history.page+1;
        refreshCaseVisual();
      }
      function refreshCaseVisual(){
        var record=ems.historyRecord||{},h=ems.history,v=historyViewport();
        var visual=caseVisuals.vehicle(record,h.pulse||0);
        h.pulse=Math.max(0,Math.min(h.pulse||0,Math.max(0,visual.events.length-1)));
        visual.windowStart=Math.floor(h.pulse/10)*10;visual.pulses=visual.events.slice(visual.windowStart,visual.windowStart+10).map(function(e,i){return Object.assign({},e,{index:visual.windowStart+i,height:Number.isFinite(e.peakG)?Math.max(2,e.peakG/visual.maxG*62):2});});
        visual.zone=visual.marks.find(function(z){return z.key===h.zone;})||visual.marks[0]||null;
        var narrative=caseNarrative.summary(record);visual.reportTitle=narrative.title;
        visual.reportPages=caseVisuals.textPages(narrative.text,200);
        h.reportPage=Math.max(0,Math.min(h.reportPage||0,visual.reportPages.length-1));visual.reportText=visual.reportPages[h.reportPage];
        var patients=record.occupants||[];visual.patient=patients.find(function(p){return (p.key||p.label)===h.seat;})||patients[0]||{};
        visual.zones=caseVisuals.body({assessed:true,findings:visual.patient.findings||[]});
        var readings=visual.patient.readings||[],current=visual.patient.vitals||{};if(!readings.length&&Object.keys(current).some(function(k){return Number.isFinite(current[k]);}))readings=[current];visual.sampleCount=readings.length;
        visual.trends=[['pulse','Pulse','bpm'],['oxygen','Oxygen','%']].map(function(pair){return {label:pair[1],unit:pair[2],plot:caseVisuals.plot(readings,pair[0],420,100)};});
        visual.careEntries=(Array.isArray(visual.patient.chart&&visual.patient.chart.entries)?visual.patient.chart.entries:[]).slice(-5);
        var costs=record.estimate||{};visual.costs=[['Billed',costs.billed],['Plan allowed',costs.allowed],['Insurer',costs.insurer],['Patient',costs.patient]];var max=Math.max(1,...visual.costs.map(function(c){return Number.isFinite(c[1])?c[1]:0;}));
        visual.costLines=visual.costs.map(function(c){return {label:c[0],value:c[1],width:Number.isFinite(c[1])?c[1]/max*100:0};});
        var family=ems.history.patientRegion||'all';visual.patientRegionLabel=family==='all'?'Reported injuries':(visual.zones.find(function(z){return z.key===family;})||{}).label||'Reported injuries';
        visual.patientFindings=(visual.patient.findings||[]).filter(function(f){return family==='all'||caseVisuals.family(f)===family;}).slice(0,2);
        ems.historyVisual=visual;
      }
      scope.historyPatientRegion=function(region){ems.history.patientRegion=region;refreshCaseVisual();};
      scope.historySelectPulse=function(index){ems.history.pulse=index;refreshCaseVisual();};
      scope.historyPulseStep=function(step){ems.history.pulse=Math.max(0,(ems.history.pulse||0)+step*10);refreshCaseVisual();};
      scope.historySelectZone=function(key){ems.history.zone=key;refreshCaseVisual();};
      scope.historyReportStep=function(step){ems.history.reportPage=(ems.history.reportPage||0)+step;refreshCaseVisual();};
      scope.historyToggleDetail=function(){ems.history.detail=!ems.history.detail;ems.history.page=0;refreshHistoryBrowser();};
      scope.historyOpenPatient=function(seat){ems.history.tab='occupants';ems.history.detail=false;scope.historySelectSeat(seat);};
      scope.historySearchChanged=function(){ems.history.indexPage=0;refreshHistoryBrowser();};
      scope.setHistoryFilter=function(filter){ems.history.filter=filter;scope.historySearchChanged();};
      scope.historyIndexStep=function(step){ems.history.indexPage+=step;refreshHistoryBrowser();};
      scope.historySelectSection=function(key){ems.history.tab=key;ems.history.page=0;ems.history.detail=false;refreshHistoryBrowser();};
      scope.historySelectSeat=function(seat){ems.history.seat=seat.key||seat.label;ems.history.page=0;refreshHistoryBrowser();};
      scope.historyPageStep=function(step){ems.history.page+=step;refreshHistoryBrowser();};
      scope.historyJumpPage=function(){if(Number.isFinite(ems.historyJump)){ems.history.page=ems.historyJump-1;refreshHistoryBrowser();}};
      function resizeHistory(){if(ems.historyOpen)scope.$evalAsync(refreshHistoryBrowser);}
      window.addEventListener('resize',resizeHistory);
      scope.$on('$destroy',function(){window.removeEventListener('resize',resizeHistory);});
      scope.historyValue = function (value, unit, places) {
        if (value === null || value === undefined || value === '') return '—';
        if (typeof value === 'number') return value.toLocaleString('en-US', {
          minimumFractionDigits: 0, maximumFractionDigits: places == null ? 1 : places
        }) + (unit ? ' ' + unit : '');
        return value;
      };
      scope.openCrashRecordReplay = function (record) {
        ems.historyOpen = false;
        scope.emsClose();
        scope.runInjuryReplay('watch', record.replay);
      };
      scope.emsDispositionLabel = function (outcome) {
        return {impound: 'Impounded', tow: 'Towed for total loss', reset: 'Reset on scene'}[outcome];
      };
      function vehicleResetTarget() {
        var vehicleId = Number(currentVehId);
        if (!Number.isInteger(vehicleId) || vehicleId <= 0 || scope.injuryReplayPlayback || scope.injuryReviewPaused) return null;
        var response = scope.response;
        if (!response.active) return {vehicleId: vehicleId, incidentId: null};
        if (response.vehicleId !== vehicleId || response.incidentId == null) return null;
        return {vehicleId: vehicleId, incidentId: response.incidentId};
      }
      scope.canResetEmsVehicle = function () { return !!vehicleResetTarget(); };
      scope.canResetEmsScene = function () {
        var target = vehicleResetTarget();
        return !!target && target.incidentId !== null;
      };
      scope.offerEmsSceneReset = function () {
        var target = vehicleResetTarget();
        if (!target || ems.concluding || ems.resetting) return;
        ems.resetPrompt = target;
        ems.resetError = '';
      };
      scope.cancelEmsSceneReset = function () {
        if (!ems.resetting) ems.resetPrompt = false;
      };
      scope.resetEmsScene = function () {
        var target = ems.resetPrompt;
        if (!target || ems.resetting || ems.concluding) return;
        function stillOnTarget() {
          var current = vehicleResetTarget();
          return current && current.vehicleId === target.vehicleId && current.incidentId === target.incidentId;
        }
        if (!stillOnTarget()) { ems.resetPrompt = false; return; }
        var response = scope.response;
        var request = {};
        ems.resetting = request;
        ems.resetError = '';
        var deadline = $timeout(function () {
          if (ems.resetting !== request) return;
          ems.resetting = null;
          ems.resetError = 'Reset timed out. Try again.';
        }, 6000);
        saveSceneReplay(function (file) {
          if (ems.resetting !== request) return;
          if (!stillOnTarget()) {
            $timeout.cancel(deadline);
            ems.resetting = null;
            ems.resetPrompt = false;
            return;
          }
          var key = recordCrash('Open', file || '');
          emsCommand('resetScene', target.incidentId === null ? {vehicleId: target.vehicleId} : target, function (result) {
            if (staleInstance()) return;
            scope.$evalAsync(function () {
              if (ems.resetting !== request) return;
              $timeout.cancel(deadline);
              ems.resetting = null;
              if (result !== true) {
                ems.resetError = typeof result === 'string' ? result : 'BeamNG could not reset the scene.';
                return;
              }
              if (key) saveCrashHistory(sceneRecords.map(function (record) {
                return record.key === key && record.status !== 'Concluded' && record.status !== 'Reset'
                  ? Object.assign({}, record, {status: 'Reset', vehicleDisposition: 'reset',
                  totalLoss: response.totalLoss === true}) : record;
              }));
              ems.activeRecordKey = null;
              ems.resetPrompt = false;
              rotateOccupantIdentities();
              scope.emsClose();
              scope.finishSceneReset();
            });
          });
        });
      };
      scope.$watch('response.incidentId', function () {
        ems.resetPrompt = false;
        ems.resetError = '';
      });
      scope.$on('VehicleFocusChanged', function () { ems.resetPrompt = false; });
      scope.concludeEmsScene = function () {
        var response = scope.response;
        if (!response.atScene || response.closureBlock || response.scene && response.scene.tool || ems.concluding) return;
        var incident = response.incidentId;
        ems.concluding = true;
        ems.error = '';
        saveSceneReplay(function (file) {
          var key = scope.response.incidentId === incident && file !== null && recordCrash('Recovery requested', file);
          if (!key) {
            ems.concluding = false;
            ems.error = file === null ? 'The recording could not be saved. The scene is still open.' : 'The crash record could not be saved.';
            return;
          }
          var disposition = response.vehicleDisposition || 'reset';
          emsCommand('conclude', { incidentId: incident, disposition: disposition }, function (result) {
            if (staleInstance()) return;
            scope.$evalAsync(function () {
              ems.concluding = false;
              if (result === true) {
                saveCrashHistory(sceneRecords.map(function (record) {
                  return record.key === key ? Object.assign({}, record, {
                    status: 'Concluded', vehicleDisposition: disposition, totalLoss: response.totalLoss === true
                  }) : record;
                }));
                ems.activeRecordKey = null;
                rotateOccupantIdentities();
                scope.emsClose();
              } else ems.error = typeof result === 'string' ? result : 'Vehicle recovery did not finish.';
            });
          });
        });
      };

      scope.$watchGroup(['response.recordKey', 'injuryReplay.sceneReplay'], function (values) {
        if (values[0] || values[1]) recordCrash('Open', '');
      });
      var historyTimer = $interval(function () { recordCrash('Open', ''); }, 5000);
      scope.$on('$destroy', function () { $interval.cancel(historyTimer); });
