const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

function audioInterface(blueLine = true, requireGesture = false, emsClips = []) {
  const listeners = new Map();
  const sounds = [];
  const nativeCalls = [];
  let updateFatality;
  const scope = {
    response: { active: true, incidentId: 1, settings: {}, units: {} },
    $on: (name, fn) => listeners.set(name, fn),
    $evalAsync: fn => fn && fn(),
    $watch() {},
    $watchGroup: (_, fn) => { updateFatality = fn; }
  };
  const code = readFileSync(require.resolve('../src/ems-audio.js'), 'utf8')
    .replace('__HAS_BLUELINE__', String(blueLine)).replace('__HAS_SCENE_VOICE__', 'true')
    .replace('__BLUELINE_EMS_CLIPS__', JSON.stringify(emsClips));
  runInNewContext(code, {
    scope,
    injuryEffectsStorage: {},
    injuryEffectsApi: { readPreference: (_, key, fallback) => fallback },
    staleInstance: () => false,
    stopRingingTone() {},
    window: { bngApi: {
      engineLua(command, callback) {
        nativeCalls.push(command);
        if (callback) callback(true);
      }
    } },
    gameMasterVolume: 1,
    setTimeout: () => 1,
    clearTimeout() {},
    Audio: class {
      constructor(path) { this.filename = path.split('/').at(-1); sounds.push(this); }
      play() {
        if (requireGesture) return Promise.reject({ name: 'NotAllowedError' });
        this.onplaying();
        return Promise.resolve();
      }
      pause() { this.paused = true; }
    }
  });
  function send(unit, stage, voice) {
    scope.response.units[unit] = { status: stage === 'responding' ? 'responding' : 'on_scene' };
    listeners.get('CrashEmergencyRadio')(null, {
      incidentId: 1, clip: unit + '_' + stage, voice, text: unit + ' ' + stage
    });
  }
  function fatality(clip, voice) {
    listeners.get('CrashEmergencyRadio')(null, { incidentId: 1, clip, voice, text: 'Fatal outcome' });
  }
  return { scope, sounds, send, fatality, updateFatality, nativeCalls };
}

test('independent turnout calls use the corresponding original BlueLine recording', () => {
  const { scope, sounds, send } = audioInterface();
  const units = ['engine', 'police', 'ladder', 'ems'];
  for (const unit of units) send(unit, 'responding', 'scene_' + unit + '_responding');
  assert.equal(sounds.length, 1);

  const calls = ['engine', 'police', 'ladder', 'medic'];
  calls.forEach((call, index) => {
    assert.equal(sounds.length, index + 1);
    assert.equal(sounds[index].filename, 'blueline_' + call + '_turnout.wav');
    assert.equal(scope.blueLineNow, units[index] + ' responding');
    sounds[index].onended();
  });
  assert.equal(sounds.length, 4);
});

test('EMS-only dispatch uses local BlueLine callouts when available', () => {
  const calls = [
    ['dispatch_ems_collision', 'blueline_ems_injured_civilian', 'blueline_crash_one'],
    ['dispatch_ems_assistance', 'blueline_ems_medical_emergency', 'blueline_medical_request']
  ];
  for (const [event, recording, fallback] of calls) {
    for (const clips of [[recording], []]) {
      const { sounds, fatality: play } = audioInterface(true, false, clips);
      play(event);
      assert.equal(sounds[0].filename, 'ems_dispatch_tones.wav');
      sounds[0].onended();
      assert.equal(sounds[1].filename, (clips[0] || fallback) + '.wav');
      sounds[1].onended();
      assert.equal(sounds.length, 2);
    }
  }
});

test('the en route preview uses the same BlueLine clip as Medic 1 turnout', () => {
  const { scope, sounds, send } = audioInterface();
  scope.previewEmsAudio('ems_responding');
  assert.equal(sounds[0].filename, 'blueline_medic_turnout.wav');
  sounds[0].onended();
  send('ems', 'responding', 'scene_medic_responding');
  assert.equal(sounds[1].filename, sounds[0].filename);
});

test('generated turnout remains available for an installation without BlueLine', () => {
  const { scope, sounds, send } = audioInterface(false);
  send('engine', 'responding', 'scene_engine_responding');
  assert.equal(sounds.length, 0);
  scope.emsAudio.sceneVoice = true;
  send('engine', 'responding', 'scene_engine_responding');
  assert.equal(sounds[0].filename, 'scene_engine_responding.wav');
});

test('BlueLine mode keeps unmatched assessment dialogue out of the audio queue', () => {
  const { scope, sounds, fatality } = audioInterface();
  scope.emsAudio.sceneVoice = true;
  fatality('assessment_detail', 'scene_assess_started');
  assert.equal(sounds.length, 0);
});

test('DOA and the medic assessment select the recorded fatality call', () => {
  const { sounds, fatality } = audioInterface();
  fatality('doa', 'scene_doa');
  assert.equal(sounds[0].filename, 'blueline_fatality_confirmed.wav');
  sounds[0].onended();
  fatality('assessed_fatality', 'scene_assess_deceased');
  assert.equal(sounds[1].filename, 'blueline_fatality_confirmed.wav');
});

test('the fatality display and death tone follow the same cockpit and review state', () => {
  const { scope, sounds, updateFatality } = audioInterface();
  Object.assign(scope, { deathFadeActive: true, realisticMode: true, injuryDriverView: false });
  updateFatality();
  assert.equal(scope.injuryFatalityVisible(), false);
  assert.equal(sounds.length, 0);
  scope.injuryDriverView = true;
  updateFatality();
  assert.equal(scope.injuryFatalityVisible(), true);
  assert.equal(sounds[0].filename, 'ems_death_tone.wav');
  scope.injuryReplayPlayback = true;
  updateFatality();
  assert.equal(scope.injuryFatalityVisible(), false);
  assert.equal(sounds[0].paused, true);
  scope.injuryReplayPlayback = false;
  scope.sceneCommand = { mode: 'overhead' };
  updateFatality();
  assert.equal(scope.injuryFatalityVisible(), false);
  scope.sceneCommand.mode = null;
  updateFatality();
  assert.equal(scope.injuryFatalityVisible(), true);
  assert.equal(sounds.length, 1);
  scope.deathScreenDismissed = true;
  scope.injuryDriverView = false;
  assert.equal(scope.injuryFatalityVisible(), true);
  scope.ems = { open: true };
  assert.equal(scope.injuryFatalityVisible(), false);
  scope.ems.open = false;
  scope.fullscreen = true;
  assert.equal(scope.injuryFatalityVisible(), false);
  scope.fullscreen = false;
  assert.equal(scope.injuryFatalityVisible(), true);
  scope.deathFadeActive = false;
  updateFatality();
  assert.equal(scope.injuryFatalityVisible(), false);
});

test('a cockpit fatality plays a native tone when the HUD lacks a browser gesture', async () => {
  const { scope, updateFatality, nativeCalls } = audioInterface(true, true);
  Object.assign(scope, { deathFadeActive: true, realisticMode: true, injuryDriverView: true });
  updateFatality();
  await Promise.resolve();
  assert.match(nativeCalls[0], /\.playFatalityTone\(0\.65\)$/);
  scope.injuryReplayPlayback = true;
  updateFatality();
  assert.match(nativeCalls[1], /\.stopFatalityTone\(\)/);
});
