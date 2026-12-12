(function (root) {
  'use strict';

  function clamp(value, lower, upper) { return Math.max(lower, Math.min(upper, value)); }

  function nonnegative(value) {
    var number = Number(value);
    return Number.isFinite(number) ? Math.max(0, number) : 0;
  }

  function respiratorySeverity(injuries) {
    return (injuries || []).reduce(function (worst, injury) {
      if (!injury) return worst;
      var level = injury.aisSeverity || 0;
      var region = injury.region;
      if (region === 'lung' && level >= 3 || region === 'chest' && level >= 4 ||
          (region === 'neck' || region === 'cervicalSpine') && level >= 5) return Math.max(worst, level);
      return worst;
    }, 0);
  }

  function respiratoryReserve(severity, seconds) {
    if (severity < 3) return 1;
    var horizon = 300 / (1 + (severity - 3) * .35);
    var progress = clamp(nonnegative(seconds) / horizon, 0, 1);
    return clamp(1 - progress * (.6 + .4 * progress), 0, 1);
  }

  function breathingObservation(state) {
    var label = 'Breathing without distress';
    var description = 'Spontaneous breathing is present.';
    var tint = 'normal';
    if (state.absent) {
      label = 'Not breathing';
      description = 'No spontaneous breaths are recorded.';
      tint = 'critical';
    } else if (state.assisted) {
      label = 'Assisted ventilation';
      description = 'The displayed breaths are being delivered by ventilation.';
      tint = state.failing ? 'critical' : 'warn';
    } else if (state.failing) {
      label = 'Breathing failing';
      description = 'Spontaneous breaths are weak or too slow.';
      tint = 'critical';
    } else if (state.distressed) {
      label = 'Laboured breathing';
      description = 'The patient is breathing with difficulty.';
      tint = 'warn';
    }
    return {key: 'breathing', label: 'Breathing', levelText: label, plainDescription: description, tint: tint};
  }

  function addTrend(current, previous) {
    var samples = previous && current.time >= previous.time && previous.samples || [];
    samples = samples.filter(function (sample) { return sample.time >= current.time - 35; });
    var last = samples[samples.length - 1];
    if (!last || current.time - last.time >= 3) {
      samples.push({time: current.time, oxygen: current.oxygen, pressure: current.systolic, respiration: current.respiration});
    }
    current.samples = samples;
    var first = samples[0];
    if (!first || current.time - first.time < 10 || current.dead || current.arrest) return current;
    var oxygen = Number.isFinite(current.oxygen) && Number.isFinite(first.oxygen) ? Math.round(current.oxygen - first.oxygen) : 0;
    var pressure = Number.isFinite(current.systolic) && Number.isFinite(first.pressure) ? current.systolic - first.pressure : 0;
    var respiration = Number.isFinite(current.respiration) && Number.isFinite(first.respiration) ? current.respiration - first.respiration : 0;
    if (Math.abs(oxygen) < 2 && Math.abs(pressure) < 5 && Math.abs(respiration) < 3) return current;
    var declining = oxygen <= -2 || pressure <= -5 ||
      (current.breathingFailing && respiration <= -3 && !current.assisted);
    var improving = oxygen >= 2 || pressure >= 5;
    current.trend = {
      label: declining ? 'Declining' : improving ? 'Improving' : 'Breathing changed',
      declining: declining,
      seconds: Math.round(current.time - first.time),
      oxygen: Math.abs(oxygen) >= 2 ? oxygen : null,
      pressure: Math.abs(pressure) >= 5 ? pressure : null,
      respiration: Math.abs(respiration) >= 3 ? respiration : null
    };
    return current;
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
    var reserve = Number.isFinite(seat.breathingReserve) ? clamp(seat.breathingReserve, 0, 1) : 1;
    var absentBreathing = /^(absent|apnea|apnoea|not breathing)$/i;
    var apnea = absentBreathing.test(breathing.level || '') || absentBreathing.test(breathing.levelText || '');
    var initialFailure = apnea || breathing.level === 'failing' || breathing.levelText === 'failing';
    var failing = initialFailure || reserve <= .4;
    var distressed = failing || reserve < 1 || breathing.level === 'laboured' || breathing.levelText === 'struggling';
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
    var respiration = initialFailure ? 7 * reserve :
      clamp(baseResp + (distressed ? 10 : 0) + painLoad / 6 + loss * 16 + stressPulse / 5, 8, 44);
    if (apnea || reserve <= .14) respiration = 0;
    else if (reserve < 1) respiration = Math.min(respiration * (.62 + .38 * reserve), 31 * Math.pow(reserve, 1.55));
    respiration = Math.max(0, respiration - nonnegative(drug.respiratoryDepression) * 10);
    var assisted = fieldCare.ventilation === true;
    var spontaneousRate = respiration;
    if (assisted) respiration = Math.max(12, respiration);
    var oxygenSupport = fieldCare.breathing || fieldCare.oxygen;
    var oxygenTarget = initialFailure ? (assisted ? 88 : fieldCare.breathing ? 76 : fieldCare.oxygen ? 72 : 69) :
      distressed ? (oxygenSupport || assisted ? 94 : 89) : 98;
    var oxygenPenalty = assisted ? 9 : initialFailure ? 14 : oxygenSupport ? 26 : 35;
    oxygenTarget -= (1 - reserve) * oxygenPenalty;
    if (apnea && !assisted) oxygenTarget = Math.min(oxygenTarget, 58);
    var baselinePressure = age < 3 ? 90 : age < 6 ? 97 : age < 12 ? 104 : age < 17 ? 110 : 116;
    var fluidSupport = Math.min(8, nonnegative(fieldCare.fluidMl) * .012) * clamp(loss / .2, 0, 1);
    var systolic = clamp(baselinePressure + Math.min(stressPulse, 20) * .45 - Math.max(0, loss - .10) * 178 + fluidSupport - nonnegative(drug.hypotension)*18, 20, 155);
    var airwayPenalty = nonnegative(fieldCare.airwayPenalty);
    return {
      pulse: pulse, respiration: respiration, stressPulse: stressPulse, bloodLossPulse: bloodLossPulse, painPulse: painLoad,
      breathingPulse: breathingPulse, perfusion: perfusion, flowScale: flowScale,
      systolic: Math.round(systolic), diastolic: Math.round(systolic * (.64 + .09 * Math.min(loss / .4, 1))),
      oxygenTarget: clamp(oxygenTarget - airwayPenalty - (assisted ? 0 : clamp(nonnegative(drug.respiratoryDepression) * 18, 0, 70)), 0, 100),
      baselineMl: baselineMl, lostMl: lostMl, loss: loss, failing: failing, distressed: distressed,
      spontaneousRate: spontaneousRate, assisted: assisted, reserve: reserve,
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
    var status = seat.dead ? 'dead' : arrest ? 'arrest' :
      heart.failing || heart.respiration < 6 || heart.severeShock || heart.unresponsive || oxygen < 88 || loss >= .3 ? 'critical' :
      heart.distressed || heart.earlyShock || oxygen < 94 || bleed > 0 || loss >= .12 ? 'watch' : 'stable';
    var absent = !heart.assisted && Math.round(heart.spontaneousRate) === 0;
    var stopping = seat.dead || arrest;
    var assisted = !stopping && heart.assisted;
    var breathingFailing = !stopping && (heart.failing || heart.spontaneousRate < 6);
    var breathingDistress = !stopping && (heart.distressed || breathingFailing || heart.spontaneousRate < 10);
    var breathing = breathingObservation({absent: stopping || absent, assisted: assisted,
      failing: breathingFailing, distressed: breathingDistress});
    var conditions = (seat.condition || []).filter(function (condition) { return condition.key !== 'breathing'; });
    if (!seat.dead) conditions.push(breathing);
    var summary = seat.dead ? 'Deceased' : arrest ? 'Cardiac arrest' :
      absent || assisted || breathingDistress ? breathing.levelText : seat.stateText || 'Monitoring';
    return addTrend({
      time: time, sedated: nonnegative(seat.fieldCare&&seat.fieldCare.pharmacology&&seat.fieldCare.pharmacology.sedation)>1.3, dead: !!seat.dead, status: status, arrest: arrest, collapseSince: collapseSince,
      resuscitations: resuscitations, recoveryUntil: recoveryUntil,
      breathing: breathing, breathingFailing: breathingFailing, breathingDistress: breathingDistress,
      assisted: assisted, summary: summary,
      breathingAmplitude: stopping || absent ? 0 : assisted ? .85 : Math.max(.18, heart.reserve),
      pulse: seat.dead || arrest ? 0 : Math.round(heart.pulse + 12 * recovering),
      respiration: seat.dead || arrest ? 0 : Math.round(heart.respiration),
      systolic: seat.dead || arrest ? null : Math.round(heart.systolic * (1 - .18 * recovering)),
      diastolic: seat.dead || arrest ? null : Math.round(heart.diastolic * (1 - .15 * recovering)),
      bloodLossPulse: heart.bloodLossPulse, painPulse: heart.painPulse, breathingPulse: heart.breathingPulse,
      stressPulse: heart.stressPulse, perfusion: heart.perfusion,
      oxygen: seat.dead || arrest ? null : oxygen, bleed: bleed, baselineMl: heart.baselineMl, lostMl: lostMl,
      remainingMl: heart.baselineMl === null ? null : heart.baselineMl - lostMl,
      bloodShare: heart.baselineMl === null ? null : 1 - loss,
      conditions: conditions.map(function (condition) {
        if (condition.key !== 'bloodLoss') return condition;
        return {
          key: condition.key, label: condition.label,
          levelText: loss >= .3 ? 'Severe' : loss >= .15 ? 'Moderate' : bleed > 0 ? 'Bleeding' : lostMl ? 'Mild' : 'None',
          tint: loss >= .3 ? 'critical' : loss >= .15 || bleed > 0 ? 'warn' : 'normal',
          plainDescription: bleed > 0 ? 'Blood volume is falling.' : 'No ongoing blood loss.'
        };
      })
    }, continuing ? previous : null);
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
        ['breath', '#f4c475', model.respiration, phase.breath, model.assisted ? 'Assisted breaths' : 'Respiration']];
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
        var scale = channel[0] === 'oxygen' ? model.oxygen / 100 * (model.perfusion || 1) :
          channel[0] === 'breath' && Number.isFinite(model.breathingAmplitude) ? model.breathingAmplitude : 1;
        var y = center - waveform(channel[0], t, channel[2]) * rowH * .37 * scale;
        if (!x) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    });
  }

  var api = { circulation: circulation, vitalSigns: vitalSigns, respiratorySeverity: respiratorySeverity,
    respiratoryReserve: respiratoryReserve, breathingObservation: breathingObservation, addTrend: addTrend,
    waveform: waveform, drawMonitor: drawMonitor };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BeamNGInjuryVitals = api;
})(typeof window !== 'undefined' ? window : globalThis);
