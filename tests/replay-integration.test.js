const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

function createReplayInterface(accepted = true) {
  const calls = [];
  const archivedReplays = [];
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
    recordCrash: (_, replay) => archivedReplays.push(replay),
    injuryEffectsStorage: {},
    injuryEffectsApi: { readPreference: (storage, key, fallback) => fallback, savePreference() {} },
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
      engineLua: (lua, callback) => { calls.push(lua); if (callback) callback(accepted); },
      serializeToLua: value => JSON.stringify(value)
    } }
  };
  vm.runInNewContext(readFileSync(join(__dirname, '../src/replay-integration.js'), 'utf8'), context);
  return { calls, listeners, slider, scope, archivedReplays };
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

test('the fatality screen offers only a recording or a saved replay from the current crash', () => {
  const { calls, listeners, scope } = createReplayInterface();
  const notify = listeners.get('BeamNGInjuryReplay');
  const filename = 'replays/crash.rpl';
  const baseline = calls.length;
  assert.equal(scope.fatalReplayAvailable(), false);
  scope.viewFatalReplay();
  assert.equal(calls.length, baseline);
  notify(null, { state: { state: 'recording' } });
  assert.equal(scope.fatalReplayAvailable(), true);
  notify(null, { state: { state: 'inactive' }, files: [{ filename }] });
  assert.equal(scope.fatalReplayAvailable(), false);
  notify(null, { sceneReplay: filename, files: [{ filename }] });
  assert.equal(scope.fatalReplayAvailable(), true);
  scope.viewFatalReplay();
  assert.match(calls.at(-1), /\.command\("watch","replays\/crash\.rpl"\)/);
  notify(null, { sceneReplay: filename, files: [] });
  assert.equal(scope.fatalReplayAvailable(), false);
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

test('return to game closes replay controls after BeamNG accepts the command', () => {
  for (const accepted of [false, true]) {
    const { calls, listeners, scope } = createReplayInterface(accepted);
    listeners.get('replayStateChanged')(null, { state: 'playback', paused: true });
    scope.fullscreen = true;
    scope.runInjuryReplay('returnToGame');
    assert.match(calls.at(-1), /\.command\("returnToGame",false\)$/);
    assert.equal(scope.fullscreen, !accepted);
    assert.equal(scope.injuryReplay.mini, !accepted);
  }
});

test('repair clears live replay controls and keeps the completed crash recording', () => {
  const { listeners, scope, archivedReplays } = createReplayInterface();
  const notify = listeners.get('BeamNGInjuryReplay');
  const filename = 'replays/crash.rpl';
  notify(null, { state: { state: 'recording' }, armed: true, afterImpact: true });
  scope.injuryReplay.mini = true;
  notify(null, { reset: true, state: { state: 'inactive' }, completedCrashReplay: filename,
    lastSaved: filename, files: [{ filename }] });
  assert.equal(scope.injuryReplay.mini, false);
  assert.equal(scope.injuryReplay.armed, false);
  assert.equal(scope.injuryReplay.afterImpact, false);
  assert.equal(scope.injuryReplay.selected, filename);
  assert.deepEqual(archivedReplays, [filename]);
});

test('fatality opens the replay report if an active recording fails to save', () => {
  const { calls, listeners, scope } = createReplayInterface(false);
  let reportTab;
  scope.openDeathReport = () => { scope.fullscreen = true; };
  scope.selectInjuryReportTab = tab => { reportTab = tab; };
  const files = [{ filename: 'replays/old.rpl' }, { filename: 'replays/scene.rpl' }];
  const listener = listeners.get('BeamNGInjuryReplay');
  listener(null, { state: { state: 'recording' }, lastSaved: files[0].filename, files });
  scope.viewFatalReplay();
  assert.equal(reportTab, 'replay');
  assert.match(calls.at(-1), /\.saveForScene\(\)$/);
});

test('review pauses the patient clock and skips elapsed time before resuming', () => {
  let watch;
  const nativeCalls = [];
  const context = {
    scope: {
      injuryReport: { tab: 'reconstruction' },
      fullscreen: true,
      $watchGroup: (keys, listener) => { watch = listener; },
      $on() {}
    },
    staleInstance: () => false,
    physicsPaused: false,
    cipReplaying: false,
    patientClockS: 10,
    bufferQueue: [],
    replayApi: { engineLua: lua => nativeCalls.push(lua) },
    setSimPaused: paused => { context.paused = !!paused; }
  };
  vm.runInNewContext(readFileSync(join(__dirname, '../src/review-integration.js'), 'utf8'), context);
  watch();
  assert.equal(context.paused, true);
  assert.match(nativeCalls.at(-1), /setReviewPaused\(true\)/);
  assert.equal(context.skipInjuryReviewExposure({ simulationTimeS: 60 }), true);
  assert.equal(context.patientClockS, 10);

  context.scope.injuryReplayPlayback = true;
  context.scope.fullscreen = false;
  watch();
  assert.equal(context.paused, true);
  assert.match(nativeCalls.at(-1), /setReviewPaused\(false\)/);
  assert.equal(context.skipInjuryReviewExposure({ simulationTimeS: 80 }), true);

  context.physicsPaused = true;
  context.scope.injuryReplayPlayback = false;
  watch();
  assert.equal(context.paused, true);
  context.physicsPaused = false;
  context.syncInjuryPause();
  assert.equal(context.paused, false);
  assert.equal(context.skipInjuryReviewExposure({ simulationTimeS: 90 }), false);
  assert.equal(context.patientClockS, 90);
  context.skipInjuryReviewExposure({ simulationTimeS: 91 });
  assert.equal(context.patientClockS, 90);
});


test('speed slider sends the full slow-motion to fast-forward range only during playback', () => {
  const { scope, listeners, calls } = createReplayInterface();
  const speedSlider = { valueAsNumber: 0, classList: { contains: name => name === 'injury-native-replay-speed' } };
  const before = calls.length;
  listeners.get('input')({ target: speedSlider });
  assert.equal(calls.length, before);
  listeners.get('replayStateChanged')(null, { state: 'playback', speed: 1 });
  for (const [index, speed] of [[0, .001], [9, .5], [11, 1], [15, 8]]) {
    speedSlider.valueAsNumber = index;
    listeners.get('input')({ target: speedSlider });
    assert.equal(scope.injuryReplay.speed, speed);
    assert.ok(calls.at(-1).endsWith('.command("speed",' + speed + ')'));
  }
  speedSlider.valueAsNumber = NaN;
  const count = calls.length;
  listeners.get('input')({ target: speedSlider });
  assert.equal(calls.length, count);
});

test('native speed changes synchronize the speed slider', () => {
  const { scope, listeners } = createReplayInterface();
  listeners.get('replayStateChanged')(null, { state: 'playback', speed: .125 });
  assert.equal(scope.injuryReplay.speedSlider, 7);
  listeners.get('replayStateChanged')(null, { state: 'playback', speed: 8 });
  assert.equal(scope.injuryReplay.speedSlider, 15);
});

test('scene time advances the patient with no vehicle updates and skips time spent reviewing or paused', () => {
  const elapsed = [];
  const context = {
    currentVehId: 7,
    scope: {injuryReviewPaused: false, $watchGroup() {}, $on() {}},
    simPaused: false,
    cipReplaying: false,
    patientClockS: 100,
    exposureHandler: (_, packet) => elapsed.push(packet.sceneElapsedS)
  };
  vm.runInNewContext(readFileSync(join(__dirname, '../src/review-integration.js'), 'utf8'), context);
  const tick = (clock, incidentId = 1, vehicleId = 7) =>
    context.tickSceneExposure({active: true, crash: true, incidentId, vehicleId, clock});

  tick(10);
  tick(10.25);
  tick(10.5);
  tick(11);
  context.scope.injuryReviewPaused = true;
  tick(40);
  assert.equal(context.patientClockS, null);
  context.scope.injuryReviewPaused = false;
  tick(41);
  tick(41.5);
  tick(50, 2);
  tick(50.5, 2);
  tick(100, 2, 10);
  assert.deepEqual(elapsed, [.5, .5, .5, .5]);
});
