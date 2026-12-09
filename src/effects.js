(function (root) {
  'use strict';

  var WIDTH = 176;
  var HEIGHT = 136;
  var MAX_IMPACTS = 3;
  var ADULT_AGE = 18;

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
    var angle = meta && Number.isFinite(meta.pdofDeg) ? meta.pdofDeg : 0;
    var head = 0;
    var surface = 0;
    injuries.forEach(function (finding) {
      if (!finding) return;
      var severity = Number((finding.technical || finding).aisSeverity) || 0;
      if (finding.region === 'head') head = Math.max(head, severity);
      if (finding.region === 'head' || finding.region === 'face') surface = Math.max(surface, severity);
    });
    if (surface < 2 || (speed < 7 && peak < 24)) return null;

    var side = Math.sin(angle * Math.PI / 180);
    return {
      corner: Math.abs(side) > .32 ? (side > 0 ? 'right' : 'left') : (driverOnRight ? 'right' : 'left'),
      strength: clamp(surface * .09 + speed * .01 + peak * .002, .28, 1),
      fragments: head >= 5 && speed >= 16 && age >= ADULT_AGE,
      seed: (Math.round(speed * 137 + peak * 709 + angle * 31) || 1) >>> 0
    };
  }

  function randomFor(seed) {
    var state = seed >>> 0;
    return function () {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  function drop(ctx, x, y, radius, length, angle, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(length, 0);
    ctx.bezierCurveTo(length * .36, radius * .15, radius * .25, radius, 0, radius);
    ctx.bezierCurveTo(-radius * 1.25, radius, -radius * 1.25, -radius, 0, -radius);
    ctx.bezierCurveTo(radius * .34, -radius, length * .45, -radius * .14, length, 0);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }

  function drawMark(ctx, mark, index) {
    var random = randomFor(mark.seed + index * 8017);
    var strength = mark.strength;
    var originX = 10 + random() * 23;
    var originY = 13 + random() * 34;
    var direction = .4 + random() * .9;
    var drops = Math.round(12 + strength * 34);

    ctx.save();
    if (mark.corner === 'right') {
      ctx.translate(WIDTH, 0);
      ctx.scale(-1, 1);
    }

    for (var i = 0; i < drops; i++) {
      var theta = direction + (random() - .5) * (i < 8 ? 4.5 : 1.7);
      var distance = 6 + Math.pow(random(), 1.7) * (36 + strength * 89);
      var x = originX + Math.cos(theta) * distance;
      var y = originY + Math.sin(theta) * distance * .82;
      var radius = .44 + Math.pow(random(), 2.5) * (i < 8 ? 5.4 : 2.6) * strength;
      var alpha = .42 + random() * .53;
      var red = 44 + Math.round(random() * 41);
      drop(ctx, x, y, radius, radius * (1.2 + random() * (distance > 40 ? 3.7 : 2.1)),
        theta, 'rgba(' + red + ', 6, 12, ' + alpha + ')');
      if (radius > 2.5) {
        drop(ctx, x - .45, y - radius * .42, radius * .15, radius * .66, theta,
          'rgba(210, 127, 117, .48)');
      }
    }

    for (var i = 0; i < (mark.fragments ? 5 : 2); i++) {
      var x = originX + random() * 32;
      var y = originY + random() * 30;
      var radius = (.85 + random() * 2.6) * strength;
      var wet = ctx.createLinearGradient(x, y - radius, x + radius, y + radius);
      wet.addColorStop(0, mark.fragments ? '#a96965' : '#86343b');
      wet.addColorStop(.35, '#551821');
      wet.addColorStop(1, '#26050b');
      ctx.beginPath();
      ctx.moveTo(x - radius, y + radius * .3);
      ctx.quadraticCurveTo(x - radius * .35, y - radius * 1.4, x + radius * .32, y - radius);
      ctx.lineTo(x + radius * 1.65, y - radius * .2);
      ctx.quadraticCurveTo(x + radius * .5, y + radius * 1.2, x - radius, y + radius * .3);
      ctx.fillStyle = wet;
      ctx.fill();
    }
    ctx.restore();
  }

  function blackoutActive(state) {
    return state.injuryDriverView === true && !!state.realisticMode && !state.deathFadeActive && !state.fullscreen &&
      !(state.settings && (state.settings.blackoutEnabled === false || state.settings.blackoutOpacity === 0)) &&
      !!(state.unconsciousFadeActive || state.shockBlackoutVisible);
  }

  function addEffects(portal) {
    var doc = portal.ownerDocument;
    var layer = doc.createElement('div');
    layer.className = 'injury-effects-splatter';
    layer.setAttribute('aria-hidden', 'true');
    layer.hidden = true;
    var blackout = doc.createElement('div');
    blackout.className = 'injury-effects-blackout';
    blackout.setAttribute('aria-hidden', 'true');
    portal.appendChild(layer);
    portal.appendChild(blackout);

    var areas = {};
    ['left', 'right'].forEach(function (side) {
      var canvas = doc.createElement('canvas');
      canvas.className = 'injury-effects-splatter-' + side;
      canvas.width = WIDTH;
      canvas.height = HEIGHT;
      layer.appendChild(canvas);
      areas[side] = { context: canvas.getContext('2d'), marks: [] };
    });
    var playing = null;
    var lastPulse = 0;
    var shouldAnimate = false;

    function paint(area) {
      if (!area.context) return;
      area.context.clearRect(0, 0, WIDTH, HEIGHT);
      area.marks.forEach(function (mark, index) { drawMark(area.context, mark, index); });
    }

    return {
      add: function (mark) {
        if (!mark) return;
        var area = areas[mark.corner];
        area.marks.push(mark);
        if (area.marks.length > MAX_IMPACTS) area.marks.shift();
        paint(area);
      },
      view: function (visible, paused, dark) {
        if (dark) blackout.style.setProperty('--injury-blackout-opacity', typeof dark === 'number' ? dark : 1);
        blackout.classList.toggle('is-active', !!dark);
        layer.hidden = !visible || !!dark;
        shouldAnimate = !!visible && !paused && !dark;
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
        var band = Math.round(Math.max(pain, loss, bleed * .82) * 6);
        if (band === lastPulse) return;
        lastPulse = band;
        if (playing) playing.cancel();
        playing = null;
        if (!band || typeof layer.animate !== 'function') return;
        playing = layer.animate([
          { offset: 0, opacity: 1 - band * .045 },
          { offset: .18, opacity: 1 },
          { offset: .37, opacity: 1 - band * .038 },
          { offset: .52, opacity: .97 },
          { offset: 1, opacity: 1 - band * .045 }
        ], { duration: 1160 - band * 74, iterations: Infinity, easing: 'ease-in-out' });
        if (!shouldAnimate) playing.pause();
      },
      clear: function () {
        Object.keys(areas).forEach(function (side) {
          areas[side].marks = [];
          paint(areas[side]);
        });
        this.pulse('', '', 0);
      },
      destroy: function () {
        if (playing) playing.cancel();
        layer.remove();
        blackout.remove();
      }
    };
  }

  function tinnitusInjury(headAis, hearing) {
    return headAis >= 3 || (headAis >= 2 && hearing === 'lost');
  }

  function injuryAudio(state, context, fraction) {
    var inCabin = context.injuryDriverView && context.realisticMode && !context.injuryReplayPlayback;
    var dead = !!(inCabin && state.dead);
    var unconscious = !!(inCabin && state.unconscious && context.unconsciousFadeActive && !context.blackoutProvisional);
    var setting = context.injuryTinnitus;
    var severity = inCabin && !dead && setting && setting.enabled && setting.volume
      ? Math.max(0, Math.min(1, fraction)) * setting.volume / 100 : 0;
    return { dead: dead, unconscious: unconscious, blur: severity * .58, volumeMult: dead ? 0 : 1 - severity * .38 };
  }

  var api = { readAge: readAge, readWeight: readWeight, impactMark: impactMark, addEffects: addEffects,
    readPreference: readPreference, savePreference: savePreference, blackoutActive: blackoutActive,
    tinnitusInjury: tinnitusInjury, injuryAudio: injuryAudio };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BeamNGInjuryEffects = api;
})(typeof window !== 'undefined' ? window : globalThis);
