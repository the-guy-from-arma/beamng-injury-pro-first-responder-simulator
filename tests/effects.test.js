'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const effects = require('../src/effects.js');

const headImpact = { injuries: [{ region: 'head', technical: { aisSeverity: 5 } }] };
const frontal = { deltaVMs: 21, peakG: 42, pdofDeg: 26 };

test('first-person marks require a qualifying frontal head or face injury', () => {
  const adultMark = effects.impactMark(headImpact, frontal, 40, false);
  assert.ok(adultMark && adultMark.fragments);
  assert.equal(effects.impactMark(headImpact, frontal, 17, false).fragments, false);
  assert.equal(effects.impactMark(headImpact, { ...frontal, pdofDeg: 180 }, 40, false), null);
  assert.equal(effects.impactMark(headImpact, { deltaVMs: 4, peakG: 12, pdofDeg: 0 }, 40, false), null);
  assert.equal(effects.impactMark({ injuries: [{ region: 'chest', aisSeverity: 5 }] }, frontal, 40, false), null);
  assert.ok(effects.impactMark(headImpact, frontal, 40, true).x > adultMark.x);
});

test('age changes apply immediately before a crash and queue during an incident', () => {
  const saved = new Map();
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
  assert.equal(context.activeAges.driver, 35);
  scope.injuryEffectsAges.driver = 64;
  scope.injuryEffectsSaveAge('driver');
  assert.equal(context.activeAges.driver, 64);
  assert.equal(scope.injuryEffectsQueuedAges, false);

  context.sessionEvents.push(headImpact);
  scope.injuryEffectsAges.driver = 49;
  scope.injuryEffectsSaveAge('driver');
  assert.equal(context.activeAges.driver, 64);
  assert.equal(scope.injuryEffectsQueuedAges, true);
  context.activateSavedAges();
  assert.equal(context.activeAges.driver, 49);
  assert.equal(scope.injuryEffectsQueuedAges, false);

  scope.injuryEffectsAges.driver = 101;
  scope.injuryEffectsSaveAge('driver');
  scope.injuryEffectsRestoreAgeInput('driver');
  assert.equal(scope.injuryEffectsAges.driver, 49);
  assert.equal(JSON.parse(saved.get('beamngInjuryEffects.occupantAges.v1')).driver, 49);

  const result = { report: { events: [headImpact] }, newEventCount: 1 };
  context.drawInjuryEffects(result);
  context.drawInjuryEffects({ ...result, newEventCount: 0 });
  context.cipReplaying = true;
  context.drawInjuryEffects(result);
  assert.equal(marks.length, 1);
  assert.equal(marks[0].fragments, true);
});
