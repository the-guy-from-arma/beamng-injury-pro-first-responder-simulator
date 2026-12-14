const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

function audioInterface(thunderLink = true, requireGesture = false, emsClips = [], preferences = {}, installedRecordings) {
  const listeners = new Map();
  const sounds = [];
  const nativeCalls = [];
  let updateFatality, finishRecordingLookup, expireRecordingLookup;
  const scope = {
    response: { active: true, incidentId: 1, settings: {}, units: {} },
    $on: (name, fn) => listeners.set(name, fn),
    $evalAsync: fn => fn && fn(),
    $watch() {},
    $watchGroup: (_, fn) => { updateFatality = fn; }
  };
  const code = readFileSync(require.resolve('../src/ems-audio.js'), 'utf8')
    .replace('__HAS_THUNDERLINK__', String(thunderLink)).replace('__HAS_SCENE_VOICE__', 'true')
    .replace('__THUNDERLINK_EMS_CLIPS__', JSON.stringify(emsClips));
  runInNewContext(code, {
    scope,
    injuryEffectsStorage: {},
    injuryEffectsApi: {
      readPreference: (_, key, fallback) => preferences[key] ?? fallback,
      savePreference: (_, key, value) => { preferences[key] = value; }
    },
    staleInstance: () => false,
    stopRingingTone() {},
    window: { bngApi: {
      engineLua(command, callback) {
        nativeCalls.push(command);
        if (command.includes('FS:fileExists')) {
          if (installedRecordings) finishRecordingLookup = () => callback(installedRecordings);
          else callback([]);
        } else if (callback) callback(command.includes('crashSceneRadio.play')?{ok:true,duration:2}:true);
      }
    } },
    gameMasterVolume: 1,
    setTimeout: (callback, delay) => {
      if (delay === 2000) expireRecordingLookup = callback;
      return 1;
    },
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
  return { scope, sounds, send, fatality, updateFatality, nativeCalls, finishRecordingLookup, expireRecordingLookup,
    responseChanged:()=>listeners.get('CrashEmergencyResponse')() };
}

test('independent turnout calls play the corresponding ThunderLink recording', () => {
  const { scope, sounds, send } = audioInterface();
  const units = ['engine', 'police', 'ladder', 'ems'];
  for (const unit of units) send(unit, 'responding', 'scene_' + unit + '_responding');
  assert.equal(sounds.length, 1);

  const calls = ['engine', 'police', 'ladder', 'medic'];
  calls.forEach((call, index) => {
    assert.equal(sounds.length, index + 1);
    assert.equal(sounds[index].filename, 'thunderlink_' + call + '_turnout.wav');
    assert.equal(scope.radioNow, units[index] + ' responding');
    sounds[index].onended();
  });
  assert.equal(sounds.length, 4);
});

test('EMS-only dispatch uses local ThunderLink callouts when available', () => {
  const calls = [
    ['dispatch_ems_collision', 'thunderlink_ems_injured_civilian', 'thunderlink_crash_one'],
    ['dispatch_ems_assistance', 'thunderlink_ems_medical_emergency', 'thunderlink_medical_request']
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

test('the en route preview uses the same ThunderLink clip as Medic 1 turnout', () => {
  const { scope, sounds, send } = audioInterface();
  scope.previewEmsAudio('ems_responding');
  assert.equal(sounds[0].filename, 'thunderlink_medic_turnout.wav');
  sounds[0].onended();
  send('ems', 'responding', 'scene_medic_responding');
  assert.equal(sounds[1].filename, sounds[0].filename);
});

test('generated turnout remains available for an installation without ThunderLink recordings', () => {
  const { scope, sounds, send } = audioInterface(false);
  send('engine', 'responding', 'scene_engine_responding');
  assert.equal(sounds.length, 0);
  scope.emsAudio.sceneVoice = true;
  send('engine', 'responding', 'scene_engine_responding');
  assert.equal(sounds[0].filename, 'scene_engine_responding.wav');
});

test('a UI built without recordings discovers existing ThunderLink files and keeps the first call', () => {
  const clips = ['thunderlink_medic_turnout', 'thunderlink_ems_injured_civilian'];
  const { scope, sounds, fatality: dispatch, finishRecordingLookup, nativeCalls } = audioInterface(false, false, [], {}, clips);
  dispatch('dispatch_ems_collision');
  assert.equal(sounds.length, 0);
  assert.match(nativeCalls[0], /FS:fileExists\("\/ui\/modules\/apps\/CrashInjuryPro\/audio\/dispatch\/"/);
  finishRecordingLookup();
  assert.equal(scope.emsAudio.hasThunderLink, true);
  assert.equal(sounds[0].filename, 'ems_dispatch_tones.wav');
  sounds[0].onended();
  assert.equal(sounds[1].filename, 'thunderlink_ems_injured_civilian.wav');
  sounds[1].onended();
  scope.previewEmsAudio('ems_responding');
  assert.equal(sounds[2].filename, 'thunderlink_medic_turnout.wav');
});

test('late recording discovery enables the original voice without replaying an earlier call', () => {
  const { scope, sounds, send, finishRecordingLookup, expireRecordingLookup } = audioInterface(false, false, [], {}, ['thunderlink_medic_turnout']);
  send('ems', 'responding');
  expireRecordingLookup();
  assert.equal(sounds.length, 0);
  finishRecordingLookup();
  assert.equal(scope.emsAudio.hasThunderLink, true);
  assert.equal(sounds.length, 0);
  send('ems', 'responding');
  assert.equal(sounds[0].filename, 'thunderlink_medic_turnout.wav');
});

test('ThunderLink mode keeps unmatched assessment dialogue out of the audio queue', () => {
  const { scope, sounds, fatality } = audioInterface();
  scope.emsAudio.sceneVoice = true;
  fatality('assessment_detail', 'scene_assess_started');
  assert.equal(sounds.length, 0);
});

test('the radio rename retains user settings and saves them under the new name', () => {
  const key = 'beamngInjuryEffects.emsAudio.v1';
  const settings = { [key]: { blueLine: false, volume: 25 } };
  const { scope, sounds, send } = audioInterface(true, false, [], settings);
  assert.equal(scope.emsAudio.thunderLink, false);
  assert.equal(scope.emsAudio.volume, 25);
  send('ems', 'responding', 'scene_medic_responding');
  assert.equal(sounds.length, 0);
  scope.emsAudio.thunderLink = true;
  scope.saveEmsAudio();
  assert.equal(settings[key].thunderLink, true);
  assert.equal(settings[key].blueLine, undefined);
  send('ems', 'responding', 'scene_medic_responding');
  assert.equal(sounds[0].filename, 'thunderlink_medic_turnout.wav');
});

test('DOA and medic assessment share one recorded fatality call', () => {
  const { sounds, fatality } = audioInterface();
  fatality('doa', 'scene_doa');
  assert.equal(sounds[0].filename, 'thunderlink_fatality_confirmed.wav');
  sounds[0].onended();
  fatality('assessed_fatality', 'scene_assess_deceased');
  assert.equal(sounds.length, 1, 'Duplicate fatality status does not replay the recording');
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

test('arrival does not cut off a turnout recording or discard queued human voices',()=>{const a=audioInterface();a.send('engine','responding');a.send('ems','responding');a.scope.response.units.engine.status='on_scene';a.scope.response.units.ems.status='on_scene';a.responseChanged();assert.notEqual(a.sounds[0].paused,true);a.sounds[0].onended();assert.equal(a.sounds[1].filename,'thunderlink_medic_turnout.wav');});

test('CEF autoplay denial plays the same human recording through native audio',async()=>{const a=audioInterface(true,true);a.scope.previewEmsAudio('ems_responding');await Promise.resolve();await Promise.resolve();assert.ok(a.nativeCalls.some(c=>c.includes('crashSceneRadio.play("thunderlink_medic_turnout"')));assert.equal(a.scope.emsAudio.previewStatus,'Playing scanner sample…');});
