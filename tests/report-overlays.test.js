const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('full crash report hides the native map and closing it restores the map',()=>{
 const source=fs.readFileSync(require.resolve('../src/ems-integration.js'),'utf8'),commands=[];
 let predicate,changed;const scope={fullscreen:false,emsTreatmentVisible:()=>false,$watch(p,c){predicate=p;changed=c;}};
 const ems={historyOpen:false};
 vm.runInNewContext(source.slice(source.indexOf('      var treatmentMapHidden'),source.indexOf('      var menuCursorActive')),{scope,ems,portalRoot:{classList:{toggle(){}}},emsCommand:(name,hidden)=>commands.push({name,hidden})});
 changed(predicate());assert.equal(commands.length,0);
 scope.fullscreen=true;changed(predicate());assert.equal(commands.at(-1).hidden,true);
 changed(predicate());assert.equal(commands.length,1,'Repeated report updates do not duplicate occlusion commands');
 scope.fullscreen=false;changed(predicate());assert.equal(commands.at(-1).hidden,false);
 ems.historyOpen=true;changed(predicate());assert.equal(commands.at(-1).hidden,true);
 ems.historyOpen=false;scope.emsTreatmentVisible=()=>true;changed(predicate());assert.equal(commands.length,3,'Switching to treatment keeps the map hidden');
 scope.emsTreatmentVisible=()=>false;changed(predicate());assert.equal(commands.at(-1).hidden,false);
});

function reportEntry({state = 'idle', current = null, saved = [], fatal = false, unconscious = false, scene = false, recordKey, historyOpen = false, live = {}} = {}) {
  const calls = [];
  const scope = {
    hudState: state, fullscreen: false, realisticMode: true, deathFadeActive: fatal, unconsciousFadeActive: unconscious,
    response: {active: scene, crash: scene, recordKey, ...live}, ems: {historyOpen}, injuryReport: {tab: 'occupants'},
    selectInjuryReportTab(tab) { this.injuryReport.tab = tab; },
    openCrashHistory() { throw new Error('Full report tried to open Crash History'); },
    closeCrashHistory() { this.ems.historyOpen = false; }
  };
  const timeout = () => {};
  timeout.cancel = () => {};
  const source = ['report-saved-monitor.js', 'report-access.js'].map(name =>
    fs.readFileSync(require.resolve('../src/' + name), 'utf8')).join('\n');
  vm.runInNewContext(source, {
    scope, lastFullReport: current, sceneRecords: saved, pendingTimeouts: [], pendingSettleTimeout: null,
    window: {BeamNGHistoryViewer: require('../src/history-viewer.js'), BeamNGOtherVehicles: require('../src/report-other-vehicles.js')},
    injuryModules: {BeamNGClinicalVisuals: require('../src/clinical-visuals.js')},
    applyFullscreenDom: open => calls.push(['fullscreen', open]),
    enterReportState: () => { scope.hudState = 'report'; },
    flattenReportInjuries: () => [], landInjury() {}, paintReportFigures() {}, trackTimeout() {}, $timeout: timeout,
    reportVehicleId: () => 2
  });
  return {scope, calls};
}

test('Full report opens the newest saved incident inside Full report, without opening Crash History', () => {
  const latest = {
    key: 'latest', vehicle: 'Grand Marshal',
    occupants: [{key: 'driver', label: 'Driver'}, {key: 'rearRight', label: 'Rear right', restraint: 'Belted only',
      vitals: {time: 20, respiratory: 7, oxygen: 81}, readings: [{time: 10, respiratory: 15, oxygen: 92}],
      findings: [{title: 'Broken ribs', region: 'chest', ais: 3}]}],
    estimate: {shop: 3500, bills: [{label: 'Rear-right treatment', rows: [{label: 'Observation', billed: 300}]}]}
  };
  const saved = reportEntry({saved: [latest, {key: 'earlier'}]});
  saved.scope.openReport();
  assert.deepEqual(saved.calls, [['fullscreen', true]]);
  assert.equal(saved.scope.savedFullReport.record, latest);
  assert.equal(saved.scope.savedFullReport.model.seat.key, 'driver');
  const monitor = saved.scope.savedFullReport.monitor;
  assert.equal(monitor.seat.key, 'driver');
  assert.equal(monitor.current.pulse, null);
  assert.equal(monitor.current.hasTrend, false);
  saved.scope.selectSavedReportSeat('rearRight');
  assert.equal(saved.scope.savedFullReport.model.seat.vitals.respiratory, 7);
  assert.equal(monitor.seat.key, 'rearRight');
  assert.equal(monitor.seat.belted, true);
  assert.equal(monitor.seat.injuries[0].aisSeverity, 3);
  assert.equal(monitor.current.respiration, 7);
  assert.equal(monitor.current.hasTrend, true);
  assert.equal(monitor.current.plots.find(plot => plot.key === 'oxygen').count, 2);
  saved.scope.selectFullReportTab('medical');
  assert.equal(saved.scope.savedFullReport.model.pages[0].cards[0].title, 'Medical ledger');
  saved.scope.selectFullReportTab('repair');
  assert.equal(saved.scope.savedFullReport.model.pages[0].cards[0].title, 'Vehicle repair estimate');
  saved.scope.toggleFullscreen();
  assert.equal(saved.scope.savedFullReport, null);
  assert.deepEqual(saved.calls, [['fullscreen', true], ['fullscreen', false]]);
});

test('Full report shows an empty state if nothing was recorded and can reopen a matching saved incident', () => {
  const empty = reportEntry();
  empty.scope.openReport();
  assert.equal(empty.scope.fullscreen, true);
  assert.equal(empty.scope.injuryHasCurrentReport(), false);
  empty.scope.toggleFullscreen();
  assert.deepEqual(empty.calls, [['fullscreen', true], ['fullscreen', false]]);

  const pending = reportEntry({scene: true, saved: [{key: 'earlier'}]});
  pending.scope.openReport();
  assert.deepEqual(pending.calls, [['fullscreen', true]], 'An active crash must not fall back to an unrelated record');
  assert.equal(pending.scope.savedFullReport, null);

  const same = reportEntry({scene: true, recordKey: 'active', saved: [{key: 'different'}, {key: 'active'}]});
  same.scope.openReport();
  assert.equal(same.scope.savedFullReport.record.key, 'active');
});

test('opening Full report dismisses the archive and can show a specifically selected case', () => {
  const latest = { key: 'latest' };
  const selected = { key: 'selected', occupants: [{ key: 'driver', label: 'Driver' }] };
  const {scope, calls} = reportEntry({saved: [latest, selected], historyOpen: true});
  scope.openSavedFullReport(selected);
  assert.equal(scope.ems.historyOpen, false);
  assert.equal(scope.savedFullReport.record, selected);
  assert.equal(scope.savedFullReport.monitor.seats.length, 1);
  assert.deepEqual(calls, [['fullscreen', true]]);
  scope.toggleFullscreen();
  scope.ems.historyOpen = true;
  scope.openReport();
  assert.equal(scope.ems.historyOpen, false);
  assert.equal(scope.savedFullReport.record, latest);
});

test('the monitor switches to the matching incident when a report changes without closing', () => {
  const first = { occupants: [{ key: 'driver', label: 'Driver', dead: true, vitals: { pulse: 0 } }] };
  const second = { occupants: [{ key: 'driver', label: 'Driver', vitals: { pulse: 110 } }] };
  const {scope} = reportEntry();
  scope.openSavedFullReport(first);
  const [oldMonitor] = scope.reportMonitorViews();
  assert.equal(oldMonitor.current.pulse, 0);
  scope.openSavedFullReport(second);
  const [newMonitor] = scope.reportMonitorViews();
  assert.notEqual(newMonitor, oldMonitor);
  assert.equal(newMonitor.current.pulse, 110);
  assert.equal(newMonitor.seat, scope.savedFullReport.monitor.seats[0]);
});

test('Full report opens during intake or unconsciousness and closes independently of the gameplay state', () => {
  const {scope, calls} = reportEntry({state: 'notifying', current: {}, unconscious: true, saved: [{key: 'earlier'}]});
  scope.openReport('rearRight');
  assert.equal(scope.selectedReportSeat, 'rearRight');
  assert.equal(scope.hudState, 'report');
  assert.equal(scope.unconsciousFadeActive, true);
  scope.hudState = 'notifying';
  scope.toggleFullscreen();
  assert.deepEqual(calls, [['fullscreen', true], ['fullscreen', false]]);
});

test('postmortem report opens through the fatality button while the fatality remains active', () => {
  const {scope} = reportEntry({state: 'notifying', fatal: true, current: {}});
  scope.openDeathReport();
  assert.equal(scope.fullscreen, true);
  assert.equal(scope.viewingReportPostMortem, true);
  assert.equal(scope.deathFadeActive, true);
});

test('Full Report opens the secondary patient directly and keeps primary seats separate', () => {
  const passenger = {key: 'vehicle:15:rearRight', label: 'Rear right', otherVehicle: true, vehicleId: 15, vehicleLabel: 'Capsule'};
  const record = {key: 'multi', occupants: [{key: 'driver', label: 'Driver'}, passenger]};
  const {scope} = reportEntry({saved: [record]});
  scope.openReport(passenger.key);
  assert.equal(scope.savedFullReport.tab, 'otherVehicles');
  assert.equal(scope.reportOtherVehicles.patient.key, passenger.key);
  scope.selectFullReportTab('occupants');
  assert.equal(scope.savedFullReport.monitor.seats.length, 1);
  assert.equal(scope.savedFullReport.model.seat.key, 'driver');
  scope.selectFullReportTab('otherVehicles');
  assert.equal(scope.reportOtherVehicles.patient.key, passenger.key);
});

test('a live contact-only report opens even without player injuries and ignores unrelated incidents', () => {
  const live = {vehicleId: 2, incidentId: 5, vehicles: {15: {id: 15, label: 'Capsule'}}};
  const current = reportEntry({scene: true, live, saved: [{key: 'unrelated'}]}).scope;
  current.openReport();
  assert.equal(current.injuryHasCurrentReport(), true);
  assert.equal(current.savedFullReport, null);
  assert.equal(current.injuryReport.tab, 'otherVehicles');
  assert.equal(current.reportOtherVehicles.vehicle.label, 'Capsule');
  const unrelated = reportEntry({scene: true, live: {...live, vehicleId: 3}}).scope;
  unrelated.openReport();
  assert.equal(unrelated.injuryHasCurrentReport(), false);
  const primaryOnly = reportEntry({scene: true, live: {...live, vehicles: {2: {id: 2, primary: true}}}}).scope;
  primaryOnly.openReport();
  assert.equal(primaryOnly.injuryHasCurrentReport(), false);
});

test('the current report retains its matched archived secondary records after response clears', () => {
  const saved = [{key: 'earlier'}, {key: 'current', otherVehicles: [{id: 15, label: 'Capsule'}]}];
  const {scope} = reportEntry({current: {}, saved});
  scope.ems.activeRecordVehicle = 2;
  scope.ems.activeRecordKey = 'current';
  scope.openReport();
  scope.selectFullReportTab('otherVehicles');
  assert.equal(scope.reportOtherVehicles.vehicle.label, 'Capsule');
});

function otherDriverShortcut(atScene, driverFields = {}, aiTasks = {}) {
  const key = 'vehicle:15:driver';
  const patients = {
    'vehicle:15:rearRight': {key: 'vehicle:15:rearRight', label: 'Rear right', vehicleId: 15, otherVehicle: true},
    'vehicle:9:driver': {key: 'vehicle:9:driver', label: 'Driver', vehicleId: 9, otherVehicle: true},
    [key]: {key, label: 'Driver', vehicleId: 15, otherVehicle: true, ...driverFields}
  };
  const live = {vehicleId: 2, incidentId: 5, atScene, patients, aiTasks,
    vehicles: {2: {id: 2, label: 'Your vehicle'}, 9: {id: 9, label: 'Covet'}, 15: {id: 15, label: 'Capsule'}}};
  const {scope} = reportEntry({scene: true, live});
  scope.emsAvailablePatient = () => 'vehicle:15:rearRight';
  scope.emsSelectSeat = seat => { scope.ems.seat = seat; };
  const source = fs.readFileSync(require.resolve('../src/ems-integration.js'), 'utf8');
  const shortcutHandlers = source.slice(source.indexOf('      scope.emsOpen ='), source.indexOf('      scope.emsClearTraffic ='));
  vm.runInNewContext(shortcutHandlers, {scope, ems: scope.ems, careWorkspace: require('../src/care-workspace.js'),
    document: {activeElement: null}, $timeout() {}});
  scope.emsOpenOtherDriver(15);
  return {scope, key};
}

test('the other-driver shortcut opens that driver’s report before Medics arrive', () => {
  const {scope, key} = otherDriverShortcut(false);
  assert.equal(scope.fullscreen, true);
  assert.equal(scope.ems.open, false);
  assert.equal(scope.injuryReport.tab, 'otherVehicles');
  assert.equal(scope.reportOtherVehicles.vehicle.id, '15');
  assert.equal(scope.reportOtherVehicles.patient.key, key);
});

test('the other-driver shortcut treats the driver when available and views their report when treatment is locked', () => {
  const {scope, key} = otherDriverShortcut(true);
  assert.equal(scope.ems.open, true);
  assert.equal(scope.ems.seat, key);
  assert.equal(scope.fullscreen, false);

  for (const locked of [
    otherDriverShortcut(true, {state: 'handed_off'}),
    otherDriverShortcut(true, {}, {medic2: {key, medicName: 'Medic 2'}})
  ]) {
    assert.equal(locked.scope.ems.open, false);
    assert.equal(locked.scope.fullscreen, true);
    assert.equal(locked.scope.reportOtherVehicles.patient.key, key);
  }
});
