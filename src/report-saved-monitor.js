      function buildSavedReportMonitor(record, secondary) {
        function measured(value) { return Number.isFinite(value) ? value : null; }

        var monitor = { seats: [], bySeat: Object.create(null), paused: true, archived: true };
        (record.occupants || []).forEach(function (patient, index) {
          if (!!window.BeamNGOtherVehicles.otherPatientVehicleId(patient) !== !!secondary) return;
          var key = patient.key || patient.label;
          var vital = patient.vitals || {};
          var conditions = (patient.conditions || []).map(function (condition, index) {
            return { key: index, label: condition.label, levelText: condition.value,
              plainDescription: condition.description, tint: condition.tint };
          });
          var injuries = (patient.findings || []).map(function (finding, index) {
            return { id: index, name: finding.title, title: finding.title, cause: finding.cause,
              region: finding.region, aisSeverity: measured(finding.ais), severityWord: finding.severity,
              plainDescription: finding.description };
          });
          var summary = patient.dead ? 'Deceased' : patient.status || 'Condition not recorded';
          var restraint = patient.restraint || '';
          monitor.seats.push({ key: key, label: patient.label || 'Occupant', figureIndex: index, dead: !!patient.dead,
            stateText: summary, deathCause: patient.cause, survivalPercent: measured(patient.survival),
            iss: measured(patient.iss), peakG: measured(patient.force), restraintLabel: restraint,
            harness: patient.harness === true || /harness/i.test(restraint),
            belted: /belt|seatbelt/i.test(restraint) && !/unbelted|no belt/i.test(restraint), helmet: patient.helmet,
            profile: { age: measured(patient.age), massKg: measured(patient.mass) },
            careTime: { hours: measured(patient.recoveryHours), hospitalDays: measured(patient.hospitalDays), permanent: patient.permanent },
            condition: conditions, injuries: injuries, vehicleLabel: patient.vehicleLabel });

          var baseline = measured(vital.baseline), remaining = measured(vital.remaining);
          var readings = Object.values(patient.readings || {}).filter(Boolean);
          var last = readings[readings.length - 1];
          if (!last || last.time !== vital.time) readings.push(vital);
          else readings[readings.length - 1] = vital;
          var plots = [
            { key: 'pulse', label: 'Pulse (bpm)' },
            { key: 'oxygen', label: 'SpO₂ (%)' },
            { key: 'respiratory', label: 'Breathing (/min)' }
          ].map(function (series) {
            return Object.assign(series, injuryModules.BeamNGClinicalVisuals.plot(readings, series.key, 360, 44));
          });
          monitor.bySeat[key] = {
            pulse: measured(vital.pulse), oxygen: measured(vital.oxygen), respiration: measured(vital.respiratory),
            systolic: measured(vital.systolic), diastolic: measured(vital.diastolic), baselineMl: baseline,
            remainingMl: remaining, lostMl: measured(vital.lost), bleed: measured(vital.bleed), conditions: conditions,
            bloodShare: baseline > 0 && remaining !== null ? Math.max(0, Math.min(1, remaining / baseline)) : null,
            dead: !!patient.dead, arrest: vital.status === 'arrest' || summary === 'Cardiac arrest',
            assisted: !!(patient.treatment && patient.treatment.ventilation), summary: summary,
            status: patient.dead ? 'dead' : vital.status || 'recorded', plots: plots,
            hasTrend: plots.some(function (plot) { return plot.count >= 2; })
          };
        });
        return monitor;
      }

      function paintSavedReportFigures() {
        var root = appRootEl || element[0];
        var report = scope.savedFullReport;
        if (!root || !report) return;
        report.monitor.seats.forEach(function (seat) {
          var container = root.querySelector('[data-saved-report-figure="' + seat.figureIndex + '"]');
          if (!container || container.savedReportSeat === seat) return;
          var namespace = 'savedCrash' + seat.figureIndex;
          var def = seatDef(seat.key);
          container.innerHTML = bodyFigureSvgFor(namespace, def && def.side);
          var prefix = figureIdPrefix(namespace);
          container.querySelector('#' + prefix + 'FigureSeatbelt').style.display = seat.belted && !seat.harness ? '' : 'none';
          container.querySelector('#' + prefix + 'FigureHarness').style.display = seat.harness ? '' : 'none';
          container.querySelector('#' + prefix + 'FigureHelmet').style.display = seat.helmet ? '' : 'none';
          paintFigureSeverities(container, namespace, computeBodyFigureSeverities(seat.injuries, 0, 0));
          container.savedReportSeat = seat;
        });
      }
