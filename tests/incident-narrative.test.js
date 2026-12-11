const {test}=require('node:test'),assert=require('node:assert/strict');
const {build}=require('../src/incident-narrative.js');
const vitals=require('../src/report-vitals.js');
test('crew reports follow crash evidence and preserve driver and patient outcomes',()=>{
 const r=build({driver:{name:'Alex Reed'},profile:{age:34,belted:false},vehicle:'Sunburst',impacts:{approach:50,deltaV:25,peak:30,direction:'front',pulseCount:2},response:{location:'South Belasco',patients:{driver:{label:'Driver',dead:true,doa:false,assessed:true,cause:'Blood loss'}},scene:{openDoors:{FL:'physical'}}}});
 assert.match(r.police.notes,/Alex Reed/);assert.match(r.police.notes,/50 mph/);assert.match(r.police.notes,/died during the response/);
 assert.match(r.police.notes,/investigation remains open/);assert.match(r.ladder.notes,/1 access point/);
 assert.match(r.police.notes,/I responded|Our unit attended|I attended/);
 assert.match(r.police.notes,/Medical personnel reported/);
 assert.doesNotMatch(r.police.notes,/simulated driver|automated|unsupported allegation|intoxication|witness said/i);
 const empty=build({});assert.doesNotMatch(empty.police.notes,/NaN|undefined|null/);
});
test('IV support does not replace blood or cure injuries; bad collar fit affects oxygen target',()=>{
 const seat={bloodLostMl:2000,condition:[],fieldCare:{}},profile={age:35,massKg:70};
 const a=vitals.circulation(seat,profile,0);
 seat.fieldCare={fluidMl:500,airwayPenalty:6};const b=vitals.circulation(seat,profile,0);
 assert.equal(b.lostMl,a.lostMl);assert.equal(b.loss,a.loss);assert.ok(b.systolic>a.systolic);assert.equal(b.oxygenTarget,a.oxygenTarget-6);
});
