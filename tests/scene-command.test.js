const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

function mount() {
  const events = new Map();
  const calls = [];
  const scope = {
    response: { active: true, incidentId: 12, scene: { view: 'driver' }, settings: {} },
    $on: (name, listener) => events.set(name, listener),
    $watch() {},
    emsClose() {},
    emsOpen() {},
    emsDispatch: () => calls.push({ action: 'dispatch' })
  };
  const timeout = callback => ({ callback });
  timeout.cancel = () => {};
  runInNewContext(readFileSync(require.resolve('../src/scene-command.js'), 'utf8'), {
    scope,
    ems: { options: { dispatchDesk: true } },
    emsSpeed: 0,
    staleInstance: () => false,
    emsCommand: (name, data) => calls.push({ name, ...data }),
    portalRoot: { querySelector: () => null },
    appRootEl: { classList: { toggle() {}, remove() {} } },
    window: { requestAnimationFrame: () => 1, cancelAnimationFrame() {} },
    document: { addEventListener() {}, removeEventListener() {} },
    $timeout: timeout
  });
  return {
    scope, calls,
    publish() { events.get('CrashEmergencyResponse')(null, scope.response); },
    result(result, changes = {}) {
      const last = calls.at(-1);
      events.get('CrashSceneCommandResult')(null, {
        incidentId: last.incidentId, requestId: last.requestId, result, ...changes
      });
    }
  };
}

test('dispatch opens the aerial view, requests the incident map and sends placement and ground commands', () => {
  const { scope, calls, publish, result } = mount();
  scope.response.active = false;
  scope.openDispatchDesk();
  scope.dispatchSceneUnits();
  assert.equal(calls.at(-1).action, 'dispatch');
  scope.response.active = true;
  publish();
  scope.setSceneView('overhead');
  assert.equal(calls.at(-1).name, 'commandSceneFromHud');
  assert.equal(calls.at(-1).view, 'overhead');
  result(true, { incidentId: 99 });
  assert.equal(scope.sceneCommand.mode, 'dispatch');
  assert.equal(scope.sceneCommand.pending, true);
  result(true);
  assert.equal(scope.sceneCommand.mode, 'scene');
  assert.equal(calls.at(-1).action, 'map');
  result({ roads: [], range: 84 });
  scope.selectSceneEquipment('barrier');
  scope.sceneMapClick({ currentTarget: { getBoundingClientRect: () => ({ width: 168, height: 168, top: 0, left: 0 }) },
    clientX: 101, clientY: 65 });
  scope.placeSceneEquipment();
  const placement = calls.at(-1);
  assert.equal(placement.kind, 'barrier');
  assert.equal(placement.x, 17);
  assert.equal(placement.y, 19);
  result(true);
  scope.setSceneView('ground');
  assert.equal(calls.at(-1).view, 'ground');
  result(true);
  scope.runSceneTool('extricate');
  result('Stabilize the vehicle first.');
  assert.equal(scope.sceneCommand.error, 'Stabilize the vehicle first.');
  scope.setSceneView('driver');
  result(true);
  assert.equal(scope.sceneCommand.mode, '');
  publish();
  assert.equal(scope.sceneCommand.mode, '', 'Returning to the driver dismisses this incident’s dispatch popup');
});
