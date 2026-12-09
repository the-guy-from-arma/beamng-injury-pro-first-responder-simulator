const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

function audioInterface(blueLine = true) {
  const listeners = new Map();
  const sounds = [];
  const scope = {
    response: { active: true, incidentId: 1, settings: {}, units: {} },
    $on: (name, fn) => listeners.set(name, fn),
    $evalAsync: fn => fn && fn(),
    $watch() {},
    $watchGroup() {}
  };
  const code = readFileSync(require.resolve('../src/ems-audio.js'), 'utf8')
    .replace('__HAS_BLUELINE__', String(blueLine)).replace('__HAS_SCENE_VOICE__', 'true');
  runInNewContext(code, {
    scope,
    injuryEffectsStorage: {},
    injuryEffectsApi: { readPreference: (_, key, fallback) => fallback },
    staleInstance: () => false,
    gameMasterVolume: 1,
    setTimeout: () => 1,
    clearTimeout() {},
    Audio: class {
      constructor(path) { this.filename = path.split('/').at(-1); sounds.push(this); }
      play() { this.onplaying(); return Promise.resolve(); }
      pause() {}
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
  return { scope, sounds, send, fatality };
}

test('all four en route calls play one original BlueLine file per unit', () => {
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
