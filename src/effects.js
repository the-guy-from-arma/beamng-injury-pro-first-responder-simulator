(function (root) {
  'use strict';

  var WIDTH = 1280;
  var HEIGHT = 720;
  var MAX_IMPACTS = 6;
  var ADULT_AGE = 18;
  var GLASS = [[202, 139], [1078, 139], [1196, 556], [84, 556]];

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function readAge(value, fallback) {
    return Number.isInteger(value) && value >= 1 && value <= 100 ? value : fallback;
  }

  function readWeight(value, fallback) {
    if (!Number.isFinite(value) || value < 2 || value > 300) return fallback;
    return Math.round(value * 10) / 10;
  }

  function readPreference(storage, key, fallback) {
    try {
      var raw = storage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (error) {
      return fallback;
    }
  }

  function savePreference(storage, key, value) {
    try {
      storage.setItem(key, JSON.stringify(value));
    } catch (error) {
      // A disabled storage backend still allows changes for the current session.
    }
  }

  function impactMark(event, meta, age, driverOnRight) {
    var injuries = event && Array.isArray(event.injuries) ? event.injuries : [];
    var speed = Number(meta && meta.deltaVMs) || 0;
    var peak = Number(meta && meta.peakG) || 0;
    var angle = Number(meta && meta.pdofDeg);
    var frontAngle = Number.isFinite(angle) ? Math.abs(((angle % 360 + 540) % 360) - 180) : null;
    var front = frontAngle === null ? meta && meta.impactSide === 'front' : frontAngle <= 82;
    var head = 0;
    var surface = 0;
    injuries.forEach(function (finding) {
      if (!finding) return;
      var data = finding.technical || finding;
      var severity = Number(data.aisSeverity) || 0;
      var region = String(finding.region || '');
      if (region === 'head') head = Math.max(head, severity);
      if (region === 'head' || region === 'face') surface = Math.max(surface, severity);
    });
    if (!front || surface < 2 || (speed < 7 && peak < 24)) return null;

    // This is a visual estimate based on the report and impact direction.
    var strength = clamp(surface * .11 + speed * .012 + peak * .002, .29, 1);
    var side = Number.isFinite(angle) ? Math.sin(angle * Math.PI / 180) : 0;
    var severeHead = head >= 5 && speed >= 16 && age >= ADULT_AGE;
    return {
      x: (driverOnRight ? 782 : 498) + side * 150,
      y: 375 - strength * 80,
      angle: side * .55,
      size: 33 + strength * 106,
      strength: strength,
      fragments: severeHead,
      seed: (Math.round(speed * 137 + peak * 709 + (Number.isFinite(angle) ? angle * 31 : 0)) || 1) >>> 0
    };
  }

  function randomFor(seed) {
    var state = seed >>> 0;
    return function () {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  function windshieldPath(ctx) {
    ctx.beginPath();
    GLASS.forEach(function (point, index) {
      if (index) ctx.lineTo(point[0], point[1]);
      else ctx.moveTo(point[0], point[1]);
    });
    ctx.closePath();
  }

  function irregularShape(ctx, x, y, radius, stretch, random, points) {
    var vertices = [];
    for (var index = 0; index < points; index++) {
      var theta = index * Math.PI * 2 / points;
      var waviness = 1 + Math.sin(theta * 5) * .13 + Math.cos(theta * 9) * .075;
      var r = radius * waviness * (.76 + random() * .34);
      vertices.push([x + Math.cos(theta) * r, y + Math.sin(theta) * r * stretch]);
    }
    ctx.beginPath();
    ctx.moveTo((vertices[points - 1][0] + vertices[0][0]) / 2, (vertices[points - 1][1] + vertices[0][1]) / 2);
    vertices.forEach(function (vertex, i) {
      var next = vertices[(i + 1) % points];
      ctx.quadraticCurveTo(vertex[0], vertex[1], (vertex[0] + next[0]) / 2, (vertex[1] + next[1]) / 2);
    });
    ctx.closePath();
  }

  function drawMark(ctx, mark, index) {
    var random = randomFor(mark.seed + index * 8017);
    var size = mark.size;
    ctx.save();
    ctx.translate(mark.x + (random() - .5) * 70, mark.y + (random() - .5) * 80);
    ctx.rotate(mark.angle + (random() - .5) * .4);

    var film = ctx.createRadialGradient(-size * .15, -size * .18, 0, 0, 0, size * 1.22);
    film.addColorStop(0, 'rgba(20, 2, 4, .94)');
    film.addColorStop(.42, 'rgba(54, 4, 11, .88)');
    film.addColorStop(.73, 'rgba(105, 12, 20, .62)');
    film.addColorStop(1, 'rgba(91, 11, 20, .12)');
    ctx.fillStyle = film;
    irregularShape(ctx, 0, 0, size, .61, random, 36);
    ctx.fill();

    for (var ray = 0; ray < 18; ray++) {
      var direction = random() * Math.PI * 2;
      var reach = size * (.80 + Math.pow(random(), 2) * 1.3);
      var spread = (.028 + random() * .068) * size;
      var tx = Math.cos(direction) * reach;
      var ty = Math.sin(direction) * reach * .61;
      var trail = ctx.createLinearGradient(0, 0, tx, ty);
      trail.addColorStop(0, 'rgba(42, 2, 7, .74)');
      trail.addColorStop(.69, 'rgba(75, 7, 15, .52)');
      trail.addColorStop(1, 'rgba(102, 12, 22, .23)');
      ctx.fillStyle = trail;
      ctx.beginPath();
      ctx.moveTo(tx * .37 - Math.sin(direction) * spread, ty * .37 + Math.cos(direction) * spread * .60);
      ctx.quadraticCurveTo(tx * .81, ty * .72, tx, ty);
      ctx.quadraticCurveTo(tx * .71, ty * .83, tx * .42 + Math.sin(direction) * spread, ty * .42 - Math.cos(direction) * spread * .57);
      ctx.closePath();
      ctx.fill();
    }

    var droplets = Math.round(31 + mark.strength * 89);
    for (var i = 0; i < droplets; i++) {
      var theta = random() * Math.PI * 2;
      var distance = size * (.52 + Math.pow(random(), 2.1) * 2.25);
      var px = Math.cos(theta) * distance;
      var py = Math.sin(theta) * distance * .64;
      var radius = .54 + Math.pow(random(), 3) * size * .079;
      var opacity = .25 + random() * .57;
      ctx.beginPath();
      ctx.ellipse(px, py, radius * (1 + distance / size * .65), radius,
        Math.atan2(py, px), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(' + (33 + Math.floor(random() * 65)) + ', 5, 12, ' + opacity + ')';
      ctx.fill();
      if (radius > 3) {
        ctx.fillStyle = 'rgba(232, 134, 130, .24)';
        ctx.beginPath();
        ctx.ellipse(px - radius * .19, py - radius * .31, radius * .49, Math.max(.36, radius * .12),
          Math.atan2(py, px), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    for (var drip = 0; drip < Math.ceil(mark.strength * 9); drip++) {
      var sx = (random() - .5) * size * 1.78;
      var sy = size * (.11 + random() * .41);
      var length = 24 + random() * size * .88;
      var width = 1 + random() * 3.4;
      var streak = ctx.createLinearGradient(sx, sy, sx, sy + length);
      streak.addColorStop(0, 'rgba(51, 2, 7, .82)');
      streak.addColorStop(1, 'rgba(94, 12, 20, .28)');
      ctx.strokeStyle = streak;
      ctx.lineCap = 'round';
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.bezierCurveTo(sx - 1, sy + length * .3, sx + 4, sy + length * .68, sx + 3, sy + length);
      ctx.stroke();
    }

    if (mark.fragments) {
      for (var fragment = 0; fragment < 13; fragment++) {
        var fx = (random() - .5) * size * 2.35;
        var fy = (random() - .65) * size * 1.52;
        var fr = 3 + random() * size * .097;
        var fill = ctx.createLinearGradient(fx - fr, fy - fr, fx + fr, fy + fr);
        fill.addColorStop(0, 'rgba(216, 151, 141, .88)');
        fill.addColorStop(.4, 'rgba(150, 80, 82, .94)');
        fill.addColorStop(1, 'rgba(63, 12, 22, .96)');
        ctx.shadowColor = 'rgba(34, 1, 6, .72)';
        ctx.shadowBlur = 3.5;
        ctx.fillStyle = fill;
        irregularShape(ctx, fx, fy, fr, .57, random, 13);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(73, 19, 26, .65)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(fx - fr * .45, fy);
        ctx.quadraticCurveTo(fx, fy - fr * .35, fx + fr * .49, fy - fr * .08);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function addEffects(portal) {
    var doc = portal.ownerDocument;
    var layer = doc.createElement('div');
    layer.className = 'injury-effects-overlay';
    layer.setAttribute('aria-hidden', 'true');
    layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;display:none;z-index:90000;';
    var canvas = doc.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    canvas.style.cssText = 'display:block;width:100%;height:100%;';
    var pulse = doc.createElement('div');
    pulse.style.cssText = 'position:absolute;inset:0;opacity:0;pointer-events:none;';
    layer.appendChild(canvas);
    layer.appendChild(pulse);
    portal.appendChild(layer);

    var context = canvas.getContext('2d');
    var marks = [];
    var playing = null;
    var lastPulse = '';
    var shouldAnimate = false;

    function paint() {
      if (!context) return;
      context.clearRect(0, 0, WIDTH, HEIGHT);
      context.save();
      windshieldPath(context);
      context.clip();
      marks.forEach(function (mark, index) { drawMark(context, mark, index); });
      context.restore();
    }

    return {
      add: function (mark) {
        if (!mark) return;
        marks.push(mark);
        if (marks.length > MAX_IMPACTS) marks.shift();
        paint();
      },
      view: function (visible, paused) {
        layer.style.display = visible ? 'block' : 'none';
        shouldAnimate = !!visible && !paused;
        if (playing) {
          if (!shouldAnimate) playing.pause();
          else playing.play();
        }
      },
      pulse: function (painLevel, bleedingLevel, bleedingRate) {
        var rate = Number(bleedingRate);
        var bleed = Number.isFinite(rate) ? clamp(rate / 650, 0, 1) : 0;
        var pain = { mild: .15, moderate: .34, severe: .62, excruciating: .88 }[painLevel] || 0;
        var loss = { mild: .12, moderate: .30, severe: .58, critical: .80 }[bleedingLevel] || 0;
        var stress = Math.max(pain, loss, bleed * .82);
        var band = Math.round(stress * 6);
        if (String(band) === lastPulse) return;
        lastPulse = String(band);
        if (playing) playing.cancel();
        playing = null;
        if (!band || typeof pulse.animate !== 'function') return;
        var alpha = .13 + band * .055;
        pulse.style.background = 'radial-gradient(ellipse at 50% 49%, transparent 44%, rgba(52, 1, 8, .41) 79%, #37020a 100%)';
        playing = pulse.animate([
          { offset: 0, opacity: alpha * .20 },
          { offset: .14, opacity: alpha },
          { offset: .29, opacity: alpha * .29 },
          { offset: .42, opacity: alpha * .63 },
          { offset: .65, opacity: alpha * .20 },
          { offset: 1, opacity: alpha * .20 }
        ], { duration: 1160 - band * 74, iterations: Infinity, easing: 'ease-in-out' });
        if (!shouldAnimate) playing.pause();
      },
      clear: function () {
        marks = [];
        paint();
        this.pulse('', '', 0);
      },
      destroy: function () {
        if (playing) playing.cancel();
        layer.remove();
      }
    };
  }

  var api = { readAge: readAge, readWeight: readWeight, impactMark: impactMark, addEffects: addEffects,
    readPreference: readPreference, savePreference: savePreference };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BeamNGInjuryEffects = api;
})(typeof window !== 'undefined' ? window : globalThis);
