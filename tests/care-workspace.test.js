const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const care=require('../src/care-workspace');
function fixture(){return {active:true,atScene:true,clock:20,patients:{driver:{key:'driver',label:'Driver',priority:'Immediate',completed:{},fieldCare:{}},frontRight:{key:'frontRight',label:'Front passenger',priority:'Immediate',assessed:true,injured:true,completed:{},fieldCare:{}}},units:{ems:{label:'Medic 1',status:'on_scene'},ems2:{label:'Medic 2',status:'on_scene'}},aiTasks:{ems2:{key:'frontRight',provider:'ems2',medicName:'Medic 2',label:'IV access',step:2,startedAt:10,endsAt:30,steps:[{at:0,label:'Inspect'},{at:2,label:'Intervention',text:'Securing equipment'}]}}};}
test('roster ownership identifies crew, procedure and stage; only competing care is locked',()=>{
 const r=fixture(),a=care.assignments(r);assert.equal(a.frontRight.provider,'Medic 2');assert.equal(a.frontRight.action,'IV access');assert.equal(a.frontRight.stage,'Intervention');assert.equal(a.frontRight.locked,true);assert.equal(a.driver.locked,false);
 delete r.aiTasks.ems2;assert.equal(care.assignments(r).frontRight.locked,false);
 r.patients.frontRight.state='handed_off';assert.equal(care.assignments(r).frontRight.locked,true);
});
test('player procedure remains distinct from automated procedures and contact progress is real',()=>{
 const r=fixture();r.task={...r.aiTasks.ems2,key:'driver',provider:'ems',medicName:'Medic 1',contact:{elapsed:1.5,duration:3}};
 const a=care.assignments(r);assert.equal(a.driver.kind,'player');assert.equal(a.driver.locked,false);assert.equal(a.driver.progress,50);assert.equal(a.frontRight.kind,'crew');
});
test('guidance adapts from assessment to monitor, complications and arrest',()=>{
 const r=fixture(),p=r.patients.driver;assert.equal(care.suggestion(p,{},r).action,'assess');p.assessed=true;assert.equal(care.suggestion(p,{},r).monitor,true);
 p.arrest=true;assert.equal(care.suggestion(p,{},r).action,'cpr');p.arrest=false;p.fieldCare.iv={patent:false};assert.equal(care.suggestion(p,{},r).action,'recheck');
 const own=care.assignments(r).frontRight;assert.equal(care.suggestion(r.patients.frontRight,own,r).action,undefined);
});
test('care records are paged without discarding long notes; radio has a separate section',()=>{
 const r=fixture();r.patients.driver.chart={entries:Array.from({length:32},(_,i)=>({title:'Care '+i,text:'Observation '+i+' '+('detail '.repeat(200))}))};r.log=[{speaker:'Dispatch',text:'Medic 2 responding',time:10}];
 for(const height of [600,720,900,1080]){const model=care.build(r,'driver','chart',{width:1024,height});assert.ok(model.pages.length);model.pages.forEach(p=>p.cards.forEach(c=>assert.ok(!c.rows||c.rows.length<=model.capacity)));assert.match(JSON.stringify(model.pages),/Observation 31/);}
 assert.match(JSON.stringify(care.build(r,'driver','radio',{}).pages),/Medic 2 responding/);assert.doesNotMatch(JSON.stringify(care.build(r,'driver','team',{}).pages),/Medic 2 responding/);
});
test('long radio transmissions are split without dropped words or duplicate keys',()=>{
 const text=Array.from({length:180},(_,i)=>'word'+i).join(' '),messages=care.radioMessages([{id:1,speaker:'Medic 2',text,time:20}],1280,720,3);
 assert.ok(messages.length>1);assert.equal(messages.map(m=>m.text).join(' '),text);assert.equal(new Set(messages.map(m=>m.id)).size,messages.length);
});
test('UI refuses treatment commands for assigned patients while keeping the record selectable',()=>{
 const source=fs.readFileSync(require.resolve('../src/ems-integration.js'),'utf8'),r=fixture(),sent=[];
 const scope={response:r,$watchGroup(names,callback){this.refresh=callback;},$on(){},$evalAsync(fn){fn();}};
 const ems={seat:'frontRight',careNotes:{}},context={scope,ems,window:{BeamNGClinicalVisuals:require('../src/clinical-visuals'),BeamNGCareWorkspace:care,addEventListener(){},removeEventListener(){},innerWidth:1440,innerHeight:900},emsInteraction:(name,data)=>sent.push({name,...data})};
 vm.createContext(context);vm.runInContext(source.slice(source.indexOf('      var careWorkspace'),source.indexOf('      var emsOptionsKey')),context);
 for(const [start,end]of [['      scope.emsAction =','      scope.emsChooseCare ='],['      scope.emsPatientMonitor =','      scope.emsCompress =']])vm.runInContext(source.slice(source.indexOf(start),source.indexOf(end)),context);
 scope.refresh();scope.emsAction('iv','frontRight');scope.emsPatientMonitor('attach','frontRight');assert.equal(sent.length,0);assert.equal(ems.care.locked,true);assert.equal(ems.care.patient.label,'Front passenger');
 ems.seat='driver';scope.refresh();scope.emsAction('assess','driver');assert.equal(sent.length,1);
});
