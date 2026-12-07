(function (root) {
  'use strict';

  var DIRECTIONS = ['Front', 'Front right', 'Right', 'Rear right', 'Rear', 'Rear left', 'Left', 'Front left'];
  var ZONES = [
    ['FL', 'Front left', 269, 97], ['FR', 'Front right', 322, 97],
    ['SFL', 'Left front door', 255, 160], ['SFR', 'Right front door', 336, 160],
    ['SRL', 'Left rear side', 255, 194], ['SRR', 'Right rear side', 336, 194],
    ['RL', 'Rear left', 269, 250], ['RR', 'Rear right', 322, 250],
    ['ROOFL', 'Roof, front left', 279, 159], ['ROOFR', 'Roof, front right', 310, 159],
    ['ROOFRL', 'Roof, rear left', 279, 190], ['ROOFRR', 'Roof, rear right', 310, 190],
    ['GHL', 'Left pillars', 266, 177], ['GHR', 'Right pillars', 325, 177],
    ['TPL', 'Left footwell', 280, 129], ['TPR', 'Right footwell', 310, 129]
  ];

  function collect(buffers, pipeline, buildTrace) {
    var events = [];
    var capture = 0;
    var offsetS = 0;
    if (!pipeline || !pipeline.segmentEvents || !pipeline.deltaVForEvent) return events;
    buffers.forEach(function (payload) {
      if (!payload || !payload.t || !payload.gx || payload.t.length < 2 || !(payload.sampleRateHz > 0)) return;
      if (!capture || payload.firstChunkOfCapture !== false) { capture++; offsetS = 0; }
      var chunkOffset = offsetS;
      offsetS += (payload.t[payload.t.length - 1] - payload.t[0]) + 1 / payload.sampleRateHz;
      if (Number.isFinite(payload.peakResultantG) && payload.peakResultantG < 8) return;
      try {
        var trace = buildTrace(payload);
        var filtered = pipeline.cfcLowpass(pipeline.resultant(trace.ax, trace.ay, trace.az),
          trace.sampleRateHz, pipeline.CFC.CFC_180).signal;
        pipeline.segmentEvents(trace.t, trace.sampleRateHz, filtered).forEach(function (event) {
          var dv = pipeline.deltaVForEvent(trace, event);
          var horizontal = Math.hypot(dv.dvxMs, dv.dvyMs);
          var magnitude = Math.hypot(horizontal, dv.dvzMs);
          if (!(magnitude >= 2.5)) return;
          var peak = 0;
          for (var i = event.startIndex; i <= event.endIndex; i++) peak = Math.max(peak, filtered[i]);
          if (peak < 8) return;
          var bearing = horizontal >= 1 ? (Math.atan2(-dv.dvyMs, dv.dvxMs) * 180 / Math.PI + 540) % 360 : null;
          events.push({
            id: events.length + 1, capture: capture, offsetMs: Math.round((chunkOffset + event.startTimeS - trace.t[0]) * 1000),
            durationMs: Math.max(1, Math.round((event.endTimeS - event.startTimeS) * 1000)),
            bearing: bearing, direction: bearing === null ? 'Vertical' : DIRECTIONS[Math.round(bearing / 45) % 8],
            dv: dv, mph: magnitude / .44704, peakG: peak
          });
        });
      } catch (error) {
        console.warn('[Injury report] Skipped an unreadable impact capture:', error.message);
      }
    });
    return events;
  }

  function damageZones(crush) {
    return ZONES.map(function (zone) {
      return { key: zone[0], label: zone[1], x: zone[2], y: zone[3],
        cm: Math.round((crush && Number(crush[zone[0]]) || 0) * 100) };
    }).filter(function (zone) { return zone.cm >= 2; }).sort(function (a, b) { return b.cm - a.cm; });
  }

  function forceArrow(event, view) {
    if (!event) return null;
    var x = view === 'side' ? event.dv.dvxMs : -event.dv.dvyMs;
    var y = view === 'side' ? -event.dv.dvzMs : -event.dv.dvxMs;
    var magnitude = Math.hypot(x, y);
    if (!(magnitude >= 1)) return null;
    x /= magnitude;
    y /= magnitude;
    var cx = 295, cy = view === 'side' ? 179 : 173;
    var radius = view === 'side' ? Math.min(105 / Math.abs(x), 46 / Math.abs(y)) :
      Math.min(46 / Math.abs(x), 87 / Math.abs(y));
    return { x: x, y: y, fromX: cx - x * (radius + 47), fromY: cy - y * (radius + 47),
      toX: cx - x * (radius - 12), toY: cy - y * (radius - 12) };
  }

  function drawStructure(ctx, view, structure) {
    var side = view === 'side';
    var groups = [[structure.reference, '#8ca0ad45', .7], [structure.bent, '#ffbb68', 1.3], [structure.failed, '#ff6d61', 1.7]];
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    function point(beam, i) { return side ? [-beam[i + 1], -beam[i + 2]] : [beam[i], beam[i + 1]]; }
    groups.forEach(function (group) {
      group[0].forEach(function (beam) {
        [0, 3].forEach(function (offset) {
          var p = point(beam, offset);
          minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
          minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
        });
      });
    });
    if (!Number.isFinite(minX)) return;
    var scale = Math.min((side ? 229 : 150) / Math.max(.01, maxX - minX), (side ? 106 : 195) / Math.max(.01, maxY - minY));
    var dx = 295 - (minX + maxX) * .5 * scale;
    var dy = (side ? 179 : 173) - (minY + maxY) * .5 * scale;
    groups.forEach(function (group) {
      ctx.strokeStyle = group[1];
      ctx.lineWidth = group[2];
      ctx.beginPath();
      group[0].forEach(function (beam) {
        var a = point(beam, 0), b = point(beam, 3);
        ctx.moveTo(a[0] * scale + dx, a[1] * scale + dy);
        ctx.lineTo(b[0] * scale + dx, b[1] * scale + dy);
      });
      ctx.stroke();
    });
  }

  function draw(canvas, view, event, zones, structure) {
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 590, 345);
    ctx.strokeStyle = '#2b3741';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var x = 15; x < 590; x += 20) { ctx.moveTo(x, 0); ctx.lineTo(x, 345); }
    for (var y = 13; y < 345; y += 20) { ctx.moveTo(0, y); ctx.lineTo(590, y); }
    ctx.stroke();

    function polygon(points, fill, stroke) {
      ctx.beginPath();
      ctx.moveTo(points[0][0], points[0][1]);
      points.slice(1).forEach(function (point) { ctx.lineTo(point[0], point[1]); });
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
    }
    function wheel(x, y) {
      ctx.beginPath();
      ctx.arc(x, y, 17, 0, 2 * Math.PI);
      ctx.fillStyle = '#121920';
      ctx.fill();
      ctx.strokeStyle = '#8096a7';
      ctx.stroke();
    }

    ctx.lineWidth = 2;
    if (structure) {
      drawStructure(ctx, view, structure);
    } else if (view === 'side') {
      polygon([[183, 190], [193, 169], [227, 162], [263, 137], [320, 137], [358, 161], [385, 168],
        [407, 186], [403, 205], [186, 205]], '#384b5a', '#a8b8c5');
      polygon([[246, 161], [270, 143], [315, 143], [345, 161]], '#182731', '#718691');
      wheel(229, 204);
      wheel(365, 204);
    } else {
      polygon([[265, 92], [325, 92], [340, 105], [345, 137], [341, 237], [329, 258], [262, 258],
        [249, 238], [246, 137], [251, 105]], '#384b5a', '#a8b8c5');
      polygon([[271, 132], [319, 132], [327, 152], [323, 199], [312, 217], [278, 217],
        [267, 200], [264, 152]], '#182731', '#718691');
      ctx.strokeRect(271, 153, 48, 44);
      zones.forEach(function (zone) {
        ctx.beginPath();
        ctx.arc(zone.x, zone.y, 4 + Math.min(5, zone.cm / 8), 0, 2 * Math.PI);
        ctx.fillStyle = '#ff876b';
        ctx.fill();
        ctx.strokeStyle = '#17232c';
        ctx.stroke();
      });
    }

    var arrow = forceArrow(event, view);
    if (arrow) {
      ctx.beginPath();
      ctx.moveTo(arrow.fromX, arrow.fromY);
      ctx.lineTo(arrow.toX, arrow.toY);
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#ffd069';
      ctx.stroke();
      polygon([[arrow.toX, arrow.toY],
        [arrow.toX - arrow.x * 17 + arrow.y * 9, arrow.toY - arrow.y * 17 - arrow.x * 9],
        [arrow.toX - arrow.x * 17 - arrow.y * 9, arrow.toY - arrow.y * 17 + arrow.x * 9]], '#ffd069');
    }

    ctx.fillStyle = '#c8d3dd';
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    if (view === 'side') {
      ctx.fillText('Rear', 135, 184);
      ctx.fillText('Front', 456, 184);
    } else {
      ctx.fillText('Front', 295, 26);
      ctx.fillText('Rear', 295, 330);
      ctx.fillText('Left', 144, 178);
      ctx.fillText('Right', 446, 178);
    }
  }

  var api = { collect: collect, damageZones: damageZones, forceArrow: forceArrow, draw: draw };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BeamNGInjuryReconstruction = api;
})(typeof window !== 'undefined' ? window : globalThis);
