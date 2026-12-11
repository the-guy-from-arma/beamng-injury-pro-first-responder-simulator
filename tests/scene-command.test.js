const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

function mount() {
  const events = new Map();
  const listeners = new Map();
  const calls = [];
  const dispatchCallbacks = [];
  const frames = new Map();
  const ems = { options: { dispatchDesk: true }, open: false };
  let nextFrame = 0;
  let focused;
  const buttons = ['Grab', 'Cone'].map(label => ({
    getClientRects: () => [true],
    focus() { focused = label; },
    click: () => calls.push({ name: 'click', label })
  }));
  const panel = { querySelectorAll: () => buttons, getBoundingClientRect: () => ({ left: 780 }) };
  const world = {
    clientWidth: 1280, clientHeight: 720, style: { setProperty() {} },
    closest: name => name === '.injury-gm-world' ? world : null,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 })
  };
  const scope = {
    response: { active: true, incidentId: 12, scene: { view: 'driver' }, settings: {} },
    $on: (name, listener) => events.set(name, listener),
    $applyAsync: callback => callback && callback(),
    $watch() {},
    emsClose() { ems.open = false; },
    emsOpen() { ems.open = true; },
    emsDispatch: () => calls.push({ action: 'dispatch' })
  };
  const timeout = callback => ({ callback });
  timeout.cancel = () => {};
  const source = ['scene-command.js', 'scene-controller.js'].map(file => readFileSync(
    require.resolve('../src/' + file), 'utf8')).join('\n');
  runInNewContext(source, {
    scope,
    ems,
    emsSpeed: 0,
    staleInstance: () => false,
    emsCommand: (name, data, callback) => {
      calls.push({ name, ...data });
      if (name === 'dispatch') dispatchCallbacks.push(callback);
    },
    portalRoot: { querySelector: name => name === '.injury-command' ? panel : name === '.injury-gm-world' ? world : null },
    appRootEl: { classList: { toggle() {}, remove() {} } },
    window: {
      requestAnimationFrame(callback) { frames.set(++nextFrame, callback); return nextFrame; },
      cancelAnimationFrame(id) { frames.delete(id); },
      addEventListener() {}, removeEventListener() {}
    },
    document: { addEventListener(name, listener) { listeners.set(name, listener); }, removeEventListener() {} },
    $timeout: timeout
  });
  return {
    scope, calls, ems,
    completeDispatch(value) { dispatchCallbacks.shift()(value); },
    publish() { events.get('CrashEmergencyResponse')(null, scope.response); },
    get focus() { return focused; },
    pulse(control, value, devName = 'xinput0') { events.get('RawInputChanged')(null, {devName, control, value}); },
    wheel(deltaY, modifiers = {}) {
      listeners.get('wheel')({type: 'wheel', deltaY, target: world, clientX: 640, clientY: 360, preventDefault() {}, ...modifiers});
    },
    drag(button, dx, dy, ending = 'pointerup') {
      const base = {button, pointerId: 1, target: world, preventDefault() {}};
      listeners.get('pointerdown')({...base, type: 'pointerdown', clientX: 640, clientY: 360});
      listeners.get('pointermove')({...base, type: 'pointermove', clientX: 640 + dx, clientY: 360 + dy});
      listeners.get(ending)({...base, type: ending, clientX: 640 + dx, clientY: 360 + dy});
    },
    menu(open) { events.get('CrashSceneGameMenu')(null, open); },
    frame(timestamp) {
      const active = [...frames.values()];
      frames.clear();
      active.forEach(callback => callback(timestamp));
    },
    result(result, changes = {}) {
      const last = calls.at(-1);
      events.get('CrashSceneCommandResult')(null, {
        incidentId: last.incidentId, requestId: last.requestId, result, ...changes
      });
    }
  };
}

test('Dispatch Center sends selected units and Game Master sends placement and ground commands', () => {
  const { scope, calls, publish, result } = mount();
  scope.response.active = false;
  scope.openDispatchDesk();
  scope.toggleDispatchUnit('ladder');
  scope.dispatchSceneUnits();
  assert.equal(calls.at(-1).name, 'dispatch');
  assert.equal(calls.at(-1).units.join(','), 'police,engine,ems');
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
  assert.deepEqual([calls.at(-1).zoom, calls.at(-1).tilt, calls.at(-1).elevation], [8, 78, 0]);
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

test('a fatal response keeps Medic 1 assigned and routes Game Master back to dispatch', () => {
  const { scope, pulse, calls } = mount();
  scope.injuryFatalityLocked = () => true;
  scope.injuryFatalityVisible = () => !scope.sceneCommand.mode;
  pulse('btn_y', 1);
  assert.equal(scope.sceneCommand.mode, 'dispatch');
  for (const unit of ['police', 'engine', 'ladder', 'ems']) scope.toggleDispatchUnit(unit);
  assert.deepEqual(Array.from(scope.pendingDispatchUnits()), ['ems']);
  scope.closeSceneCommand();
  assert.equal(scope.injuryFatalityVisible(), true);
  scope.sceneCommand.mode = 'scene';
  scope.response.scene.view = 'overhead';
  scope.closeSceneCommand();
  assert.equal(scope.sceneCommand.mode, 'dispatch');
  assert.equal(scope.response.scene.view, 'overhead');
  scope.dispatchSceneUnits();
  assert.deepEqual(Array.from(calls.at(-1).units), ['ems']);
});

test('the dispatch desk separates available and assigned units and locks an in-flight request', () => {
  const { scope, calls, publish, completeDispatch } = mount();
  scope.response.units = {
    police: {status: 'available'}, engine: {status: 'on_scene'}, ladder: {status: 'unavailable'},
    ems: {status: 'available'}, coroner: {status: 'locked'}, tow: {status: 'responding'}
  };
  scope.response.patients = {
    driver: {injured: true}, frontRight: {injured: true, dead: true}, rearLeft: {injured: false}
  };
  publish();
  assert.equal(scope.sceneCommand.injuredCount, 1);
  assert.equal(scope.sceneCommand.deceasedCount, 1);
  assert.equal(scope.dispatchAvailableUnits().join(','), 'police,ems');
  assert.equal(scope.dispatchAssignedUnits().join(','), 'engine,ladder,tow');
  scope.toggleDispatchUnit('coroner');
  assert.equal(scope.pendingDispatchUnits().join(','), 'police,ems');
  scope.dispatchSceneUnits();
  scope.dispatchSceneUnits();
  assert.equal(calls.filter(call => call.name === 'dispatch').length, 1);
  assert.equal(scope.sceneCommand.dispatching, true);
  completeDispatch(false);
  assert.match(scope.sceneCommand.error, /could not assign/);
  scope.response.units.coroner.status = 'available';
  scope.toggleDispatchUnit('coroner');
  scope.dispatchSceneUnits();
  assert.equal(calls.at(-1).units.join(','), 'police,ems,coroner');
  completeDispatch(true);
  assert.equal(scope.sceneCommand.dispatching, false);
  assert.equal(scope.sceneCommand.error, '');
});

test('fatal dispatch allows an individually selected county medic instead of adding the local medic', () => {
  const { scope, calls, publish } = mount();
  scope.injuryFatalityLocked = () => true;
  scope.response.unitRoster = [
    {key: 'ems', label: 'Medic 1', role: 'ems'},
    {key: 'ems2', label: 'Medic 2', role: 'ems'},
    {key: 'countyEms', label: 'County Medic 3', role: 'ems', department: 'County EMS', travel: 45}
  ];
  scope.response.units = {
    ems: {status: 'available'}, ems2: {status: 'available'}, countyEms: {status: 'available'}
  };
  publish();
  assert.deepEqual(Array.from(scope.dispatchAvailableUnits('local')), ['ems', 'ems2']);
  assert.deepEqual(Array.from(scope.dispatchAvailableUnits('mutual')), ['countyEms']);
  scope.openDispatchDesk();
  scope.toggleDispatchUnit('ems');
  scope.toggleDispatchUnit('countyEms');
  scope.dispatchSceneUnits();
  assert.deepEqual(Array.from(calls.at(-1).units), ['countyEms']);
});

test('dispatch opens in driver view and preserves selections across departments and views', () => {
  const {scope, ems, publish, calls} = mount();
  scope.response.unitRoster = [
    {key: 'ems', role: 'ems'}, {key: 'ems2', role: 'ems'}, {key: 'ems3', role: 'ems'},
    {key: 'countyEms', role: 'ems', department: 'County EMS'},
    {key: 'statePolice', role: 'police', department: 'State Patrol'}
  ];
  publish();
  ems.open = true;
  scope.openDispatchDesk();
  assert.equal(scope.dispatchDeskVisible(), true);
  assert.equal(ems.open, false);
  assert.deepEqual(Array.from(scope.dispatchDepartments('mutual')), ['County EMS', 'State Patrol']);
  scope.selectDispatchDepartment('City EMS');
  scope.sceneCommand.dispatchGroup = 'mutual';
  scope.selectDispatchDepartment('County EMS');
  scope.selectDispatchDepartment('State Patrol');
  scope.dispatchSceneUnits();
  assert.deepEqual(Array.from(calls.at(-1).units), ['ems','ems2','ems3','countyEms','statePolice']);
  scope.closeSceneCommand();
  assert.equal(ems.open, true);
  assert.equal(scope.sceneCommand.mode, '');
  assert.equal(scope.response.scene.view, 'driver');
});

test('an impact opens Game Master immediately without sending a dispatch request', () => {
  const { scope, calls, publish, result } = mount();
  scope.openDispatchDesk();
  scope.response.crash = true;
  scope.response.dispatched = false;
  scope.response.scene.view = 'overhead';
  publish();
  assert.equal(scope.sceneCommand.mode, 'scene');
  assert.equal(calls.at(-1).action, 'map');
  assert.ok(calls.every(call => call.name !== 'dispatch'));
  result({roads: [], range: 84});
  scope.openDispatchDesk();
  publish();
  assert.equal(scope.sceneCommand.mode, 'dispatch');
  scope.openGameMaster();
  assert.equal(scope.sceneCommand.mode, 'scene');
});

test('Game Master opens from a desk without an incident and Top down resets only camera tilt', () => {
  const { scope, calls, publish, result } = mount();
  scope.response.active = false;
  scope.openDispatchDesk();
  scope.openGameMaster();
  assert.equal(calls.at(-1).name, 'openGameMaster');
  scope.response.active = true;
  scope.response.scene = {view: 'overhead', camera: {x: 5, y: 7, heading: 35, tilt: 20, zoom: 64}};
  publish();
  assert.equal(scope.sceneCommand.mode, 'scene');
  result({roads: [], range: 84});
  scope.sceneTopDown();
  assert.equal(calls.at(-1).tilt, 0);
  assert.equal(calls.at(-1).heading, 35);
});

test('the mini-menu toggle opens Game Master and restores the same incident and camera framing', () => {
  const { scope, calls, publish, result } = mount();
  scope.response.active = false;
  scope.toggleGameMasterView();
  assert.equal(calls.at(-1).name, 'openGameMaster');

  const gear = [{id: 4, kind: 'cone'}];
  scope.response.active = true;
  scope.response.scene = {view: 'overhead', props: gear, camera: {x: 6, y: -8, heading: 45, tilt: 12, zoom: 18}};
  publish();
  result({roads: [], range: 84});
  scope.toggleGameMasterView();
  assert.equal(calls.at(-1).view, 'driver');
  scope.response.scene.view = 'driver';
  result(true);
  assert.equal(scope.sceneCommand.mode, '');

  scope.toggleGameMasterView();
  const next = calls.at(-1);
  assert.equal(next.view, 'overhead');
  assert.equal(next.incidentId, 12);
  assert.deepEqual([next.x, next.y, next.heading, next.tilt, next.zoom], [6, -8, 45, 12, 18]);
  scope.response.scene.view = 'overhead';
  result(true);
  assert.equal(scope.sceneCommand.mode, 'scene');
  assert.equal(scope.response.scene.props, gear);
  assert.ok(calls.every(call => call.name !== 'dispatch' && call.name !== 'resetForVehicle'));
});

test('Xbox sticks have a deadzone and stop without drift while buttons navigate and place equipment', () => {
  const app = mount();
  const { scope, calls, publish, result, pulse, frame } = app;
  scope.response.crash = true;
  scope.response.scene.view = 'overhead';
  publish();
  result({roads: [], range: 84});
  calls.length = 0;
  pulse('thumbrx', .55);
  pulse('thumbry', .50);
  pulse('thumbrx', .8, 'keyboard0');
  frame(100);
  assert.equal(calls.length, 0);

  pulse('thumbrx', .8);
  frame(140);
  const view = calls.find(call => call.action === 'view');
  assert.equal(view.name, 'commandScene');
  assert.ok(view.heading > 180);
  pulse('thumbrx', .52);
  calls.length = 0;
  frame(175);
  assert.equal(calls.length, 0);

  pulse('dpov', 1);
  assert.equal(app.focus, 'Grab');
  pulse('dpov', 1);
  assert.equal(app.focus, 'Grab');
  pulse('dpov', 0);
  pulse('dpov', 1);
  assert.equal(app.focus, 'Cone');
  pulse('btn_a', 1);
  frame(210);
  assert.deepEqual(calls.at(-1), { name: 'click', label: 'Cone' });
  scope.selectSceneEquipment('cone');
  pulse('btn_x', 1);
  const placement = calls.at(-1);
  assert.equal(placement.action, 'drop');
  assert.equal(placement.kind, 'cone');
  assert.equal(placement.sx, .5);
  assert.equal(placement.sy, .5);
  result(true);

  pulse('btn_y', 1);
  assert.equal(scope.sceneCommand.mode, 'dispatch');
  app.menu(true);
  pulse('btn_b', 1);
  assert.equal(scope.sceneCommand.mode, 'dispatch');
  app.menu(false);
  pulse('btn_b', 1);
  assert.equal(scope.sceneCommand.mode, 'scene');
});

test('Game Master left stick follows screen directions at north-up and after rotating', () => {
  const directions = [
    { control: 'thumblx', value: .8, screenX: 1, screenY: 0 },
    { control: 'thumblx', value: .2, screenX: -1, screenY: 0 },
    { control: 'thumbly', value: .8, screenX: 0, screenY: 1 },
    { control: 'thumbly', value: .2, screenX: 0, screenY: -1 }
  ];
  for (const heading of [0, 90, 225]) {
    for (const direction of directions) {
      const { scope, calls, publish, result, pulse, frame } = mount();
      scope.response.crash = true;
      scope.response.scene = {view: 'overhead', camera: {x: 0, y: 0, heading, tilt: 24, zoom: 72}};
      publish();
      result({roads: [], range: 84});
      pulse(direction.control, direction.value);
      frame(140);

      const { x, y } = calls.find(call => call.action === 'view');
      const yaw = heading * Math.PI / 180;
      const screenX = x * Math.cos(yaw) + y * Math.sin(yaw);
      const screenY = -x * Math.sin(yaw) + y * Math.cos(yaw);
      assert.equal(Math.abs(screenX) < 1e-8 ? 0 : Math.sign(screenX), direction.screenX);
      assert.equal(Math.abs(screenY) < 1e-8 ? 0 : Math.sign(screenY), direction.screenY);
    }
  }
});

test('Game Master preserves right-stick rotation and trigger zoom directions', () => {
  const { scope, calls, publish, result, pulse, frame } = mount();
  scope.response.crash = true;
  scope.response.scene = {view: 'overhead', camera: {x: 0, y: 0, heading: 0, tilt: 24, zoom: 72}};
  publish();
  result({roads: [], range: 84});

  pulse('thumbrx', .8);
  pulse('thumbry', .8);
  pulse('triggerr', .8);
  frame(140);

  const view = calls.find(call => call.action === 'view');
  assert.equal(view.x, 0);
  assert.equal(view.y, 0);
  assert.ok(view.heading > 180 && view.tilt < 24);
  assert.ok(view.zoom < 72);
});

test('wheel, trigger, and buttons reach the same close-up zoom limit', () => {
  const { scope, calls, publish, result, pulse, wheel, frame } = mount();
  scope.response.crash = true;
  scope.response.scene = {view: 'overhead', camera: {x: 0, y: 0, heading: 0, tilt: 0, zoom: 28}};
  publish();
  result({roads: [], range: 84});

  for (let i = 0; i < 50; i++) wheel(-120);
  assert.equal(calls.at(-1).zoom, .65);
  wheel(120);
  assert.equal(calls.at(-1).zoom, .65 * 1.1);

  scope.adjustSceneCamera('zoom', .8);
  assert.equal(calls.at(-1).zoom, .65);
  result(true);
  scope.adjustSceneCamera('zoom', 1.25);
  assert.equal(calls.at(-1).zoom, .65 * 1.25);
  result(true);

  pulse('triggerr', 1);
  for (let i = 0; i < 20; i++) frame(100 + i * 32);
  assert.equal(scope.sceneCommand.zoom, .65);
  assert.equal(calls.findLast(call => call.action === 'view').zoom, .65);
  pulse('triggerr', 0);
});

test('mouse and controller can pan past the incident, orbit past the horizon, and change height independently', () => {
  const { scope, calls, publish, result, drag, wheel, pulse, frame } = mount();
  scope.response.crash = true;
  scope.response.scene = {view: 'overhead', camera: {x: 54, y: 0, heading: 0, tilt: 0, zoom: 145}};
  publish();
  result({roads: [], range: 84});

  drag(1, -400, 350);
  assert.ok(calls.at(-1).x > 84 && calls.at(-1).y > 55);
  drag(2, 0, 540, 'lostpointercapture');
  assert.ok(scope.sceneCommand.tilt > 90);
  drag(2, 0, -780);
  assert.ok(calls.at(-1).tilt < 0);
  for (let i = 0; i < 28; i++) wheel(120);
  assert.equal(calls.at(-1).zoom, 1600);
  const heightBefore = calls.at(-1).elevation;
  wheel(-120, {ctrlKey: true});
  const mouseView = calls.at(-1);
  assert.ok(mouseView.elevation > heightBefore);
  assert.equal(mouseView.zoom, 1600);

  pulse('btn_back', 1);
  pulse('triggerr', 1);
  pulse('thumblx', 1);
  frame(140);
  const padView = calls.findLast(call => call.action === 'view');
  assert.ok(padView.x > mouseView.x && padView.elevation > mouseView.elevation);
  assert.equal(padView.zoom, mouseView.zoom);
  pulse('btn_back', 0);
  frame(180);
  assert.ok(calls.findLast(call => call.action === 'view').zoom < mouseView.zoom);

  scope.adjustSceneCamera('recenter');
  const recentered = calls.at(-1);
  assert.deepEqual([recentered.x, recentered.y, recentered.heading, recentered.tilt, recentered.zoom, recentered.elevation],
    [0, 0, 0, 0, 72, 0]);
});

test('the entity browser filters the native catalog and can duplicate a selected sign at its rotation', () => {
  const { scope, calls, publish, result, pulse } = mount();
  const stop = {key: 'stop_sign', label: 'Temporary stop sign', group: 'signs'};
  const cone = {key: 'cone', label: 'Traffic cone', group: 'markers'};
  scope.response.crash = true;
  scope.response.scene.view = 'overhead';
  publish();
  result({roads: [], range: 84, catalog: [stop, cone], capacity: 24});
  scope.toggleSceneCatalog();
  scope.sceneCommand.catalogGroup = 'signs';
  scope.sceneCommand.catalogQuery = '  STOP ';
  assert.deepEqual(scope.sceneCommand.catalog.filter(scope.sceneCatalogMatches), [stop]);
  assert.equal(scope.sceneCommand.capacity, 24);

  scope.selectSceneEquipment(stop.key);
  assert.equal(scope.sceneCommand.catalogOpen, false);
  assert.equal(scope.scenePlacementName(), stop.label);
  pulse('btn_x', 1);
  assert.equal(calls.at(-1).kind, stop.key);
  result(true);

  scope.selectSceneItem({id: 12, kind: stop.key, x: 7, y: 4, angle: 45});
  scope.duplicateSceneEquipment();
  pulse('btn_x', 0);
  pulse('btn_x', 1);
  assert.equal(calls.at(-1).action, 'drop');
  assert.equal(calls.at(-1).kind, stop.key);
  assert.equal(calls.at(-1).angle, 45);
  assert.equal(calls.at(-1).item, undefined);
  result(true);
  pulse('btn_b', 1);
  assert.equal(scope.sceneCommand.tool, 'grab');
  assert.equal(scope.sceneCommand.mode, 'scene');
});
