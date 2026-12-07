'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { vitalSigns, waveform } = require('../src/report-vitals.js');

test('the monitor uses blood actually lost and the selected occupant’s mass', () => {
  const adult = vitalSigns({ bloodLostMl: 420, bleedMlMin: 23 }, { age: 35, massKg: 75 }, null, 0);
  const child = vitalSigns({ bloodLostMl: 420, bleedMlMin: 23 }, { age: 10, massKg: 30 }, null, 0);
  assert.equal(adult.remainingMl, 4830);
  assert.equal(child.remainingMl, 1680);
  assert.equal(child.bloodShare, .8);
  assert.equal(adult.bleed, 23);
  assert.ok(child.pulse > adult.pulse);
  assert.equal(adult.oxygen, 98);
  assert.equal(child.status, 'watch');
});

test('oxygen changes on the simulation clock and fatal readings stop without erasing blood volume', () => {
  const profile = { age: 38, massKg: 80 };
  const healthy = vitalSigns({}, profile, null, 10);
  const injured = { bloodLostMl: 250, condition: [{ key: 'breathing', level: 'laboured', levelText: 'failing', tint: 'critical' }] };
  const start = vitalSigns(injured, profile, healthy, 10);
  assert.equal(start.oxygen, 98);
  assert.equal(start.respiration, 7);
  const progressed = vitalSigns(injured, profile, start, 20);
  assert.ok(progressed.oxygen < 90);
  assert.equal(vitalSigns(injured, profile, progressed, 20).oxygen, progressed.oxygen);
  const fatal = vitalSigns({ ...injured, dead: true, bleedMlMin: 124 }, profile, progressed, 21);
  assert.equal(fatal.oxygen, null);
  assert.equal(fatal.pulse, 0);
  assert.equal(fatal.respiration, 0);
  assert.equal(fatal.bleed, 0);
  assert.equal(fatal.remainingMl, 5350);
  assert.equal(waveform('pulse', .37, fatal.pulse), 0);
  assert.ok(waveform('pulse', .37, healthy.pulse) > waveform('pulse', .07, healthy.pulse));
});
