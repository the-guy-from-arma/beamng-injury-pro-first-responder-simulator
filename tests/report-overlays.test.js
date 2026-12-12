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
