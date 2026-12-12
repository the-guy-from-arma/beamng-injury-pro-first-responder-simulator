const {test}=require('node:test'),assert=require('node:assert/strict');
const vitals=require('../src/report-vitals');
function patient(drug){return {key:'driver',bloodLostMl:0,bloodLossMlMin:0,condition:[{key:'pain',level:'severe'}],fieldCare:drug?{pharmacology:drug}:{}};}
test('analgesia changes modeled pain, while respiratory and pressure effects remain independent',()=>{
 const baseline=vitals.vitalSigns(patient(),{age:35,massKg:75},null,0),treated=vitals.vitalSigns(patient({analgesia:.8,sedation:.8,respiratoryDepression:.2,hypotension:.2}),{age:35,massKg:75},null,0);
 assert.ok(treated.painPulse<baseline.painPulse);assert.ok(treated.respiration<baseline.respiration);assert.ok(treated.systolic<baseline.systolic);assert.ok(treated.oxygen<baseline.oxygen);
});
test('severe medication effects can cause arrest; ventilation changes the oxygen trajectory without curing shock',()=>{
 const p=patient({analgesia:4,sedation:4,respiratoryDepression:4,hypotension:4});let v;
 for(let t=0;t<10;t++)v=vitals.vitalSigns(p,{age:40,massKg:75},v,t);
 assert.equal(v.arrest,true);assert.equal(v.pulse,0);
 const supported=patient({analgesia:2,sedation:2,respiratoryDepression:2,hypotension:.2});supported.fieldCare.ventilation=true;
 const stable=vitals.vitalSigns(supported,{age:40,massKg:75},null,0);assert.ok(stable.respiration>=12);assert.ok(stable.oxygen>90);assert.ok(stable.systolic<116);
});
test('medication hypoxia never produces negative saturation and naloxone has no direct resuscitation shortcut',()=>{
 const p=patient({analgesia:20,sedation:20,respiratoryDepression:20,hypotension:20});let v;
 for(let t=0;t<10;t++)v=vitals.vitalSigns(p,{massKg:75},v,t);assert.equal(v.arrest,true);
 p.fieldCare.pharmacology={analgesia:0,sedation:0,respiratoryDepression:0,hypotension:0};v=vitals.vitalSigns(p,{massKg:75},v,20);assert.equal(v.arrest,true);
 assert.ok(vitals.circulation(patient({respiratoryDepression:100}),{massKg:75},1).oxygenTarget>=0);
});
