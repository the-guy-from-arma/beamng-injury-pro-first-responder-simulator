const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
test('patient workbench is stable during initial loading and preserves patient-left/right anatomy',()=>{
 const source=fs.readFileSync(require.resolve('../src/ems-integration.js'),'utf8');const code=source.slice(source.indexOf('      var emptyFieldPatient'),source.indexOf('      var emsSpeed'));
 const events={},scope={ems:null,response:{},$watchGroup(){},$on(n,f){events[n]=f;}};const ems={care:{},field:null};scope.ems=ems;
 const context={scope,ems,clinicalVisuals:require('../src/clinical-visuals'),document:{addEventListener(){},removeEventListener(){}},window:{addEventListener(){},removeEventListener(){}},$interval:Object.assign(()=>1,{cancel(){}}),$timeout(){},emsCommand(){},emsInteraction(){}};
 vm.runInNewContext(code,context);const a=scope.fieldSites(),b=scope.fieldSites();assert.equal(a,b);assert.equal(a.length,9);assert.equal(new Set(a.map(z=>z.key)).size,9);assert.equal(scope.fieldInjuries().length,0);assert.ok(scope.fieldHint());
 ems.care.patient={assessed:true,findings:[{title:'Broken right thigh',region:'femur',severity:'Severe'}]};const changed=scope.fieldSites();assert.notEqual(changed,a);assert.equal(changed.find(z=>z.key==='rightLeg').count,1);assert.equal(changed.find(z=>z.key==='leftLeg').count,0);
 scope.fieldAdjustControl(20);assert.equal(ems.field.control,1);scope.fieldAdjustControl(-20);assert.equal(ems.field.control,0);
});
