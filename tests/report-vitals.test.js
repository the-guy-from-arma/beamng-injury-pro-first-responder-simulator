'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { circulation, vitalSigns, waveform, respiratorySeverity, respiratoryReserve } = require('../src/report-vitals.js');

test('the monitor uses blood actually lost and the selected occupant’s mass', () => {
  const seat = { bloodLostMl: 420, bleedMlMin: 60, bloodLossMlMin: 23 };
  const adult = vitalSigns(seat, { age: 35, massKg: 75 }, null, 0);
  const child = vitalSigns(seat, { age: 10, massKg: 30 }, null, 0);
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
  const fatal = vitalSigns({ ...injured, dead: true, bloodLossMlMin: 124 }, profile, progressed, 21);
  assert.equal(fatal.oxygen, null);
  assert.equal(fatal.pulse, 0);
  assert.equal(fatal.respiration, 0);
  assert.equal(fatal.bleed, 0);
  assert.equal(fatal.remainingMl, 5350);
  assert.equal(waveform('pulse', .37, fatal.pulse), 0);
  assert.ok(waveform('pulse', .37, healthy.pulse) > waveform('pulse', .07, healthy.pulse));
});

test('blood volume, active loss, and pulse respond to the same occupant state', () => {
  const profile = { age: 35, massKg: 75 };
  const injured = {
    bleedMlMin: 516,
    bloodLossMlMin: 206.4,
    condition: [
      { key: 'pain', level: 'excruciating' },
      { key: 'breathing', level: 'laboured' },
      { key: 'bloodLoss', label: 'Blood loss', level: 'none' }
    ]
  };
  const initial = vitalSigns({ ...injured, bloodLostMl: 457 }, profile, null, 0);
  const next = vitalSigns({ ...injured, bloodLostMl: 663.4 }, profile, initial, 60);
  assert.equal(initial.remainingMl, 4793);
  assert.equal(initial.pulse, 72 + initial.painPulse + initial.breathingPulse + initial.bloodLossPulse + initial.stressPulse);
  assert.equal(initial.bloodLossPulse, 7);
  assert.ok(Math.abs(initial.remainingMl - next.remainingMl - initial.bleed) < 1e-8);
  assert.ok(next.pulse > initial.pulse);

  const treated = vitalSigns({ ...injured, bloodLostMl: 663.4, bloodLossMlMin: 0 }, profile, next, 61);
  assert.equal(treated.remainingMl, next.remainingMl);
  assert.equal(treated.pulse, next.pulse);
  assert.equal(treated.bleed, 0);
  assert.equal(treated.conditions.find(condition => condition.key === 'bloodLoss').plainDescription, 'No ongoing blood loss.');

  const shock = vitalSigns({ ...injured, bloodLostMl: 2100 }, profile, null, 120);
  const failing = vitalSigns({ ...injured, bloodLostMl: 2800 }, profile, shock, 180);
  assert.equal(shock.status, 'critical');
  assert.ok(shock.pulse > next.pulse);
  assert.ok(failing.pulse < shock.pulse);
});

test('impact stress raises pulse, breathing and open-wound flow while an occupant is conscious', () => {
  const profile = { age: 35, massKg: 75 };
  const occupant = { impact: { peakG: 34, atS: 10 }, bloodLostMl: 200 };
  const alarmed = vitalSigns(occupant, profile, null, 10);
  const settled = vitalSigns(occupant, profile, alarmed, 40);
  assert.ok(alarmed.pulse > settled.pulse && alarmed.respiration > settled.respiration);
  assert.equal(alarmed.bleed, 0);
  assert.ok(circulation(occupant, profile, 10).flowScale > circulation(occupant, profile, 40).flowScale);

  const unconscious = { ...occupant, condition: [{ key: 'consciousness', level: 'unresponsive' }] };
  assert.equal(vitalSigns(unconscious, profile, null, 10).stressPulse, 0);
  const shock = { ...occupant, bloodLostMl: 2100 };
  assert.ok(circulation(shock, profile, 10).flowScale < 1);
  assert.equal(vitalSigns(shock, profile, null, 10).oxygen, 98);
});

test('breathing support and limb stabilization change the treated occupant readings without restoring blood volume', () => {
  const profile = { age: 35, massKg: 75 };
  const seat = { bloodLostMl: 700, bloodLossMlMin: 123,
    condition: [{ key: 'breathing', level: 'laboured' }, { key: 'pain', level: 'severe' }] };
  const untreated = vitalSigns(seat, profile, null, 10);
  const supported = vitalSigns({ ...seat, fieldCare: { breathing: true, limb: true } }, profile, untreated, 20);
  assert.ok(supported.oxygen > untreated.oxygen);
  assert.ok(supported.painPulse < untreated.painPulse);
  assert.equal(supported.remainingMl, untreated.remainingMl);
  assert.equal(supported.bleed, untreated.bleed);
});

test('ventilation improves failing respiration while blood loss still affects pressure', () => {
  const profile = { age: 35, massKg: 75 };
  const injured = { bloodLostMl: 1700, condition: [{ key: 'breathing', levelText: 'failing' }] };
  const initial = vitalSigns(injured, profile, null, 10);
  const oxygen = vitalSigns({ ...injured, fieldCare: { oxygen: true } }, profile, initial, 20);
  const ventilation = vitalSigns({ ...injured, fieldCare: { oxygen: true, breathing: true, ventilation: true } },
    profile, initial, 20);
  assert.equal(oxygen.respiration, initial.respiration);
  assert.ok(ventilation.respiration > oxygen.respiration);
  assert.ok(ventilation.oxygen > oxygen.oxygen && oxygen.oxygen > initial.oxygen);
  assert.equal(ventilation.systolic, initial.systolic);
  assert.ok(vitalSigns({ ...injured, bloodLostMl: 2400 }, profile, ventilation, 30).systolic < initial.systolic);
  assert.equal(vitalSigns({ ...injured, dead: true }, profile, initial, 20).systolic, null);
});

test('laboured breathing shows ongoing breaths and untreated lung injury declines on the live monitor', () => {
  const profile = {age: 35, massKg: 122};
  const severity = respiratorySeverity([{region: 'lung', aisSeverity: 3}, {region: 'head', aisSeverity: 4}]);
  const seat = {stateText: "Can't breathe", condition: [{key: 'breathing', level: 'laboured'}]};
  const read = (time, previous, careTime = time, fieldCare) => vitalSigns({
    ...seat, fieldCare, breathingReserve: respiratoryReserve(severity, careTime)
  }, profile, previous, time);

  const initial = read(0);
  assert.equal(initial.summary, 'Laboured breathing');
  assert.ok(initial.respiration > 0);
  assert.equal(initial.oxygen, 89);
  const declining = read(55, read(30, initial));
  assert.ok(declining.oxygen < initial.oxygen);
  assert.ok(declining.respiration < initial.respiration);
  assert.ok(declining.breathingAmplitude < initial.breathingAmplitude);
  assert.equal(declining.trend.label, 'Declining');
  assert.equal(read(55, declining).oxygen, declining.oxygen);
  assert.equal(read(20, declining).trend, undefined);

  const late = read(270, declining);
  assert.equal(late.respiration, 0);
  assert.equal(late.summary, 'Not breathing');
  assert.equal(late.oxygen === null, false);
  assert.equal(waveform('breath', .25, late.respiration), 0);
  const supported = read(270, declining, 70, {oxygen: true, ventilation: true});
  assert.equal(supported.summary, 'Assisted ventilation');
  assert.ok(supported.oxygen > late.oxygen);
  assert.ok(supported.respiration >= 12);
  assert.equal(read(276, late).summary, 'Cardiac arrest');
});

test('an occupant with initially failing breaths does not briefly return to a normal rate as reserve declines', () => {
  const seat = {condition: [{key: 'breathing', levelText: 'failing'}]};
  const before = vitalSigns(seat, {}, null, 0);
  const after = vitalSigns({...seat, breathingReserve: .97}, {}, before, 10);
  assert.equal(before.respiration, 7);
  assert.ok(after.respiration <= before.respiration);
  assert.equal(after.summary, 'Breathing failing');
});

test('sustained collapse produces arrest and a successful resuscitation can be followed by relapse', () => {
  const profile = { age: 35, massKg: 75 };
  const seat = {
    bloodLostMl: 1975, bloodLossMlMin: 160,
    condition: [{ key: 'consciousness', level: 'unresponsive' }, { key: 'breathing', level: 'failing' }]
  };
  const early = vitalSigns(seat, profile, null, 2);
  assert.equal(early.arrest, false);
  const arrest = vitalSigns(seat, profile, early, 7);
  assert.equal(arrest.status, 'arrest');
  assert.equal(arrest.pulse, 0);
  assert.equal(arrest.oxygen, null);
  assert.equal(arrest.systolic, null);
  assert.equal(arrest.bleed, 160);
  const treated = { ...seat, fieldCare: { resuscitations: 1, ventilation: true } };
  const restored = vitalSigns(treated, profile, arrest, 8);
  assert.ok(restored.pulse > 0 && restored.systolic > 0);
  assert.ok(restored.systolic < early.systolic);
  assert.equal(restored.remainingMl, arrest.remainingMl);
  const waiting = vitalSigns(treated, profile, restored, 35);
  const relapse = vitalSigns(treated, profile, waiting, 40);
  assert.equal(relapse.arrest, true);
  assert.equal(vitalSigns({ ...treated, dead: true }, profile, relapse, 41).status, 'dead');
});
