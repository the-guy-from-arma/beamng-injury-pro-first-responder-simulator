const {test}=require('node:test'),assert=require('node:assert/strict');
const view=require('../src/history-viewer');
const snapshot=require('../src/history-snapshot');
function fixture(){return {version:4,key:'case-1',vehicle:'Sunburst',date:1,updated:2,deaths:1,occupants:[{key:'driver',label:'Driver',identity:{name:'Avery Reed'},treatment:{tourniquet:true,iv:{patent:false},fluidMl:120},vitals:{pulse:0,oxygen:null,lost:2500},findings:Array.from({length:32},(_,i)=>({title:'Finding '+i,description:'Clinical detail '+i})),chart:{entries:Array.from({length:32},(_,i)=>({id:i,title:'Care '+i,text:'Important observation '+i+' '+('long narrative '.repeat(120))}))},readings:[{pulse:140,oxygen:98},{pulse:0,oxygen:70}]}],impacts:{pulseCount:40,events:Array.from({length:40},(_,i)=>({id:i,peakG:i+1})),captures:[],zones:[]},units:[{label:'Police 1',assessment:{notes:'Record '.repeat(1500)}}]};}
test('all evidence is paged into bounded cards across common screen heights',()=>{
 for(const height of [600,720,900,1080])for(const s of view.sections){const result=view.build(fixture(),s.key,'driver',{width:1280,height});
  assert.ok(result.pages.length);for(const p of result.pages){assert.ok(p.cards.length<=2);for(const c of p.cards)if(c.rows)assert.ok(c.rows.length<=result.capacity);}
 }
 const pages=view.build(fixture(),'occupants','driver',{height:720,width:1280}).pages;
 const all=JSON.stringify(pages);assert.match(all,/Finding 31/);assert.match(all,/Care 31/);assert.match(all,/Important observation 31/);assert.match(all,/Not patent/);
});
test('long reports survive pagination without dropped words',()=>{
 const text=Array.from({length:500},(_,i)=>'word'+i).join(' ');
 assert.equal(view.splitText(text,180).join(' '),text);
 assert.ok(view.splitText('X'.repeat(1000),180).every(s=>s.length<=180));
});
test('legacy records remain readable without fabricated telemetry',()=>{
 for(const s of view.sections){const result=view.build({key:'legacy',vehicle:'Old case',occupants:[]},s.key,'',{});assert.doesNotMatch(JSON.stringify(result),/undefined|NaN/);}
});
test('capture coverage and actual treatment state are saved independently',()=>{
 const s=snapshot.impactStats([{t:[1,2,3,4],sampleRateHz:2,firstChunkOfCapture:true},{t:[5,6],sampleRateHz:2,firstChunkOfCapture:false}],[],[],0,0);
 assert.equal(s.captures[0].chunks,2);assert.equal(s.captures[0].sampleSeconds,3);assert.equal(s.captureCount,1);
 const care={iv:{patent:false},fluidMl:40,tourniquet:true,bleeding:false};const p=snapshot.patientSnapshot({key:'driver',injuries:[]},{},{},{fieldCare:care});care.iv.patent=true;
 assert.equal(p.treatment.iv.patent,false);assert.equal(p.treatment.bleeding,false);
});
