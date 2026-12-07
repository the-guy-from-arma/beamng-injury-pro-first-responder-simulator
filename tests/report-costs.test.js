'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { estimate } = require('../src/report-costs.js');

const usd = value => Math.round(value * 100) / 100;
const civic = { key: 'Type2017', name: 'Honda Civic Type-R', gameValue: 36600 };

test('billable care comes from each seat and the insurance columns reconcile', () => {
  const model = estimate({ region: 'california', seats: [
    { key: 'driver', label: 'Driver', iss: 28, injuries: [{ aisSeverity: 4 }], careTime: { hospitalDays: 10, hours: 2016 } },
    { key: 'rear', label: 'Rear', injuries: [{ aisSeverity: 1 }] },
    { key: 'front', label: 'Front', dead: true },
    { key: 'other', label: 'Other', injuries: [] }
  ] });
  const [driver, rear, fatal, healthy] = model.bills;
  assert.equal(driver.rows.find(row => row.label === 'Ground ambulance').allowed, 1461);
  const bedDays = driver.rows.filter(row => /Intensive care|Hospital ward/.test(row.label));
  assert.equal(bedDays.reduce((total, row) => total + row.units, 0), 10);
  assert.equal(driver.patient, model.health.outOfPocketLimit);
  assert.equal(rear.paid, 0);
  assert.equal(fatal.rows.length, 0);
  assert.equal(healthy.billed, 0);
  for (const bill of model.bills) {
    assert.equal(usd(bill.billed - bill.adjustment), bill.allowed);
    assert.equal(usd(bill.paid + bill.patient), bill.allowed);
  }
  assert.equal(usd(model.medicalPatient + model.medicalPaid), model.medicalAllowed);
});

test('measured front damage prices catalog parts, labor and the shop rate difference', () => {
  const model = estimate({ crush: { FL: .35, FR: .2 }, vehicle: civic, labor: 'retail' });
  assert.equal(model.value.amount, 25400);
  assert.equal(model.shop.rows.find(row => row.label === 'Front bumper cover').amount, 388.65);
  assert.equal(model.shop.rows.find(row => row.label === 'Hood panel').amount, 763.06);
  assert.ok(model.shop.total > model.market.total);
  assert.equal(model.shop.rows.some(row => row.label.startsWith('Rear')), false);
  assert.equal(usd(model.claim.owner + model.claim.paid), model.shop.total);
});

test('unknown deformation and a user-entered total-loss value stay distinct', () => {
  const unknown = estimate({ vehicle: {}, crush: null });
  assert.equal(unknown.shop.available, false);
  assert.equal(unknown.claim, null);
  const clean = estimate({ crush: {} });
  assert.equal(clean.shop.total, 0);
  assert.equal(clean.claim.paid, 0);
  const loss = estimate({ crush: { RL: .4, RR: .3, SRL: .25 }, vehicle: civic, valueOverride: 1500 });
  assert.equal(loss.value.amount, 1500);
  assert.equal(loss.claim.disposition, 'Simulated total loss');
  assert.equal(loss.claim.paid, 1000);
});

test('the collision decision uses insurer pricing and applies the exact policy boundary', () => {
  const input = { crush: { FL: .35, FR: .2 }, vehicle: civic, labor: 'retail' };
  const { market } = estimate(input);
  const boundary = estimate({ ...input, valueOverride: market.total / .75 });
  assert.equal(boundary.decision.status, 'total');
  assert.equal(boundary.decision.limit, market.total);
  assert.equal(boundary.decision.margin, 0);
  const below = estimate({ ...input, valueOverride: (market.total + 2) / .75 });
  assert.ok(below.shop.total > below.decision.limit);
  assert.equal(below.decision.status, 'repair');
  assert.equal(below.decision.margin, 2);
});

test('the salvage rule waits for an estimate, accepts zero and uses salvage for the decision only', () => {
  const input = { crush: { RL: .4, RR: .3, SRL: .25 }, valueOverride: 10000, lossRule: 'salvage' };
  const pending = estimate(input);
  assert.equal(pending.decision.status, 'pending');
  assert.equal(pending.claim, null);
  assert.equal(estimate({ ...input, salvage: 10001 }).claim, null);
  const zero = estimate({ ...input, salvage: 0 });
  assert.equal(zero.decision.status, 'repair');
  const loss = estimate({ ...input, salvage: 10000 - zero.decision.repair });
  assert.equal(loss.decision.status, 'total');
  assert.equal(loss.claim.paid, 9500);
  const idle = estimate({ hasCrash: false, crush: null });
  assert.equal(idle.decision.status, 'idle');
  assert.equal(idle.claim, null);
});
