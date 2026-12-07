'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { collect, damageZones, forceArrow } = require('../src/report-reconstruction.js');

const pipeline = {
  CFC: { CFC_180: 180 },
  resultant: ax => ax,
  cfcLowpass: signal => ({ signal }),
  segmentEvents: () => [{ startIndex: 1, endIndex: 2, startTimeS: .01, endTimeS: .02 }],
  deltaVForEvent: trace => trace.dv
};
const sample = (firstChunkOfCapture, dv) => ({
  gx: [0, 0, 0], ax: [0, 20, 12], t: [0, .01, .02], sampleRateHz: 100, firstChunkOfCapture, dv
});

test('reconstruction assigns chronological pulses and preserves direction in the vehicle frame', () => {
  const events = collect([
    sample(true, { dvxMs: -10, dvyMs: 0, dvzMs: 0 }),
    sample(false, { dvxMs: 0, dvyMs: 7, dvzMs: 0 }),
    sample(false, { dvxMs: .5, dvyMs: 0, dvzMs: 0 }),
    sample(true, { dvxMs: 0, dvyMs: 0, dvzMs: 5 })
  ], pipeline, payload => payload);
  assert.deepEqual(events.map(event => [event.id, event.capture, event.offsetMs, event.direction]),
    [[1, 1, 10, 'Front'], [2, 1, 40, 'Right'], [3, 2, 10, 'Vertical']]);
  assert.equal(events[0].peakG, 20);
  assert.equal(events[0].durationMs, 10);
  assert.ok(forceArrow(events[0], 'top').fromY < forceArrow(events[0], 'top').toY);
  assert.ok(forceArrow(events[1], 'top').fromX > forceArrow(events[1], 'top').toX);
  assert.equal(forceArrow(events[1], 'side'), null);
  assert.equal(forceArrow(events[2], 'top'), null);
  assert.ok(forceArrow(events[2], 'side').fromY > forceArrow(events[2], 'side').toY);
});

test('deformation is independent of an inferred impact direction and leaves missing zones empty', () => {
  assert.deepEqual(damageZones(null), []);
  const zones = damageZones({ FR: .025, SFL: .18, RL: .005 });
  assert.deepEqual(zones.map(zone => [zone.key, zone.cm]), [['SFL', 18], ['FR', 3]]);
  assert.deepEqual(collect([], pipeline, payload => payload), []);
});
