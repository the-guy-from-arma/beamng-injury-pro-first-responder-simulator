(function (root) {
  'use strict';

  function sample(data) {
    if (!data) return null;
    var speed = Number.isFinite(data.wheelspeed) ? data.wheelspeed : data.airspeed;
    if (!Number.isFinite(speed)) return null;

    var gear = typeof data.gear === 'string' ? data.gear : '';
    var index = Number.isFinite(data.gearIndex) ? data.gearIndex : data.gear;
    if (Number.isFinite(index)) {
      if (gear === 'D' && index > 0) gear += index;
      if (!gear) gear = index < 0 ? (index === -1 ? 'R' : 'R' + -index) : (index || 'N');
    }
    var rpm = Number.isFinite(data.rpm) ? data.rpm : data.rpmTacho;
    var hasThermals = (Number.isFinite(data.watertemp) && data.watertemp !== 0) ||
      (Number.isFinite(data.oiltemp) && data.oiltemp !== 0);
    return {
      speed: Math.round(Math.abs(speed) * 2.236936),
      gear: gear || '—',
      rpm: Number.isFinite(rpm) ? Math.max(0, Math.round(rpm)) : null,
      revs: Number.isFinite(rpm) && data.maxrpm > 0 ? Math.max(0, Math.min(1, rpm / data.maxrpm)) : 0,
      coolant: hasThermals && Number.isFinite(data.watertemp) ? Math.round(data.watertemp) : null,
      oil: hasThermals && Number.isFinite(data.oiltemp) ? Math.round(data.oiltemp) : null,
      fuel: Number.isFinite(data.fuel) ? Math.round(Math.max(0, Math.min(1, data.fuel)) * 100) : null
    };
  }

  function add(portal) {
    var doc = portal.ownerDocument;
    var hud = doc.createElement('section');
    hud.className = 'injury-effects-driver cip-stats-app';
    hud.hidden = true;
    hud.setAttribute('aria-label', 'Vehicle gauges');
    hud.innerHTML =
      '<div class="injury-effects-gauges">' +
        '<div class="injury-effects-speed"><b data-value="speed">—</b><span>MPH</span></div>' +
        '<div class="injury-effects-gear"><span>GEAR</span><b data-value="gear">—</b></div>' +
      '</div>' +
      '<div class="injury-effects-tacho"><span>RPM</span><b data-value="rpm">—</b></div>' +
      '<div class="injury-effects-revbar" aria-hidden="true"><i></i></div>' +
      '<div class="injury-effects-temperatures">' +
        '<div><span>COOLANT</span><b data-value="coolant">—</b></div>' +
        '<div><span>OIL</span><b data-value="oil">—</b></div>' +
        '<div><span>FUEL</span><b data-value="fuel">—</b></div>' +
      '</div>';
    portal.appendChild(hud);

    var nodes = {};
    hud.querySelectorAll('[data-value]').forEach(function (node) { nodes[node.dataset.value] = node; });
    var bar = hud.querySelector('.injury-effects-revbar i');
    var lastPosition = '';

    function value(field, text, hot) {
      var node = nodes[field];
      var next = String(text == null ? '—' : text);
      if (node.textContent !== next) node.textContent = next;
      node.classList.toggle('is-hot', !!hot);
    }

    return {
      layout: function (visible) {
        var map = doc.querySelector('[data-app-name="navigation"] .minimap-container');
        var bounds = map && map.getBoundingClientRect();
        if (!visible || (map && !bounds.width)) {
          hud.hidden = true;
          return;
        }
        var view = doc.defaultView;
        var left = 16;
        var width = 278;
        var top = null;
        if (bounds && bounds.width > 10 && bounds.height > 10) {
          var bottomInfo = map.parentElement.querySelector('.minimap-container-additional-info.bottom');
          var bottom = bottomInfo ? Math.max(bounds.bottom, bottomInfo.getBoundingClientRect().bottom) : bounds.bottom;
          width = Math.max(205, Math.min(300, Math.round(bounds.width)));
          left = Math.max(8, Math.min(view.innerWidth - width - 8, Math.round(bounds.left + (bounds.width - width) / 2)));
          top = Math.round(bottom) + 10;
          if (top + 122 > view.innerHeight) {
            var rightOfMap = Math.ceil(bounds.right) + 10;
            if (rightOfMap + width > view.innerWidth - 8) {
              hud.hidden = true;
              return;
            }
            left = rightOfMap;
            top = null;
          }
        }

        var position = [left, width, top].join(',');
        if (position !== lastPosition) {
          lastPosition = position;
          hud.style.left = left + 'px';
          hud.style.width = width + 'px';
          hud.style.top = top === null ? 'auto' : top + 'px';
          hud.style.bottom = top === null ? '16px' : 'auto';
        }
        hud.hidden = false;
      },
      update: function (data) {
        var state = sample(data);
        value('speed', state && state.speed);
        value('gear', state && state.gear);
        value('rpm', state && state.rpm !== null ? state.rpm.toLocaleString('en-US') : null);
        value('coolant', state && state.coolant !== null ? state.coolant + ' °C' : null, state && state.coolant >= 112);
        value('oil', state && state.oil !== null ? state.oil + ' °C' : null, state && state.oil >= 140);
        value('fuel', state && state.fuel !== null ? state.fuel + '%' : null);
        var amount = state ? state.revs : 0;
        bar.style.transform = 'scaleX(' + amount.toFixed(3) + ')';
        bar.classList.toggle('is-hot', amount > .9);
      },
      destroy: function () { hud.remove(); }
    };
  }

  var api = { sample: sample, add: add };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BeamNGInjuryDriverHud = api;
})(typeof window !== 'undefined' ? window : globalThis);
