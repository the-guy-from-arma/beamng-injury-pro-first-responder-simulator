const {test}=require('node:test'),assert=require('node:assert/strict');
const visual=require('../src/clinical-visuals'),caseFile=require('../src/case-reconstruction');
test('anatomy displays assessed findings and never assigns an unknown injury to a body region',()=>{
 const findings=[{title:'Broken right femur',region:'femur',severity:'Severe'},{title:'Systemic blood loss',region:'circulatory'}];
 assert.equal(visual.body({assessed:false,findings}).reduce((n,z)=>n+z.count,0),0);
 const body=visual.body({assessed:true,findings});assert.equal(body.find(z=>z.key==='legs').count,1);assert.equal(body.find(z=>z.key==='legs').severity,3);assert.equal(body.find(z=>z.key==='abdomen').count,0);assert.equal(visual.family(findings[1]),'other');
});
test('saved observations retain zeroes and omit unavailable oxygen readings',()=>{
 const samples=[{pulse:120,oxygen:98},{pulse:0,oxygen:null}];const pulse=visual.plot(samples,'pulse',420,100),oxygen=visual.plot(samples,'oxygen',420,100);
 assert.equal(pulse.last,0);assert.equal(pulse.count,2);assert.equal(oxygen.count,1);assert.equal(oxygen.last,98);assert.doesNotMatch(pulse.points,/NaN/);
});
test('vehicle evidence exposes actual selected pulse and measured crush; unavailable bearing stays unavailable',()=>{
 const r={impacts:{zones:[{key:'FL',label:'Front left',cm:10},{key:'FR',cm:null}],events:[{id:1,peakG:20},{id:2,peakG:5,bearing:90}]}};
 const a=visual.vehicle(r,0);assert.equal(a.marks.length,1);assert.equal(a.marks[0].cm,10);assert.equal(a.bearing,null);
 const b=visual.vehicle(r,1);assert.equal(b.selected.id,2);assert.equal(b.bearing,90);
});
test('case narrative preserves officer prose and rebuilds legacy machine wording only as an evidence summary',()=>{
 const notes='I attended a collision and spoke with the medic crew.';assert.equal(caseFile.summary({units:[{label:'Police 1',assessment:{notes}}]}).text,notes);
 const r={vehicle:'Sunburst',location:'Test road',occupants:[{key:'driver',label:'Driver',identity:{name:'Alex Reed'},age:28,dead:true,outcome:'doa',findings:[]}],impacts:{approach:40},units:[{label:'Police 1',assessment:{notes:'The simulated driver is Alex.'}}]};
 const text=caseFile.summary(r).text;assert.match(text,/Alex Reed/);assert.match(text,/40 mph/);assert.match(text,/before medic arrival/);assert.doesNotMatch(text,/simulated driver|I responded|witness|intoxication/i);
});
test('long chart text and case prose remain recoverable through page navigation',()=>{
 const text=Array.from({length:200},(_,i)=>'observation'+i).join(' ');assert.equal(visual.textPages(text,160).join(' '),text);
});

const {runInNewContext}=require('node:vm');
const {readFileSync}=require('node:fs');
test('clinical theme defaults dark, shares state and retains the player choice',()=>{
 const src=readFileSync(require.resolve('../src/ems-integration.js'),'utf8');
 const code=src.slice(src.indexOf("      ems.theme = 'dark';"),src.indexOf('      var careWorkspace ='));
 const values={},scope={},ems={};
 runInNewContext(code,{scope,ems,localStorage:{getItem:k=>values[k],setItem:(k,v)=>{values[k]=v;}}});
 assert.equal(ems.theme,'dark');scope.toggleEmsTheme();assert.equal(ems.theme,'light');assert.equal(values.cipClinicalTheme,'light');
 const reloaded={};runInNewContext(code,{scope:{},ems:reloaded,localStorage:{getItem:k=>values[k]}});assert.equal(reloaded.theme,'light');
 scope.toggleEmsTheme();assert.equal(ems.theme,'dark');
});

test('Lua empty-table payloads remain valid empty visual datasets',()=>{assert.equal(visual.body({assessed:true,findings:{}}).length,7);assert.equal(visual.plot({},'pulse',100,50).count,0);assert.equal(visual.vehicle({impacts:{events:{},zones:{}}}).marks.length,0);});

test('explicit theme choices are idempotent even when local storage is unavailable',()=>{
 const src=readFileSync(require.resolve('../src/ems-integration.js'),'utf8');const code=src.slice(src.indexOf("      ems.theme = 'dark';"),src.indexOf('      var careWorkspace ='));const scope={},ems={};
 runInNewContext(code,{scope,ems,localStorage:{getItem(){throw Error('unavailable');},setItem(){throw Error('unavailable');}}});
 assert.equal(ems.theme,'dark');scope.setEmsTheme('light');assert.equal(ems.theme,'light');scope.setEmsTheme('dark');scope.setEmsTheme('dark');assert.equal(ems.theme,'dark');
});
