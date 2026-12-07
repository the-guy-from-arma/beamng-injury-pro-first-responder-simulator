(function (root) {
  'use strict';

  var USD = function (value) { return Math.round(value * 100) / 100; };
  var HEALTH = { deductible: 1955, coinsurance: .20, outOfPocketLimit: 6500, allowedShare: .72 };
  var AUTO = { deductible: 500, totalLossShare: .75 };
  var REGIONS = {
    us: { label: 'U.S. benchmark', hospital: 3297.26, ambulance: 1080 },
    california: { label: 'California benchmark', hospital: 4744.25, ambulance: 1461 }
  };
  var LABOR = {
    market: { label: 'U.S. insurance market', body: 68, paint: 68, frame: 93, mechanical: 127, supplies: 45 },
    retail: { label: 'San Francisco posted rates', body: 200, paint: 200, frame: 250, mechanical: 250, supplies: 75 }
  };
  var CIVIC = {
    value: 25400,
    source: 'Kelley Blue Book resale snapshot · 2018 Civic Type R Touring comparable',
    bumper: 388.65,
    hood: 763.06
  };

  function sum(rows, field) {
    return USD(rows.reduce(function (total, row) { return total + row[field]; }, 0));
  }

  function medical(seats, regional, policy) {
    return (seats || []).map(function (seat) {
      var injuries = seat.injuries || [];
      var care = seat.careTime || {};
      var severity = injuries.reduce(function (max, injury) {
        return Math.max(max, Number(injury.aisSeverity) || 0);
      }, 0);
      var rows = [];
      function add(label, units, unit, allowedRate, details) {
        if (!units) return;
        var billedRate = USD(allowedRate / policy.allowedShare);
        rows.push({ label: label, units: units, unit: unit, rate: billedRate, details: details,
          billed: USD(units * billedRate), allowed: USD(units * allowedRate) });
      }

      if (!seat.dead && (severity || care.hospitalDays > 0)) {
        var days = Math.max(0, Math.floor(care.hospitalDays || 0));
        var critical = severity >= 4 || seat.iss >= 25;
        var icu = critical ? Math.min(days, Math.max(1, Math.round(days * .35))) : 0;
        if (critical || severity >= 3 || days) {
          add('Ground ambulance', 1, 'trip', regional.ambulance, 'Estimated transport to hospital');
        }
        if (severity >= 2 || days) {
          add('Emergency facility', 1, 'visit', critical ? 1850 : 1250, 'Emergency department and supplies');
          add('Emergency clinician', 1, 'visit', critical ? 670 : 420, 'Professional evaluation');
          add('Imaging and laboratory tests', critical ? 3 : 1, 'set', critical ? 525 : 385,
            'Grouped diagnostic services');
          [
            { test: /^(head|face|neck|cervicalSpine)$/, label: 'Head and neck assessment', rate: 445 },
            { test: /^(chest|thorax|lung|heart)$/, label: 'Chest and breathing assessment', rate: 410 },
            { test: /^(abdomen|kidney|liver|spleen|bowel|stomach)$/, label: 'Abdominal and organ assessment', rate: 510 },
            { test: /^(pelvis|femur|leg|lowerLeg|knee|foot|upperArm|forearm|shoulder|hand|lumbarSpine|thoracicSpine)$/,
              label: 'Orthopedic assessment and stabilization', rate: 590 }
          ].forEach(function (service) {
            var indicated = injuries.some(function (injury) {
              return injury.aisSeverity >= 2 && service.test.test(injury.region);
            });
            if (indicated) add(service.label, 1, 'service', service.rate, 'Based on simulated injury regions');
          });
          add(critical ? 'Trauma procedures and anesthesia' : 'Treatment and supplies',
            1, 'episode', critical ? (severity >= 5 ? 19000 : 11000) : (severity >= 3 ? 2550 : 580),
            'Estimated treatment allowance');
        } else {
          add('Outpatient evaluation', 1, 'visit', 185, 'Minor injury assessment');
          add('Medication and wound care', 1, 'allowance', 45, 'Basic supplies');
        }
        add('Hospital ward', days - icu, 'day', regional.hospital, 'Standard inpatient care');
        add('Intensive care', icu, 'day', USD(regional.hospital * 2.15), 'Higher-acuity care multiplier');
        var rehabWeeks = Math.max(0, (Number(care.hours) || 0) / 168 - days / 7);
        add('Follow-up and rehabilitation', severity >= 2 ? Math.min(60, Math.max(1, Math.round(rehabWeeks * (critical ? 2 : 1)))) : 0,
          'visit', critical ? 220 : 155, 'Projected visits after discharge');
      }
      var billed = sum(rows, 'billed');
      var allowed = sum(rows, 'allowed');
      var deductible = Math.min(policy.deductible, policy.outOfPocketLimit, allowed);
      var coinsurance = USD(Math.min(policy.outOfPocketLimit - deductible, (allowed - deductible) * policy.coinsurance));
      return {
        key: seat.key, label: seat.label, dead: !!seat.dead, rows: rows, billed: billed, allowed: allowed,
        adjustment: USD(billed - allowed), deductible: deductible, coinsurance: coinsurance,
        patient: USD(deductible + coinsurance), paid: USD(allowed - deductible - coinsurance)
      };
    });
  }

  function getValue(vehicle, override) {
    if (Number.isFinite(override) && USD(override) > 0) return { amount: USD(override), source: 'Entered pre-loss value' };
    if (isCivic(vehicle)) return { amount: CIVIC.value, source: CIVIC.source };
    if (vehicle && Number.isFinite(vehicle.gameValue) && vehicle.gameValue > 0)
      return { amount: USD(vehicle.gameValue), source: 'BeamNG configuration value' };
    return { amount: null, source: 'Pre-loss value unavailable' };
  }

  function isCivic(vehicle) {
    return !!vehicle && String(vehicle.key).toLowerCase() === 'type2017' &&
      /type[- ]?r/i.test(vehicle.name || '');
  }

  function repair(crush, vehicle, hourly) {
    var rows = [];
    if (!crush) return { available: false, rows: rows, total: null };
    var civic = isCivic(vehicle) ? CIVIC : null;
    function add(label, category, detail, quantity, unit, rate) {
      if (!quantity) return;
      rows.push({ label: label, category: category, detail: detail, quantity: quantity, unit: unit,
        rate: rate, amount: USD(quantity * rate) });
    }
    function peak(keys) {
      return Math.max.apply(null, keys.map(function (key) { return Number(crush[key]) || 0; }));
    }
    function paint(label, hours, detail) {
      add(label + ' refinish', 'Refinish', detail, hours, 'hr', hourly.paint);
      add(label + ' paint materials', 'Materials', detail, hours, 'hr', hourly.supplies);
    }

    [
      { name: 'Front', keys: ['FL', 'FR'], part: 'Front bumper cover', allowance: civic ? civic.bumper : 425 },
      { name: 'Rear', keys: ['RL', 'RR'], part: 'Rear bumper and mounts', allowance: 485 },
      { name: 'Left front door', keys: ['SFL'], part: 'Left front door shell', allowance: 875 },
      { name: 'Right front door', keys: ['SFR'], part: 'Right front door shell', allowance: 875 },
      { name: 'Left rear side', keys: ['SRL'], part: 'Left rear panel', allowance: 895 },
      { name: 'Right rear side', keys: ['SRR'], part: 'Right rear panel', allowance: 895 },
      { name: 'Roof', keys: ['ROOFL', 'ROOFR', 'ROOFRL', 'ROOFRR'], part: 'Roof outer panel', allowance: 1100 }
    ].forEach(function (zone) {
      var depth = peak(zone.keys);
      if (depth < .045) return;
      var replace = depth >= .145;
      var detail = Math.round(depth * 100) + ' cm peak deformation';
      add(zone.name + (replace ? ' removal and fitting' : ' panel repair'), 'Body', detail,
        Math.min(12, Math.round((2 + depth * (replace ? 16 : 18)) * 2) / 2), 'hr', hourly.body);
      if (replace) add(zone.part, 'Parts', civic && zone.name === 'Front' ? 'OEM comparable 04711-TGH-A01ZZ' : 'Parts allowance', 1, 'ea', zone.allowance);
      paint(zone.name, replace ? 3.5 : 2, detail);
    });

    var front = peak(['FL', 'FR']);
    var structure = peak(['TPL', 'TPR', 'GHL', 'GHR', 'ROOFL', 'ROOFR', 'ROOFRL', 'ROOFRR']);
    if (front >= .24) {
      add('Hood panel', 'Parts', civic ? 'OEM comparable 60100-TGH-A00ZZ' : 'Parts allowance', 1, 'ea', civic ? civic.hood : 620);
      add('Hood fitting', 'Body', 'Fit and adjust', 2, 'hr', hourly.body);
      paint('Hood', 2.5, 'Prep and color blend');
    }
    if (front >= .30) {
      add('Cooling pack and support allowance', 'Parts', 'Inspect radiator, mounts and cooling lines', 1, 'ea', civic ? 980 : 780);
      add('Cooling and alignment checks', 'Mechanical', 'Inspect front mechanical systems', 4, 'hr', hourly.mechanical);
    }
    if (structure >= .09 || front >= .24 || peak(['RL', 'RR']) >= .24) {
      add('Structure measurement and correction', 'Frame', 'Verify dimensions on a bench',
        Math.min(18, Math.round(3 + Math.max(structure, front * .45) * 16)), 'hr', hourly.frame);
    }
    if (rows.length) {
      add('Pre- and post-repair inspections', 'Mechanical', 'Damage verification and systems check', 1.5, 'hr', hourly.mechanical);
      add('Clips, fasteners and shop supplies', 'Materials', 'Consumables allowance', 1, 'lot', 48);
    }
    return { available: true, rows: rows, total: sum(rows, 'amount') };
  }

  function totalLossDecision(repairAmount, value, rule, salvageInput, policy, incident) {
    var salvageRule = rule === 'salvage';
    var salvage = Number.isFinite(salvageInput) && salvageInput >= 0 ? USD(salvageInput) : null;
    var limit = value === null ? null : USD(value * (salvageRule ? 1 : policy.totalLossShare));
    var comparison = repairAmount === null || (salvageRule && salvage === null)
      ? null : USD(repairAmount + (salvageRule ? salvage : 0));
    var decision = {
      status: 'pending', label: 'Estimate pending', repair: repairAmount, limit: limit,
      comparison: comparison, repairShare: value > 0 && repairAmount !== null ? repairAmount / value : null,
      salvage: salvage, margin: null
    };
    if (incident === false) return Object.assign(decision, { status: 'idle', label: 'No crash recorded' });
    if (repairAmount === null) { decision.reason = 'This crash supplied no deformation measurements for pricing.'; return decision; }
    if (repairAmount === 0) return Object.assign(decision, { status: 'clear', label: 'No billable damage',
      reason: 'The recorded deformation produced no priced repair operations.' });
    if (value === null) { decision.reason = 'Enter a pre-loss value under Vehicle repair to complete the assessment.'; return decision; }
    if (salvageRule && (salvage === null || salvage > value)) {
      decision.reason = 'Enter a salvage value between $0 and the pre-loss value.';
      return decision;
    }
    var totalLoss = comparison >= limit;
    return Object.assign(decision, { status: totalLoss ? 'total' : 'repair',
      label: totalLoss ? 'Total loss' : 'Repairable under this policy',
      margin: USD(Math.abs(comparison - limit)),
      reason: totalLoss ? 'The assessed cost meets or exceeds the policy limit.' : 'The assessed cost falls below the policy limit.' });
  }

  function collision(shop, value, policy, decision) {
    if (decision.status === 'idle' || decision.status === 'pending') return null;
    if (decision.status === 'clear') return { disposition: 'No repair items', eligible: 0, deductible: 0, paid: 0, owner: 0 };
    var totalLoss = decision.status === 'total';
    var base = totalLoss ? value : Math.min(decision.repair, shop);
    var deductible = Math.min(base, policy.deductible);
    return {
      disposition: totalLoss ? 'Simulated total loss' : 'Repair estimate',
      eligible: USD(base), deductible: deductible, paid: USD(base - deductible),
      owner: totalLoss ? deductible : USD(shop - (base - deductible))
    };
  }

  function estimate(input) {
    var region = REGIONS[input.region] || REGIONS.us;
    var hourly = LABOR[input.labor] || LABOR.market;
    var bills = medical(input.seats, region, HEALTH);
    var vehicle = input.vehicle || {};
    var shop = repair(input.crush, vehicle, hourly);
    var market = input.labor === 'retail' ? repair(input.crush, vehicle, LABOR.market) : shop;
    var value = getValue(vehicle, input.valueOverride);
    var decision = totalLossDecision(market.total, value.amount, input.lossRule, input.salvage, AUTO, input.hasCrash);
    return {
      region: region, hourly: hourly, bills: bills, medicalBilled: sum(bills, 'billed'), medicalAllowed: sum(bills, 'allowed'),
      medicalAdjustment: sum(bills, 'adjustment'), medicalPatient: sum(bills, 'patient'), medicalPaid: sum(bills, 'paid'),
      health: HEALTH, auto: AUTO, shop: shop, market: market, value: value, decision: decision,
      claim: collision(shop.total, value.amount, AUTO, decision)
    };
  }

  var api = { estimate: estimate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BeamNGInjuryReportCosts = api;
})(typeof window !== 'undefined' ? window : globalThis);
