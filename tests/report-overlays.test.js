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

function reportEntry({state = 'idle', current = null, saved = [], fatal = false, unconscious = false, scene = false} = {}) {
  const calls = [];
  const scope = {
    hudState: state, fullscreen: false, realisticMode: true, deathFadeActive: fatal, unconsciousFadeActive: unconscious,
    response: {crash: scene},
    openCrashHistory(record) { calls.push(['history', record && record.key]); }
  };
  const timeout = () => {};
  timeout.cancel = () => {};
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/report-access.js'), 'utf8'), {
    scope, lastFullReport: current, sceneRecords: saved, pendingTimeouts: [], pendingSettleTimeout: null,
    applyFullscreenDom: open => calls.push(['fullscreen', open]),
    enterReportState: () => { scope.hudState = 'report'; },
    flattenReportInjuries: () => [], landInjury() {}, paintReportFigures() {}, trackTimeout() {}, $timeout: timeout
  });
  return {scope, calls};
}

test('Full report opens the newest saved incident after reset and shows an empty report when there is no saved crash', () => {
  const saved = reportEntry({saved: [{key: 'latest'}, {key: 'earlier'}]});
  saved.scope.openReport();
  assert.deepEqual(saved.calls, [['history', 'latest']]);

  const empty = reportEntry();
  empty.scope.openReport();
  assert.equal(empty.scope.fullscreen, true);
  assert.equal(empty.scope.injuryHasCurrentReport(), false);
  empty.scope.openHistoryFromReport();
  assert.deepEqual(empty.calls, [['fullscreen', true], ['fullscreen', false], ['history', undefined]]);

  const pending = reportEntry({scene: true, saved: [{key: 'earlier'}]});
  pending.scope.openReport();
  assert.deepEqual(pending.calls, [['fullscreen', true]], 'An active crash must not fall back to an unrelated record');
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
