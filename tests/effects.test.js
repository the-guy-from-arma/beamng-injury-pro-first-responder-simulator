'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const effects = require('../src/effects.js');
const driverHud = require('../src/driver-hud.js');

const headImpact = { injuries: [{ region: 'head', technical: { aisSeverity: 5 } }] };
const frontal = { deltaVMs: 21, peakG: 42, pdofDeg: 26 };

test('head or face injuries leave a compact mark on the impact side', () => {
  const adultMark = effects.impactMark(headImpact, frontal, 40, false);
  assert.ok(adultMark && adultMark.fragments);
  assert.equal(effects.impactMark(headImpact, frontal, 17, false).fragments, false);
  assert.equal(effects.impactMark(headImpact, { ...frontal, pdofDeg: 180 }, 40, false).corner, 'left');
  assert.equal(effects.impactMark(headImpact, { deltaVMs: 4, peakG: 12, pdofDeg: 0 }, 40, false), null);
  assert.equal(effects.impactMark({ injuries: [{ region: 'chest', aisSeverity: 5 }] }, frontal, 40, false), null);
  assert.equal(adultMark.corner, 'right');
  assert.equal(effects.impactMark(headImpact, { ...frontal, pdofDeg: -65 }, 40, true).corner, 'left');
});

test('the blackout lasts through unconsciousness and shock, then leaves the fatal screen to the simulator', () => {
  const state = { injuryDriverView: true, realisticMode: true, unconsciousFadeVisible: true, unconsciousFadeActive: true };
  assert.equal(effects.blackoutActive(state), true);
  assert.equal(effects.blackoutActive({ ...state, unconsciousFadeActive: false }), false);
  assert.equal(effects.blackoutActive({ ...state, unconsciousFadeActive: false, shockBlackoutVisible: true }), true);
  assert.equal(effects.blackoutActive({ ...state, deathFadeActive: true }), false);
  assert.equal(effects.blackoutActive({ ...state, injuryDriverView: false }), false);
  assert.equal(effects.blackoutActive({ ...state, fullscreen: true }), false);
  assert.equal(effects.blackoutActive({ ...state, settings: { blackoutEnabled: false } }), false);
});

test('the driving readout uses native electrics for speed, automatic gear, RPM and temperatures', () => {
  assert.deepEqual(driverHud.sample({
    wheelspeed: 26.82, gear: 'D', gearIndex: 4, rpm: 4532.6, maxrpm: 6500, watertemp: 83.1, oiltemp: 101.8, fuel: .627
  }), { speed: 60, gear: 'D4', rpm: 4533, revs: 4532.6 / 6500, coolant: 83, oil: 102, fuel: 63 });
  assert.deepEqual(driverHud.sample({ airspeed: -5, gearIndex: -1, rpmTacho: 0, watertemp: 0, oiltemp: 0 }),
    { speed: 11, gear: 'R', rpm: 0, revs: 0, coolant: null, oil: null, fuel: null });
});

test('minor impacts and provisional blackouts leave game audio at full volume', () => {
  const context = { injuryDriverView: true, realisticMode: true, injuryTinnitus: { enabled: true, volume: 70 } };
  const awake = { dead: false, unconscious: false };
  const dry = { ...awake, blur: 0, volumeMult: 1 };
  assert.equal(effects.tinnitusInjury(0, 'normal'), false);
  assert.equal(effects.tinnitusInjury(2, 'muffled'), false);
  assert.equal(effects.tinnitusInjury(2, 'lost'), true);
  assert.equal(effects.tinnitusInjury(3, 'muffled'), true);
  assert.deepEqual(effects.injuryAudio(awake, context, 0), dry);
  assert.deepEqual(effects.injuryAudio({ ...awake, unconscious: true },
    { ...context, unconsciousFadeActive: true, blackoutProvisional: true }, 0), dry);
  const injured = effects.injuryAudio(awake, context, 1);
  assert.ok(injured.blur > 0 && injured.volumeMult > .7 && injured.volumeMult < 1);
  assert.deepEqual(effects.injuryAudio(awake, { ...context, injuryTinnitus: { enabled: false, volume: 70 } }, 1), dry);
  assert.deepEqual(effects.injuryAudio(awake, { ...context, injuryReplayPlayback: true }, 1), dry);
});

test('tinnitus uses a 4 kHz tone, retains pre-crash volume and stops when disabled', () => {
  let starts = 0;
  let previewEnd = null;
  const gains = [];
  const tone = { frequency: {}, connect() {}, start: () => { starts++; }, stop: when => { previewEnd = when; } };
  const audio = {
    currentTime: 1, state: 'running', destination: {},
    createGain: () => ({
      connect() {},
      gain: {
        cancelScheduledValues() {}, setTargetAtTime: (target) => gains.push(target),
        setValueAtTime() {}, linearRampToValueAtTime() {}
      }
    }),
    createOscillator: () => tone
  };
  const scope = { injuryDriverView: true, realisticMode: true, injuryTinnitus: { enabled: true, volume: 70 }, $on() {} };
  const context = vm.createContext({
    scope, window: { bngApi: { engineLua: (_, callback) => callback(.8) } }, sessionEvents: [],
    ringingFraction: 1, ringingGainNode: null, ringingSourceNode: null, ringingAudioCtx: audio,
    simPaused: false, RINGING_TONE_PEAK_GAIN: 0.23,
    ensureRingingAudioContext: () => audio,
    stopRingingTone() { context.ringingSourceNode = null; context.ringingGainNode = null; }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/tinnitus-integration.js'), 'utf8'), context);
  scope.injuryTinnitus.enabled = false;
  context.updateRingingGain(1);
  assert.equal(starts, 0);

  scope.injuryTinnitus.enabled = true;
  context.updateRingingGain(1);
  assert.equal(starts, 1);
  assert.equal(tone.frequency.value, 4000);
  assert.ok(Math.abs(gains.at(-1) - .1288) < .00001);
  context.simPaused = true;
  context.updateRingingGain(1);
  assert.equal(gains.at(-1), 0);
  context.simPaused = false;
  scope.injuryDriverView = false;
  context.updateRingingGain(1);
  assert.equal(context.ringingSourceNode, null);
  scope.injuryDriverView = true;
  context.updateRingingGain(1);
  assert.equal(starts, 2);
  scope.injuryTinnitus.enabled = false;
  context.updateRingingGain(1);
  assert.equal(context.ringingSourceNode, null);
  scope.injuryTinnitus.enabled = true;
  scope.injuryDriverView = false;
  scope.previewInjuryTinnitus();
  assert.equal(previewEnd, null);
  scope.injuryDriverView = true;
  scope.previewInjuryTinnitus();
  assert.equal(previewEnd, 1.65);
});

test('age and weight can be edited independently and queue during an incident', () => {
  const saved = new Map([['beamngInjuryEffects.occupantAges.v1', '{"frontRight":12}']]);
  const localStorage = {
    getItem: key => saved.has(key) ? saved.get(key) : null,
    setItem: (key, value) => saved.set(key, value)
  };
  const marks = [];
  const listeners = {};
  const scope = {
    $on: (key, handler) => { listeners[key] = handler; },
    $watchGroup: () => {}
  };
  const context = vm.createContext({
    window: { localStorage, BeamNGInjuryEffects: {
      ...effects, addEffects: () => ({ add: mark => marks.push(mark), view() {}, clear() {}, pulse() {}, destroy() {} })
    } },
    scope,
    portalRoot: {},
    sessionEvents: [],
    sessionInjuries: [],
    sessionEventMeta: [frontal],
    bufferQueue: [],
    simPaused: false,
    cipReplaying: false
  });
  const integration = fs.readFileSync(path.join(__dirname, '../src/integration.js'), 'utf8');
  vm.runInContext(integration.replace('__INJURY_EFFECTS_DEFAULT__', 'true'), context);
  assert.equal(context.activeOccupants.driver.age, 35);
  assert.equal(context.activeOccupants.frontRight.age, 12);
  scope.injuryEffectsOccupants.driver.age = 64;
  scope.injuryEffectsSaveOccupant('driver', 'age');
  assert.equal(context.activeOccupants.driver.age, 64);
  assert.equal(context.activeOccupants.driver.massKg, 75);
  assert.equal(scope.injuryEffectsQueuedOccupants, false);

  scope.injuryEffectsOccupants.frontRight.massKg = 29.3;
  scope.injuryEffectsSaveOccupant('frontRight', 'massKg');
  assert.equal(context.activeOccupants.frontRight.age, 12);
  assert.equal(context.activeOccupants.frontRight.massKg, 29.3);

  context.sessionEvents.push(headImpact);
  scope.injuryEffectsOccupants.driver.age = 49;
  scope.injuryEffectsSaveOccupant('driver', 'age');
  scope.injuryEffectsOccupants.driver.massKg = 103.5;
  scope.injuryEffectsSaveOccupant('driver', 'massKg');
  assert.equal(context.activeOccupants.driver.age, 64);
  assert.equal(context.activeOccupants.driver.massKg, 75);
  assert.equal(scope.injuryEffectsQueuedOccupants, true);
  context.activateSavedOccupants();
  assert.equal(context.activeOccupants.driver.age, 49);
  assert.equal(context.activeOccupants.driver.massKg, 103.5);
  assert.equal(scope.injuryEffectsQueuedOccupants, false);

  scope.injuryEffectsOccupants.driver.age = 101;
  scope.injuryEffectsSaveOccupant('driver', 'age');
  scope.injuryEffectsRestoreOccupantInput('driver', 'age');
  assert.equal(scope.injuryEffectsOccupants.driver.age, 49);
  assert.equal(JSON.parse(saved.get('beamngInjuryEffects.occupants.v1')).driver.massKg, 103.5);
  assert.equal(effects.readWeight(301, 103.5), 103.5);

  const result = { report: { events: [headImpact] }, newEventCount: 1 };
  context.drawInjuryEffects(result);
  context.drawInjuryEffects({ ...result, newEventCount: 0 });
  assert.equal(marks.length, 1);
  context.cipReplaying = true;
  context.drawInjuryEffects(result);
  assert.equal(marks.length, 2);
  assert.deepEqual(marks[0], marks[1]);
  assert.equal(marks[0].fragments, true);
});

test('reset clears the report cache and active response while preserving response settings', () => {
  let clearCount = 0;
  let timerCount = 0;
  const settings = { racingMode: false, autoDispatch: true };
  const scope = {
    $on() {}, $watchGroup() {},
    response: { active: true, settings, patients: { driver: { doa: true } } },
    selectedReportSeat: 'driver',
    radioLog: ['Medic 1'],
    responseNotices: ['Dispatched']
  };
  const context = vm.createContext({
    window: { localStorage: null, BeamNGInjuryEffects: {
      ...effects, addEffects: () => ({ clear: () => { clearCount++; } })
    } },
    scope, portalRoot: {},
    lastFullReport: { events: [headImpact] },
    lastOccupantStateFlatInjuries: headImpact.injuries,
    lastOccupantStateEventMeta: [frontal],
    stopEmsAudio() {},
    dropHeldTimers: () => { timerCount++; }
  });
  const integration = fs.readFileSync(path.join(__dirname, '../src/integration.js'), 'utf8');
  vm.runInContext(integration.replace('__INJURY_EFFECTS_DEFAULT__', 'false'), context);
  context.clearInjuryEffectsReport();
  context.clearInjuryEffectsResponse();
  assert.equal(context.lastFullReport, null);
  assert.equal(context.lastOccupantStateFlatInjuries.length, 0);
  assert.equal(context.lastOccupantStateEventMeta.length, 0);
  assert.equal(scope.selectedReportSeat, null);
  assert.equal(scope.response.active, false);
  assert.equal(scope.response.settings, settings);
  assert.equal(scope.radioLog.length, 0);
  assert.equal(scope.responseNotices.length, 0);
  assert.equal(clearCount, 1);
  assert.equal(timerCount, 1);
});

test('a repair received on HUD remount invalidates the matching report once', () => {
  const listeners = {};
  const commands = [];
  const resets = [];
  const stash = { 42: { items: ['other car'] }, 97: { items: ['old impact'] } };
  const context = vm.createContext({
    window: { bngApi: { engineLua: (command) => commands.push(command) } },
    scope: { $on: (name, listener) => { listeners[name] = listener; }, $watchGroup() {} },
    staleInstance: () => false,
    resetIdOf: (data) => Number(data.objID),
    vehStash: () => stash,
    replayStore: () => ({ vehId: '97' }),
    currentVehId: null,
    resetNowFor: (_, data) => resets.push(data.objID)
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/repair-integration.js'), 'utf8'), context);
  assert.match(commands[0], /beamngInjuryRepair\.requestState\(\)/);

  const repair = listeners.BeamNGInjuryRepair;
  repair(null, { objID: 97, serial: 1 });
  assert.equal(stash[97], undefined);
  assert.ok(stash[42]);
  repair(null, { objID: 97, serial: 1 });
  repair(null, { objID: 42, serial: 2 });
  assert.equal(stash[42], undefined);
  assert.deepEqual(resets, [97]);
});

test('driver control follows blackout relapses and releases during replay or HUD teardown', () => {
  const readings = [];
  const listeners = {};
  let sync;
  const scope = { realisticMode: true, $on: (event, listener) => { listeners[event] = listener; },
    $watchGroup: (_, listener) => { sync = listener; } };
  const context = vm.createContext({
    scope, currentVehId: 97, staleInstance: () => false,
    window: { bngApi: { serializeToLua(value) { readings.push(JSON.parse(value)); return JSON.stringify(value); }, engineLua() {} } }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/repair-integration.js'), 'utf8'), context);
  sync();
  scope.unconsciousFadeVisible = true;
  sync();
  assert.equal(readings.length, 1);
  for (const phase of [true, false, true, false]) {
    scope.unconsciousFadeActive = phase;
    sync();
    assert.equal(readings.at(-1).unconscious, phase);
  }
  scope.shockBlackoutVisible = true;
  sync();
  assert.equal(readings.at(-1).unconscious, true);
  scope.injuryReplayPlayback = true;
  sync();
  assert.equal(readings.at(-1).active, false);
  scope.injuryReplayPlayback = false;
  sync();
  assert.equal(readings.at(-1).active, true);
  listeners.$destroy();
  assert.equal(readings.at(-1).active, false);
});
