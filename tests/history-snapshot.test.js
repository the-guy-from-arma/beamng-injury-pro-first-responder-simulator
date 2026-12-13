const { test } = require('node:test');
const assert = require('node:assert/strict');
const history = require('../src/history-snapshot');
const { estimate } = require('../src/report-costs');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

test('history keeps captured approach speed distinct from changes in speed', () => {
  const samples = [
    { t: [0, 1], sampleRateHz: 500, peakResultantG: 15, firstChunkOfCapture: true,
      preImpactGroundSpeedMs: 20, captureEndGroundSpeedMs: 4, trueDvMaxMs: 16 },
    { t: [2, 3], sampleRateHz: 500, peakResultantG: 2, firstChunkOfCapture: false,
      captureEndGroundSpeedMs: 0, trueDvMaxMs: 20 },
    { t: [3, 4], sampleRateHz: 500, firstChunkOfCapture: true, peakResultantG: 8 }
  ];
  const saved = history.impactStats(samples, [], [], 15, 12);
  assert.equal(saved.approach, 44.7);
  assert.equal(saved.deltaV, 26.8);
  assert.equal(saved.captures.length, 2);
  assert.equal(saved.captures[0].speedEnd, 0);
  assert.equal(saved.captures[0].samples, 4);
  assert.equal(saved.captures[1].approach, null);
  assert.equal(saved.captures[1].speedEnd, null);
});

test('history snapshots preserve reported zeroes and reconcile unavailable readings', () => {
  const seat = { key: 'driver', label: 'Driver', dead: true, peakG: 18, stateText: 'Deceased', injuries: [],
    fieldCare: { breathing: true, bleeding: false }, patientElapsedS: 27, iss: null };
  const patient = history.patientSnapshot(seat, { age: 42, massKg: 71.5 },
    { pulse: 0, oxygen: null, remainingMl: 2500, lostMl: 2200, bleed: 0 }, { state: 'died_after_arrival' });
  assert.equal(patient.vitals.pulse, 0);
  assert.equal(patient.vitals.oxygen, null);
  assert.equal(patient.vitals.time, 27);
  assert.equal(patient.age, 42);
  assert.deepEqual(patient.care, ['breathing']);
  const vehicle = history.vehicleStats({ model: 'civic', rollCage: false }, { name: 'Civic Sport', gameValue: 20000 });
  const cost = history.estimateSnapshot(estimate({ seats: [seat], vehicle, hasCrash: true, crush: null }));
  assert.equal(vehicle.name, 'Civic Sport');
  assert.equal(cost.value, 20000);
  assert.equal(cost.shop, null);
});

test('the archive updates one crash across dispatch and retains the stored vitals', () => {
  const impact = { injuryHistoryKey: 'capture-1', t: [0, 1], preImpactGroundSpeedMs: 30, peakResultantG: 14 };
  const scope = {
    $on() {},
    $watch() {},
    $watchGroup() {},
    $evalAsync(fn) { fn(); },
    refreshInjuryReplays() {},
    emsClose() {},
    finishSceneReset() { this.resetFinished = true; },
    reportSeats: [{ key: 'driver', label: 'Driver', patientElapsedS: 5, injuries: [{ title: 'Bruised arm', aisSeverity: 1 }] }],
    injuryVitals: { bySeat: { driver: { pulse: 125, oxygen: 98, lostMl: 5, bleed: 1, status: 'watch' } } },
    injuryReport: { reconstruction: {}, region: 'us', labor: 'market', lossRule: 'threshold' },
    vehicleInfo: { model: 'civic' }
  };
  const ems = {};
  let recoveryResult = false;
  let recoveryRequest;
  let quotaFailure = false;
  let disk = [{ key: 'legacy', date: 1, vehicle: '1996', occupants: [] }];
  runInNewContext(readFileSync(require.resolve('../src/ems-history.js'), 'utf8'), {
    scope, ems, currentVehId: 10, staleInstance: () => false,
    sessionCrashPeakG: 14, sessionImpactDvXMs: 14, sessionImpactDvYMs: 0, sessionImpactDvZMs: 0, sessionCrush: {},
    reportVehicle: { id: 10, key: 'civic', name: 'Civic', gameValue: 20000 }, reportVehicleId: () => 10,
    vehicleYear: () => 1996, requestReportVehicle() {}, requestTotalLossTow() {}, $interval() {},
    $timeout: Object.assign(() => ({}), { cancel() {} }),
    saveSceneReplay: callback => callback(''),
    emsCommand: (name, fields, callback) => { recoveryRequest = { name, ...fields }; callback(recoveryResult); },
    rotateOccupantIdentities() {},
    occupantIdentity: () => ({ name: 'Avery Reed', id: 'BL-123456789' }),
    activeOccupants: { driver: { age: 21, massKg: 65 } },
    window: { BeamNGClinicalVisuals: require('../src/clinical-visuals'), BeamNGCaseReconstruction: require('../src/case-reconstruction'), addEventListener() {}, removeEventListener() {}, BeamNGHistoryViewer: require('../src/history-viewer'), BeamNGInjuryHistory: history, BeamNGInjuryReportCosts: { estimate },
      BeamNGOtherVehicles: require('../src/report-other-vehicles'),
      BeamNGInjuryReconstruction: { damageZones: () => [{ key: 'FL', cm: 20 }] } },
    replayStore: () => ({ items: [impact] }), currentImpactEvents: () => [],
    injuryEffectsApi: { readPreference: () => disk }, injuryEffectsStorage: { setItem: (_, json) => { if (quotaFailure) throw Error('Quota exceeded'); disk = JSON.parse(json); } }
  });
  scope.openCrashHistory();
  assert.equal(ems.historySections.length, 8);
  assert.ok(ems.historyPages.length > 0);
  ems.historyJump = 1.8;
  scope.historyJumpPage();
  assert.equal(ems.history.page, 0, 'Page input is clamped to a whole evidence page');
  scope.historySelectSection('occupants');
  assert.equal(ems.history.tab, 'occupants');
  scope.historySelectSection('brief');
  const savedChart = disk[0].occupants[0].chart;
  disk[0].occupants[0].chart = {entries:{}};
  assert.doesNotThrow(() => scope.selectCrashRecord(disk[0]));
  assert.ok(ems.historyVisual.reportText);
  disk[0].occupants[0].chart = savedChart;
  assert.equal(disk[0].vehicle, 'Civic');
  assert.equal(disk[0].impacts.approach, 67.1);
  assert.equal(disk[0].occupants[0].vitals.pulse, 125);
  assert.equal(disk[0].occupants[0].identity.name, 'Avery Reed');
  scope.response = { active: true, vehicleId: 10, recordKey: 'dispatch-1', location: 'East Coast',
    vehicles: {15: {id: 15, label: 'Capsule', occupancy: 'recorded', evidence: {deltaV: 9, peakG: 12}}},
    patients: { driver: {
      chart: { entries: [{ id: 1, title: 'Breathing support', before: { oxygen: 69 }, after: { oxygen: 84 } }] },
      coroner: { state: 'received', reference: 'ME-dispatch-1-driver', receivedAt: 95, notes: 'Identity pending.' }
    }, 'vehicle:15:R8A': {key: 'vehicle:15:R8A', label: 'Row 8 · Capsule', seatLabel: 'Row 8', vehicleId: 15,
      otherVehicle: true, age: 32, massKg: 70, restraint: 'Belted', identity: {name: 'Jo Vega'}, vitals: {pulse: 91}, findings: {},
      chart: {entries: [{title: 'Assessment', time: 3}]} } } };
  scope.reportSeats[0].patientElapsedS = 21;
  scope.injuryVitals.bySeat.driver.pulse = 100;
  scope.openCrashHistory();
  assert.equal(disk.length, 2);
  assert.equal(disk[0].location, 'East Coast');
  assert.deepEqual(disk[0].occupants[0].readings.map(sample => sample.pulse), [125, 100]);
  assert.equal(disk[0].occupants[0].chart.entries[0].after.oxygen, 84);
  assert.equal(disk[0].occupants[0].coroner.receivedAt, 95);
  assert.equal(disk[0].otherVehicles[0].evidence.peakG, 12);
  assert.equal(disk[0].occupants[1].identity.name, 'Jo Vega');
  assert.equal(disk[0].occupants[1].vitals.pulse, 91);
  assert.deepEqual(disk[0].occupants[1].findings, []);
  scope.response.elapsed = 15;
  scope.response.patients['vehicle:15:R8A'].vitals.pulse = 96;
  scope.openCrashHistory();
  assert.deepEqual(disk[0].occupants[1].readings.map(sample => sample.pulse), [91, 96]);
  delete scope.response.vehicles;
  delete scope.response.patients['vehicle:15:R8A'];
  scope.openCrashHistory();
  assert.equal(disk[0].otherVehicles[0].label, 'Capsule');
  assert.equal(disk[0].occupants[1].chart.entries[0].title, 'Assessment');
  Object.assign(scope.response, { atScene: true, incidentId: 42, vehicleDisposition: 'impound', totalLoss: true });
  scope.concludeEmsScene();
  assert.equal(recoveryRequest.disposition, 'impound');
  assert.equal(recoveryRequest.incidentId, 42);
  assert.equal(disk[0].vehicleDisposition, undefined);
  recoveryResult = true;
  scope.concludeEmsScene();
  assert.equal(disk[0].status, 'Concluded');
  assert.equal(disk[0].vehicleDisposition, 'impound');
  assert.equal(disk[0].totalLoss, true);
  scope.response = { active: false };
  scope.openCrashHistory();
  assert.equal(disk[0].occupants[0].chart.entries[0].before.oxygen, 69);
  assert.equal(disk[0].occupants[0].coroner.reference, 'ME-dispatch-1-driver');
  assert.equal(disk[1].key, 'legacy');

  impact.injuryHistoryKey = 'capture-reset';
  scope.response = { active: true, incidentId: 43, vehicleId: 10, atScene: false };
  scope.offerEmsSceneReset();
  scope.cancelEmsSceneReset();
  scope.resetEmsScene();
  assert.equal(recoveryRequest.name, 'conclude', 'Cancel never contacts the engine');
  scope.offerEmsSceneReset();
  recoveryResult = 'Recovery failed.';
  scope.resetEmsScene();
  assert.equal(ems.resetError, 'Recovery failed.');
  assert.equal(ems.resetPrompt.incidentId, 43);
  recoveryResult = true;
  scope.resetEmsScene();
  assert.deepEqual(recoveryRequest, { name: 'resetScene', incidentId: 43, vehicleId: 10 });
  assert.equal(disk.find(record => record.key === 'capture-reset').status, 'Reset');
  assert.equal(scope.resetFinished, true);
  assert.equal(ems.resetPrompt, false);
  scope.response = { active: false };
  assert.equal(scope.canResetEmsVehicle(), true);
  assert.equal(scope.canResetEmsScene(), false);
  scope.offerEmsSceneReset();
  assert.equal(ems.resetPrompt.incidentId, null);
  scope.response = { active: true, incidentId: 44, vehicleId: 10 };
  scope.resetEmsScene();
  assert.equal(recoveryRequest.incidentId, 43, 'A newly opened incident requires its own confirmation');
  scope.response = { active: false };
  scope.offerEmsSceneReset();
  scope.resetEmsScene();
  assert.deepEqual(recoveryRequest, { name: 'resetScene', vehicleId: 10 });
  assert.equal(disk.find(record => record.key === 'capture-reset').status, 'Reset');
  const storedBefore = JSON.stringify(disk);
  quotaFailure = true;
  impact.injuryHistoryKey = 'quota-case';
  scope.response = {active: false};
  scope.openCrashHistory();
  assert.equal(JSON.stringify(disk), storedBefore, 'Storage failure never overwrites the saved archive');
  assert.match(ems.historyStorageError, /preserved/);
});
