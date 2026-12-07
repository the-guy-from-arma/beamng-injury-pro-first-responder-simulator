(function (root) {
  'use strict';

  function clamp(value, lower, upper) { return Math.max(lower, Math.min(upper, value)); }

  function vitalSigns(seat, profile, previous, time) {
    var conditions = {};
    (seat.condition || []).forEach(function (condition) { conditions[condition.key] = condition; });
    var age = profile && Number(profile.age);
    var kg = profile && Number(profile.massKg);
    var hasProfile = kg > 0;
    var baselineMl = hasProfile ? kg * 70 : null;
    var lostMl = Math.max(0, Number(seat.bloodLostMl) || 0);
    var loss = hasProfile ? clamp(lostMl / baselineMl, 0, 1) : 0;
    var bleed = seat.dead ? 0 : Math.max(0, Number(seat.bleedMlMin) || 0);
    var severeShock = conditions.shock && conditions.shock.level === 'decompensated';
    var earlyShock = conditions.shock && conditions.shock.level === 'early';
    var unresponsive = conditions.consciousness && conditions.consciousness.level === 'unresponsive';
    var breathing = conditions.breathing || {};
    var distressed = breathing.level === 'laboured' || breathing.levelText === 'struggling' || breathing.levelText === 'failing';
    var failing = breathing.levelText === 'failing';
    var pain = conditions.pain && conditions.pain.level;
    var painLoad = { moderate: 6, severe: 13, excruciating: 22 }[pain] || 0;
    var basePulse = age < 3 ? 115 : age < 6 ? 98 : age < 12 ? 88 : age < 17 ? 78 : 72;
    var baseResp = age < 3 ? 27 : age < 6 ? 23 : age < 12 ? 20 : age < 17 ? 17 : 15;
    var pulse = clamp(basePulse + painLoad + loss * 150 + (earlyShock ? 8 : 0) + (severeShock ? 17 : 0) +
      (distressed ? 12 : 0), 32, 195);
    var respiration = failing ? 7 : distressed ? Math.min(36, baseResp + 12) : Math.min(33, baseResp + painLoad / 6 + loss * 15);
    var oxygenTarget = failing ? 69 : distressed ? 89 : 98;
    var elapsed = previous && Number.isFinite(time) ? Math.max(0, time - previous.time) : 0;
    var oxygen = previous && previous.oxygen !== null && !previous.dead
      ? previous.oxygen + (oxygenTarget - previous.oxygen) * (1 - Math.exp(-elapsed / (distressed ? 8 : 16)))
      : oxygenTarget;
    var status = seat.dead ? 'dead' : failing || severeShock || unresponsive || oxygen < 88 || loss >= .3 ? 'critical' :
      distressed || earlyShock || oxygen < 94 || bleed > 0 || loss >= .12 ? 'watch' : 'stable';
    return {
      time: time, dead: !!seat.dead, status: status, active: !!(seat.dead || lostMl || bleed || (seat.injuries || []).length),
      pulse: seat.dead ? 0 : Math.round(pulse), respiration: seat.dead ? 0 : Math.round(respiration),
      oxygen: seat.dead ? null : oxygen, bleed: bleed, baselineMl: baselineMl, lostMl: lostMl,
      remainingMl: hasProfile ? Math.max(0, baselineMl - lostMl) : null, bloodShare: hasProfile ? 1 - loss : null,
      attention: (seat.condition || []).filter(function (condition) { return condition.tint !== 'normal'; })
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
    return .18 * gaussian(phase, .18, .045) - .16 * gaussian(phase, .33, .021) +
      1.05 * gaussian(phase, .37, .018) - .31 * gaussian(phase, .42, .027) + .24 * gaussian(phase, .64, .075);
  }

  function drawMonitor(canvas, model, phase) {
    var ctx = canvas.getContext('2d');
    if (!ctx || !model) return;
    var compact = canvas.height < 100;
    var width = canvas.width;
    var channels = compact ? [['pulse', '#71e8af', model.pulse, phase.pulse, 'Pulse']] :
      [['pulse', '#71e8af', model.pulse, phase.pulse, 'Pulse'],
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
      if (!compact) {
        ctx.font = '600 16px system-ui, sans-serif';
        ctx.fillText(channel[4], 14, rowH * index + 21);
      }
      ctx.beginPath();
      for (var x = 0; x <= width; x += 2) {
        var t = channel[3] - (width - x) / width * (compact ? 3 : 6) * channel[2] / 60;
        var scale = channel[0] === 'oxygen' ? model.oxygen / 100 : 1;
        var y = center - waveform(channel[0], t, channel[2]) * rowH * .37 * scale;
        if (!x) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    });
  }

  var api = { vitalSigns: vitalSigns, waveform: waveform, drawMonitor: drawMonitor };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BeamNGInjuryVitals = api;
})(typeof window !== 'undefined' ? window : globalThis);
