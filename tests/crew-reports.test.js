const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('arriving crews automatically receive saved reports and updates replace earlier findings',()=>{
 const s=fs.readFileSync(require.resolve('../src/ems-units.js'),'utf8');
 const code=s.slice(s.indexOf('      function updateCrewReports('),s.indexOf("      scope.$watch('response'"));
 const ems={unitForms:{}};
 const context={ems,injuryModules:{BeamNGInjuryHistory:{impactStats:()=>({approach:45,deltaV:22})},BeamNGInjuryReconstruction:{damageZones:()=>[]},BeamNGIncidentNarrative:require('../src/incident-narrative.js')},
  replayStore:()=>({items:[]}),currentImpactEvents:()=>[],sessionCrush:{},sessionCrashPeakG:30,sessionImpactDvXMs:10,sessionImpactDvYMs:0,sessionImpactDvZMs:0,
  occupantIdentity:()=>({name:'Taylor Reed'}),activeOccupants:{driver:{age:42,belted:true}},reportVehicle:{name:'Sunburst'},patientFireDoseS:0};
 vm.createContext(context);vm.runInContext(code,context);
 const response={active:true,elapsed:30,units:{ladder:{status:'on_scene',role:'ladder'},police:{status:'responding',role:'police'}},patients:{driver:{key:'driver',label:'Driver',priority:'Immediate',assessed:true,summary:'Chest trauma'}}};
 context.updateCrewReports(response);assert.ok(ems.unitForms.ladder.saved.automated);assert.equal(ems.unitForms.police,undefined);
 response.units.police.status='on_scene';context.updateCrewReports(response);assert.match(ems.unitForms.police.saved.notes,/Taylor Reed/);
 response.patients.driver.dead=true;response.elapsed=90;context.updateCrewReports(response);assert.match(ems.unitForms.police.saved.notes,/died during the response/);assert.equal(ems.unitForms.police.saved.time,90);
});
