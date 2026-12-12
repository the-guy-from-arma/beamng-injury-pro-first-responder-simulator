(function (root) {
  'use strict';

  function clamp(value, lower, upper) { return Math.max(lower, Math.min(upper, value)); }

  function nonnegative(value) {
    var number = Number(value);
    return Number.isFinite(number) ? Math.max(0, number) : 0;
  }

  function circulation(seat, profile, time) {
    var conditions = {};
    (seat.condition || []).forEach(function (condition) { conditions[condition.key] = condition; });
    var age = nonnegative(profile && profile.age) || 35;
    var kg = nonnegative(profile && profile.massKg);
    var hasProfile = kg > 0;
    var baselineMl = hasProfile ? kg * 70 : null;
    var lostMl = nonnegative(seat.bloodLostMl);
    if (hasProfile) lostMl = Math.min(baselineMl, lostMl);
    var loss = hasProfile ? lostMl / baselineMl : 0;
    var severeShock = conditions.shock && conditions.shock.level === 'decompensated';
    var earlyShock = conditions.shock && conditions.shock.level === 'early';
    var awareness = conditions.consciousness && conditions.consciousness.level;
    var unresponsive = awareness === 'unresponsive' || loss >= .4;
    var breathing = conditions.breathing || {};
    var failing = breathing.level === 'failing' || breathing.levelText === 'failing';
    var distressed = failing || breathing.level === 'laboured' || breathing.levelText === 'struggling';
    var pain = conditions.pain && conditions.pain.level;
    var fieldCare = seat.fieldCare || {};
    var drug=fieldCare.pharmacology || {};
    unresponsive = unresponsive || nonnegative(drug.sedation)>1.3;
    var painLoad = { mild: 3, moderate: 7, severe: 14, excruciating: 22 }[pain] || 0;
    painLoad = painLoad * (1-clamp(nonnegative(drug.analgesia)*.55,0,.85)) + nonnegative(fieldCare.placementPain);
    if (fieldCare.limb) painLoad = Math.round(painLoad * .82);
    var basePulse = age < 3 ? 115 : age < 6 ? 98 : age < 12 ? 88 : age < 17 ? 78 : 72;
    var baseResp = age < 3 ? 27 : age < 6 ? 23 : age < 12 ? 20 : age < 17 ? 17 : 15;
    var bloodLossPulse = Math.round(12 * clamp(loss / .15, 0, 1) +
      34 * clamp((loss - .15) / .25, 0, 1) - 85 * clamp((loss - .4) / .2, 0, 1));
    var impact = seat.impact;
    var impactAge = impact ? Math.max(0, time - impact.atS) : 0;
    var alarm = impact ? clamp((impact.peakG - 6) / 24, 0, 1) * Math.exp(-impactAge / 14) : 0;
    var stressPulse = seat.dead || unresponsive ? 0 : Math.round((28 * alarm + painLoad * .32) * (awareness === 'confused' ? .55 : 1));
    var breathingPulse = failing ? 16 : distressed ? 12 : 0;
    var pulse = clamp(basePulse + bloodLossPulse + painLoad + breathingPulse + stressPulse, 28, 205);
    var perfusion = clamp(1 - Math.max(0, loss - .12) * 1.85, .18, 1);
    // Affect open wound flow modestly during compensation, then taper as circulation weakens.
    var flowScale = perfusion * (1 + (stressPulse + painLoad) / basePulse * .35);
    var respiration = failing ? (fieldCare.ventilation ? 12 : 7) :
      clamp(baseResp + (distressed ? 10 : 0) + painLoad / 6 + loss * 16 + stressPulse / 5, 8, 44);
    respiration = fieldCare.ventilation ? Math.max(12,respiration) : Math.max(0,respiration-nonnegative(drug.respiratoryDepression)*10);
    var baselinePressure = age < 3 ? 90 : age < 6 ? 97 : age < 12 ? 104 : age < 17 ? 110 : 116;
    var fluidSupport = Math.min(8, nonnegative(fieldCare.fluidMl) * .012) * clamp(loss / .2, 0, 1);
    var systolic = clamp(baselinePressure + Math.min(stressPulse, 20) * .45 - Math.max(0, loss - .10) * 178 + fluidSupport - nonnegative(drug.hypotension)*18, 20, 155);
    var airwayPenalty = nonnegative(fieldCare.airwayPenalty);
    return {
      pulse: pulse, respiration: respiration, stressPulse: stressPulse, bloodLossPulse: bloodLossPulse, painPulse: painLoad,
      breathingPulse: breathingPulse, perfusion: perfusion, flowScale: flowScale,
      systolic: Math.round(systolic), diastolic: Math.round(systolic * (.64 + .09 * Math.min(loss / .4, 1))),
      oxygenTarget: clamp((failing ? (fieldCare.ventilation ? 88 : fieldCare.breathing ? 76 : fieldCare.oxygen ? 72 : 69) :
        distressed ? (fieldCare.breathing ? 94 : 89) : 98) - airwayPenalty - (fieldCare.ventilation ? 0 : clamp(nonnegative(drug.respiratoryDepression)*18,0,70)),0,100),
      baselineMl: baselineMl, lostMl: lostMl, loss: loss, failing: failing, distressed: distressed,
      severeShock: severeShock, earlyShock: earlyShock, unresponsive: unresponsive
    };
  }

  function vitalSigns(seat, profile, previous, time) {
    var heart = circulation(seat, profile, time);
    var lostMl = heart.lostMl;
    var loss = heart.loss;
    var bleed = seat.dead ? 0 : nonnegative(seat.bloodLossMlMin);
    var continuing = previous && !previous.dead && Number.isFinite(previous.time) && time >= previous.time;
    var elapsed = continuing ? time - previous.time : 0;
    var oxygen = continuing
      ? previous.oxygen + (heart.oxygenTarget - previous.oxygen) * (1 - Math.exp(-elapsed / (heart.distressed ? 8 : 16)))
      : heart.oxygenTarget;
    if (continuing && previous.oxygen === null) oxygen = heart.oxygenTarget;
    var resuscitations = nonnegative(seat.fieldCare && seat.fieldCare.resuscitations);
    var recoveryUntil = continuing && previous.recoveryUntil || 0;
    if (resuscitations > (continuing && previous.resuscitations || 0)) recoveryUntil = time + 25;
    var drugCollapse = heart.respiration < 4 || heart.systolic < 50 || oxygen < 65;
    var criticalCirculation = drugCollapse || heart.unresponsive && (loss >= .54 ||
      heart.failing && (oxygen <= 75 || loss >= .32));
    var collapseSince = criticalCirculation && time >= recoveryUntil
      ? (continuing && previous.collapseSince != null ? previous.collapseSince : time) : null;
    var arrest = !seat.dead && time >= recoveryUntil &&
      (continuing && previous.arrest || collapseSince !== null && time - collapseSince >= 4);
    var recovering = clamp((recoveryUntil - time) / 25, 0, 1);
    var status = seat.dead ? 'dead' : arrest ? 'arrest' : heart.failing || heart.severeShock || heart.unresponsive || oxygen < 88 || loss >= .3 ? 'critical' :
      heart.distressed || heart.earlyShock || oxygen < 94 || bleed > 0 || loss >= .12 ? 'watch' : 'stable';
    return {
      time: time, sedated: nonnegative(seat.fieldCare&&seat.fieldCare.pharmacology&&seat.fieldCare.pharmacology.sedation)>1.3, dead: !!seat.dead, status: status, arrest: arrest, collapseSince: collapseSince,
      resuscitations: resuscitations, recoveryUntil: recoveryUntil,
      pulse: seat.dead || arrest ? 0 : Math.round(heart.pulse + 12 * recovering),
      respiration: seat.dead || arrest ? 0 : Math.round(heart.respiration),
      systolic: seat.dead || arrest ? null : Math.round(heart.systolic * (1 - .18 * recovering)),
      diastolic: seat.dead || arrest ? null : Math.round(heart.diastolic * (1 - .15 * recovering)),
      bloodLossPulse: heart.bloodLossPulse, painPulse: heart.painPulse, breathingPulse: heart.breathingPulse,
      stressPulse: heart.stressPulse, perfusion: heart.perfusion,
      oxygen: seat.dead || arrest ? null : oxygen, bleed: bleed, baselineMl: heart.baselineMl, lostMl: lostMl,
      remainingMl: heart.baselineMl === null ? null : heart.baselineMl - lostMl,
      bloodShare: heart.baselineMl === null ? null : 1 - loss,
      conditions: (seat.condition || []).map(function (condition) {
        if (condition.key !== 'bloodLoss') return condition;
        return {
          key: condition.key, label: condition.label,
          levelText: loss >= .3 ? 'Severe' : loss >= .15 ? 'Moderate' : bleed > 0 ? 'Bleeding' : lostMl ? 'Mild' : 'None',
          tint: loss >= .3 ? 'critical' : loss >= .15 || bleed > 0 ? 'warn' : 'normal',
          plainDescription: bleed > 0 ? 'Blood volume is falling.' : 'No ongoing blood loss.'
        };
      })
    };
  }

  function gaussian(phase, center, width) {
    var distance = (phase - center) / width;
    return Math.exp(-distance * distance);
  }

  function waveform(kind, position, rate) {
    if (!(rate > 0)) return 0;
    var phase = ((position % 1) + 1) % 1;
    if (kind === 'breath') return .65 * Math.sin(phase * 2 * Math.PI);
    if (kind === 'oxygen') return 1.2 * gaussian(phase, .25, .12) + .22 * gaussian(phase, .57, .15) - .30;
    if (kind === 'compression') return .75 * Math.sin(phase * 2 * Math.PI);
    return .18 * gaussian(phase, .18, .045) - .16 * gaussian(phase, .33, .021) +
      1.05 * gaussian(phase, .37, .018) - .31 * gaussian(phase, .42, .027) + .24 * gaussian(phase, .64, .075);
  }

  function drawMonitor(canvas, model, phase) {
    var ctx = canvas.getContext('2d');
    if (!ctx || !model) return;
    var width = canvas.width;
    var pulseChannel = model.compressions
      ? ['compression', '#f4c475', model.compressions, phase.pulse, 'Compression artifact']
      : ['pulse', model.arrest ? '#f17872' : '#71e8af', model.pulse, phase.pulse, model.arrest ? 'No pulse' : 'Pulse'];
    var channels = [pulseChannel,
        ['oxygen', '#65dcf6', model.oxygen === null ? 0 : model.pulse, phase.pulse, 'SpO₂'],
        ['breath', '#f4c475', model.respiration, phase.breath, 'Respiration']];
    var rowH = canvas.height / channels.length;
    ctx.clearRect(0, 0, width, canvas.height);
    ctx.strokeStyle = '#203039';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var x = 20; x < width; x += 20) { ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); }
    for (var y = 16; y < canvas.height; y += 16) { ctx.moveTo(0, y); ctx.lineTo(width, y); }
    ctx.stroke();

    channels.forEach(function (channel, index) {
      var center = rowH * (index + .62);
      ctx.fillStyle = channel[1];
      ctx.strokeStyle = channel[1];
      ctx.lineWidth = 2;
      ctx.font = '600 16px system-ui, sans-serif';
      ctx.fillText(channel[4], 14, rowH * index + 21);
      ctx.beginPath();
      for (var x = 0; x <= width; x += 2) {
        var t = channel[3] - (width - x) / width * 6 * channel[2] / 60;
        var scale = channel[0] === 'oxygen' ? model.oxygen / 100 * model.perfusion : 1;
        var y = center - waveform(channel[0], t, channel[2]) * rowH * .37 * scale;
        if (!x) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    });
  }

  var api = { circulation: circulation, vitalSigns: vitalSigns, waveform: waveform, drawMonitor: drawMonitor };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BeamNGInjuryVitals = api;
})(typeof window !== 'undefined' ? window : globalThis);
