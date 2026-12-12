(function (root) {
  'use strict';

  function numeric(value, scale) {
    return Number.isFinite(value) ? Math.round(value * (scale || 1) * 10) / 10 : null;
  }

  function vehicleStats(info, vehicle, gauges) {
    var name = (vehicle.name || '').trim() || vehicle.key || info.model || 'Player vehicle';
    return {
      name: name, config: vehicle.config, key: vehicle.key || info.model, level: vehicle.level,
      year: numeric(info.modelYear || info.year), gameValue: numeric(vehicle.gameValue),
      cage: typeof info.rollCage === 'boolean' ? info.rollCage : null,
      seats: info.seatsKnown && info.partsKnown ? numeric(info.frontSeats + info.rearSeats) : null,
      gauges: gauges
    };
  }

  function impactStats(buffers, events, zones, peak, deltaV, structure) {
    var captures = [];
    buffers.forEach(function (sample) {
      if (!sample || !sample.t || !sample.t.length) return;
      if (!captures.length || sample.firstChunkOfCapture !== false) {
        captures.push({ id: captures.length + 1, approach: numeric(sample.preImpactGroundSpeedMs, 2.236936),
          samples: 0, peak: 0, roll: null, roof: null, dash: null, door: null });
      }
      var capture = captures[captures.length - 1];
      capture.speedEnd = numeric(sample.captureEndGroundSpeedMs, 2.236936);
      capture.samples += sample.t.length;
      capture.chunks = (capture.chunks || 0) + 1;
      if (sample.sampleRateHz > 0) capture.sampleSeconds = Math.round(((capture.sampleSeconds || 0) + sample.t.length / sample.sampleRateHz) * 1000) / 1000;
      capture.rate = numeric(sample.sampleRateHz);
      capture.stop = sample.stopReason || '';
      capture.peak = Math.max(capture.peak, numeric(sample.peakResultantG) || 0);
      capture.velocityDelta = numeric(sample.trueDvMaxMs, 2.236936);
      capture.airborne = numeric(sample.flightBeforeS);
      if (sample.rolloverTrackingAvailable) {
        capture.roll = Math.max(capture.roll || 0, numeric(sample.rolloverQuarterTurns) || 0);
        capture.roofContact = capture.roofContact || sample.rolloverRoofContact === true;
        capture.rollRate = Math.max(capture.rollRate || 0, numeric(sample.rolloverPeakRollRateDegS) || 0);
      }
      if (sample.intrusionTrackingAvailable) {
        capture.roof = Math.max(capture.roof || 0, numeric(sample.intrusionRoofDepthM, 100) || 0);
        capture.door = Math.max(capture.door || 0, numeric(sample.intrusionDoorDepthM, 100) || 0);
        capture.dash = Math.max(capture.dash || 0, numeric(sample.intrusionDashDepthM, 100) || 0);
      }
    });
    var crashPulses = events.slice(0, 40).map(function (event) {
      return { id: event.id, capture: event.capture, offsetMs: event.offsetMs, direction: event.direction,
        bearing: event.bearing, durationMs: event.durationMs, mph: numeric(event.mph), peakG: numeric(event.peakG),
        longitudinal: numeric(event.dv.dvxMs, 2.236936), lateral: numeric(event.dv.dvyMs, 2.236936),
        vertical: numeric(event.dv.dvzMs, 2.236936) };
    });
    return {
      peak: peak > 0 ? numeric(peak) : null, deltaV: deltaV > 0 ? numeric(deltaV, 2.236936) : null,
      approach: captures.length ? captures[0].approach : null,
      direction: crashPulses.length ? crashPulses.reduce(function (max, event) {
        return event.peakG > max.peakG ? event : max;
      }).direction : '', pulseCount: events.length, captures: captures.slice(0, 30),
      captureCount: captures.length, events: crashPulses, zones: zones, structure: structure ? {
        total: structure.total, deformed: structure.deformed, broken: structure.broken
      } : null
    };
  }

  function patientSnapshot(seat, profile, vital, response) {
    var care = seat.careTime || {};
    return {
      key: seat.key, label: seat.label, status: (seat.dead||response.dead||response.fieldCare&&response.fieldCare.medicalDeath) ? 'Deceased' : (vital.arrest ? 'Cardiac arrest' : (vital.summary || seat.stateText || seat.status || 'Unclassified')),
      dead: !!(seat.dead||response.dead||response.fieldCare&&response.fieldCare.medicalDeath), age: numeric(profile.age), mass: numeric(profile.massKg), restraint: seat.restraintLabel,
      helmet: !!seat.helmet, survival: numeric(seat.survivalPercent), iss: numeric(seat.iss),
      force: numeric(seat.peakG), permanent: !!seat.permanent, recoveryHours: numeric(care.hours),
      hospitalDays: numeric(care.hospitalDays), cause: seat.deathCause, priority: response.priority,
      outcome: response.state, care: Object.keys(seat.fieldCare || {}).filter(function (key) { return seat.fieldCare[key]; }),
      chart: response.chart ? JSON.parse(JSON.stringify(response.chart)) : null,
      resuscitation: response.lastResuscitation || null,
      coroner: response.coroner ? JSON.parse(JSON.stringify(response.coroner)) : null,
      treatment: JSON.parse(JSON.stringify(response.fieldCare || seat.fieldCare || {})),
      findingCount: (seat.injuries || []).length,
      assessed: response.assessed === true, vitals: {
        time: numeric(seat.patientElapsedS), pulse: numeric(vital.pulse), oxygen: numeric(vital.oxygen),
        systolic: numeric(vital.systolic), diastolic: numeric(vital.diastolic),
        respiratory: numeric(vital.respiration), baseline: numeric(vital.baselineMl), remaining: numeric(vital.remainingMl),
        lost: numeric(vital.lostMl), bleed: numeric(vital.bleed), status: vital.status
      },
      conditions: (vital.conditions || seat.condition || []).map(function (state) {
        return { label: state.label, value: state.levelText, description: state.plainDescription, tint: state.tint };
      }),
      findings: (seat.injuries || []).slice(0, 32).map(function (injury) {
        return { title: injury.title || injury.name, severity: injury.severityWord, ais: numeric(injury.aisSeverity),
          region: injury.region, cause: injury.cause, description: injury.plainDescription || injury.clinicalDescription };
      })
    };
  }

  function estimateSnapshot(estimate) {
    return {
      disposition: estimate.decision.label, dispositionStatus: estimate.decision.status, reason: estimate.decision.reason,
      value: estimate.value.amount, valueSource: estimate.value.source, shop: estimate.shop.total, market: estimate.market.total,
      repairShare: estimate.decision.repairShare, limit: estimate.decision.limit, salvage: estimate.decision.salvage,
      medicalRegion: estimate.region.label, billed: estimate.medicalBilled, allowed: estimate.medicalAllowed,
      insurer: estimate.medicalPaid, patient: estimate.medicalPatient, collision: estimate.claim,
      hourly: estimate.hourly,
      repairLines: estimate.shop.rows.slice(0, 32).map(function (line) {
        return { label: line.label, quantity: line.quantity, unit: line.unit, amount: line.amount };
      }),
      bills: estimate.bills.map(function (bill) {
        return { label: bill.label, billed: bill.billed, allowed: bill.allowed, patient: bill.patient, rows: bill.rows.slice(0, 16) };
      })
    };
  }

  var api = { vehicleStats: vehicleStats, impactStats: impactStats, patientSnapshot: patientSnapshot,
    estimateSnapshot: estimateSnapshot };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BeamNGInjuryHistory = api;
})(typeof window !== 'undefined' ? window : globalThis);
