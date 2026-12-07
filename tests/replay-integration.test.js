const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

function createReplayInterface() {
  const calls = [];
  const listeners = new Map();
  const slider = {
    valueAsNumber: 0.6,
    matches: () => false,
    classList: { contains: name => name === 'injury-native-replay-slider' }
  };
  const scope = {
    fullscreen: false,
    toggleFullscreen() { this.fullscreen = !this.fullscreen; },
    $on: (name, fn) => listeners.set(name, fn),
    $watch() {},
    $evalAsync: fn => fn()
  };
  const context = {
    scope,
    staleInstance: () => false,
    updateRingingGain() {},
    ringingFraction: 0,
    sendRealisticAudioState() {},
    isCurrentlyUnconscious: () => false,
    portalRoot: {
      addEventListener: (name, fn) => listeners.set(name, fn),
      querySelector: () => slider,
      classList: { toggle() {} }
    },
    window: { bngApi: {
      engineLua: (lua, callback) => { calls.push(lua); if (callback) callback(true); },
      serializeToLua: value => JSON.stringify(value)
    } }
  };
  vm.runInNewContext(readFileSync(join(__dirname, '../src/replay-integration.js'), 'utf8'), context);
  return { calls, listeners, slider, scope };
}

test('changing a replay slider sends a numeric seek and accepts the paused native position', () => {
  const { calls, listeners, slider, scope } = createReplayInterface();
  listeners.get('replayStateChanged')(null, { state: 'playback', paused: true, totalSeconds: 10, positionSeconds: 2 });
  slider.valueAsNumber = 0.6;
  listeners.get('change')({ target: slider });
  assert.match(calls.at(-1), /\.command\("seek",0\.6\)$/);
  assert.equal(scope.injuryReplay.positionSeconds, 6);
  listeners.get('replayStateChanged')(null, { state: 'playback', paused: true, totalSeconds: 10, positionSeconds: 5.98 });
  assert.equal(scope.injuryReplay.positionSeconds, 5.98);
  assert.ok(Math.abs(slider.valueAsNumber - 0.598) < 1e-9);
});

test('resuming a replay closes the full report so the scene is visible', () => {
  const { calls, listeners, scope } = createReplayInterface();
  const state = { state: 'playback', totalSeconds: 10, positionSeconds: 2 };
  listeners.get('replayStateChanged')(null, state);
  scope.fullscreen = true;
  scope.runInjuryReplay('pause');
  assert.equal(scope.fullscreen, true);

  listeners.get('replayStateChanged')(null, { ...state, paused: true });
  scope.runInjuryReplay('pause');
  assert.match(calls.at(-1), /\.command\("pause",nil\)$/);
  assert.equal(scope.fullscreen, false);
  assert.equal(scope.injuryReplay.mini, true);
});
