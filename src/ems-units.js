      var unitQuestions = {
        coroner: [],
        tow: [
          ['access', 'Is there room to load the damaged vehicle?', ['Loading area clear', 'Traffic control needed', 'Access blocked']],
          ['condition', 'Can the vehicle roll onto the carrier?', ['Can roll', 'Winch required', 'Unknown']],
          ['destination', 'Where should the vehicle go?', ['Insurance holding yard', 'Salvage yard', 'Awaiting instructions']]
        ],
        engine: [
          ['traffic', 'Is the approach protected from traffic?', ['Protected', 'Traffic hazard', 'Unknown']],
          ['vehicle', 'Is the vehicle stable?', ['Stable', 'Unstable', 'Unknown']],
          ['fire', 'Are fire, smoke, or fluids visible?', ['None visible', 'Smoke or fire', 'Fluid leak', 'Unknown']]
        ],
        ladder: [
          ['access', 'Can crews reach the occupants?', ['Access clear', 'Access blocked', 'Unknown']],
          ['entrapment', 'Is any occupant trapped?', ['None observed', 'Suspected', 'Confirmed', 'Unknown']],
          ['tools', 'What support has been requested?', ['None yet', 'Extrication tools', 'Scene lighting', 'Additional crew']]
        ],
        police: [
          ['scene', 'What is the traffic control status?', ['Scene secured', 'Traffic still moving', 'Road closed', 'Unknown']],
          ['evidence', 'What information has been collected?', ['Vehicle observations', 'Witness statement', 'Video reviewed', 'Pending']],
          ['disposition', 'What is the current disposition?', ['Investigation open', 'Warning considered', 'Citation considered', 'No action']]
        ],
        ems: [
          ['access', 'Can the medic reach the occupants?', ['Access clear', 'Access blocked', 'Unknown']],
          ['resources', 'Are additional medical resources needed?', ['One crew sufficient', 'Additional medic requested', 'Transport requested', 'Unknown']],
          ['triage', 'What is the scene triage status?', ['Assessment pending', 'Assessment underway', 'Patients assessed', 'Handoff underway']]
        ]
      };
      function updateCrewReports(data) {
        if (!data.active || !data.units || !ems.unitForms) return;
        var impacts=injuryModules.BeamNGInjuryHistory.impactStats(replayStore().items, currentImpactEvents(),
          injuryModules.BeamNGInjuryReconstruction.damageZones(sessionCrush),sessionCrashPeakG,
          Math.hypot(sessionImpactDvXMs,sessionImpactDvYMs,sessionImpactDvZMs),null);
        var reports=injuryModules.BeamNGIncidentNarrative.build({response:data,impacts:impacts,
          driver:occupantIdentity('driver'),profile:activeOccupants.driver || {},
          vehicle:reportVehicle && reportVehicle.name,fire:patientFireDoseS>0});
        Object.keys(data.units).forEach(function(key){
          var unit=data.units[key],report=reports[unit.role || key];
          if(unit.status!=='on_scene' || !report) return;
          var previous=ems.unitForms[key];
          ems.unitForms[key]={answers:report.answers,notes:report.notes,dirty:false,automated:true,
            saved:{time:data.elapsed,title:report.title,answers:report.answers,notes:report.notes,automated:true}};
        });
      }
      scope.$watch('response',function(data){updateCrewReports(data || {});});
      var citationCatalog = __INJURY_TRAFFIC_CATALOG__;
      var citationKey = 'beamngInjuryEffects.sceneCitations.v1';
      var citations = injuryEffectsApi.readPreference(injuryEffectsStorage, citationKey, []);
      if (!Array.isArray(citations)) citations = [];
      ems.unitQuestions = unitQuestions;
      ems.citationCatalog = citationCatalog;
      ems.citations = citations;
      ems.violationCategories = ['Operation', 'Speeding', 'DUI / DWI'].concat(Object.keys(citationCatalog).filter(function (category) {
        return ['Operation', 'Speeding', 'DUI / DWI'].indexOf(category) === -1;
      }));
      ems.evidenceSources = ['Officer observation', 'Witness statement', 'Camera footage', 'Vehicle or document inspection'];
      var identityKey = 'beamngInjuryEffects.occupantIdentities.v1';
      var identities = injuryEffectsApi.readPreference(injuryEffectsStorage, identityKey, {}) || {};
      var givenNames = ['Avery', 'Camila', 'Jordan', 'Mateo', 'Naomi', 'Quinn', 'Riley', 'Samira', 'Adrian', 'Elena', 'Morgan', 'Dylan', 'Maya', 'Owen', 'Sofia', 'Zoe'];
      var surnames = ['Reed', 'Ramirez', 'Chen', 'Bennett', 'Brooks', 'Patel', 'Rivera', 'Okafor', 'Clark', 'Park', 'Nguyen', 'Flores', 'Carter', 'Shah', 'Foster', 'Garcia'];

      function occupantIdentity(key) {
        var age = Math.round(activeOccupants[key].age);
        var previous = identities[key];
        if (!previous || previous.age !== age) {
          var seed = Math.floor(Math.random() * 1e9);
          var born = new Date();
          born.setDate(1);
          born.setMonth(seed % (born.getMonth() + 1));
          born.setFullYear(born.getFullYear() - age);
          previous = identities[key] = {
            name: givenNames[seed % givenNames.length] + ' ' + surnames[Math.floor(seed / givenNames.length) % surnames.length],
            id: 'BL-' + ('000000000' + seed).slice(-9),
            age: age,
            birthDate: born.getFullYear() + '-' + ('0' + (born.getMonth() + 1)).slice(-2) + '-01'
          };
          injuryEffectsApi.savePreference(injuryEffectsStorage, identityKey, identities);
        }
        return previous;
      }

      function populateOccupantIdentities() {
        ems.identities = (scope.reportSeats || []).map(function (seat) {
          return { key: seat.key, label: seat.label, person: occupantIdentity(seat.key) };
        });
        if (!ems.citation.subject) {
          var driver = ems.identities.find(function (entry) { return entry.key === 'driver'; });
          if (driver) scope.emsCitationSubject(driver);
        }
      }

      function rotateOccupantIdentities() {
        identities = {};
        occupantSeats.forEach(function (seat) { occupantIdentity(seat.key); });
        ems.citation = newCitation();
        populateOccupantIdentities();
      }

      scope.emsCitationSubject = function (entry) {
        ems.citation.subject = entry;
        ems.citation.driver = entry.person.name;
        updateCitationVehicle();
      };

      function updateCitationVehicle() {
        if (!reportVehicle || reportVehicle.id !== reportVehicleId()) return;
        var previous = ems.citation.prefilledVehicle;
        var value = [reportVehicle.plate, reportVehicle.name].filter(Boolean).join(' · ').slice(0, 80);
        if (!ems.citation.vehicle || ems.citation.vehicle === previous) ems.citation.vehicle = value;
        ems.citation.prefilledVehicle = value;
      }

      scope.$on('BeamNGInjuryReportVehicle', updateCitationVehicle);

      scope.emsSelectUnit = function (key) {
        var unit = scope.response.units && scope.response.units[key];
        var role = unit && (unit.role || key);
        if (!unit || !unitQuestions[role]) return;
        if (key === 'ems') { ems.unit = null; return; }
        ems.unit = key;
        ems.unitForms[key] = ems.unitForms[key] || { answers: {}, notes: '' };
        if (role === 'police') {
          populateOccupantIdentities();
          requestReportVehicle();
        }
      };

      scope.emsChooseObservation = function (question, answer) {
        var form = ems.unitForms[ems.unit];
        if (form.answers[question] === answer) delete form.answers[question];
        else form.answers[question] = answer;
        form.dirty = true;
      };

      scope.emsSaveUnitAssessment = function () {
        var unit = scope.response.units && scope.response.units[ems.unit];
        var assessment = ems.unitForms[ems.unit];
        if (!unit || unit.status !== 'on_scene' || !assessment ||
            (!Object.keys(assessment.answers).length && !assessment.notes.trim())) return;
        assessment.saved = { time: scope.response.elapsed, answers: Object.assign({}, assessment.answers), notes: assessment.notes };
        assessment.dirty = false;
        recordCrash('Open', '');
      };

      scope.emsCitationCategory = function (category) {
        ems.citation.category = category;
        ems.citation.offense = '';
        ems.citation.query = '';
      };

      scope.emsCitationMatches = function (entry) {
        return entry[0].toLowerCase().includes((ems.citation.query || '').trim().toLowerCase());
      };

      scope.emsCitationViolation = function (entry) {
        ems.citation.offense = entry[0];
        ems.citation.amount = entry[1];
      };

      scope.emsCanAddCitation = function () {
        var draft = ems.citation;
        return !!(draft.offense && (draft.offense !== 'Custom violation' || (draft.custom || '').trim()) &&
          (draft.source || (draft.evidence || '').trim()));
      };

      scope.emsCitationAdd = function () {
        var draft = ems.citation;
        if (!scope.emsCanAddCitation()) return;
        var offense = draft.offense === 'Custom violation' ? (draft.custom || '').trim() : draft.offense;
        var evidence = [draft.source, (draft.evidence || '').trim()].filter(Boolean).join(' · ');
        if (draft.items.some(function (item) { return item.offense === offense && item.evidence === evidence; })) return;
        draft.items.push({ offense: offense, evidence: evidence, amount: Math.min(1000000, Math.max(0, Math.round(Number(draft.amount) || 0))) });
        draft.evidence = '';
        draft.source = '';
        draft.offense = '';
        draft.custom = '';
        draft.amount = null;
      };

      scope.emsCitationTotal = function (items) {
        return items.reduce(function (total, item) { return total + item.amount; }, 0);
      };

      function newCitation() {
        return { subject: null, driver: '', vehicle: '', category: 'Operation', query: '', items: [] };
      }

      scope.emsIssueCitation = function () {
        var draft = ems.citation;
        var response = scope.response;
        var police = response.units && response.units[ems.unit];
        if (!response.active || !police || (police.role || ems.unit) !== 'police' ||
            police.status !== 'on_scene' || !draft.driver.trim() || !draft.items.length) return;
        var stamp = Date.now();
        var record = {
          id: 'C-' + stamp + '-' + citations.length, issuedAt: stamp, location: response.location, incident: response.recordKey,
          driver: draft.driver.trim(), subject: draft.subject && draft.subject.person, vehicle: draft.vehicle.trim(), items: draft.items.slice(),
          unit: police.label, notes: ems.unitForms[ems.unit] && ems.unitForms[ems.unit].notes || '',
          total: scope.emsCitationTotal(draft.items)
        };
        citations.unshift(record);
        if (citations.length > 100) citations.length = 100;
        injuryEffectsApi.savePreference(injuryEffectsStorage, citationKey, citations);
        ems.lastCitation = record;
        ems.citation = newCitation();
        ems.citation.driver = record.driver;
        ems.citation.vehicle = record.vehicle;
        ems.citation.subject = draft.subject;
        ems.citation.prefilledVehicle = draft.prefilledVehicle;
        recordCrash('Open', '');
      };

      ems.unitForms = {};
      ems.citation = newCitation();
      scope.$watch('response.incidentId', function (id, previous) {
        if (id === previous) return;
        ems.unit = null;
        ems.unitForms = {};
        ems.citation = newCitation();
        ems.lastCitation = null;
        if (ems.open && !scope.response.atScene) scope.emsSelectUnit('ems');
      });
