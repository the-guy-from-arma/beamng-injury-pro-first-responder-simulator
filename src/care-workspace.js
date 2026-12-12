(function (root) {
  'use strict';
  function list(value){return Array.isArray(value)?value:[];}
  var tabs=[{key:'patient',label:'Care'},{key:'chart',label:'Patient record'},{key:'team',label:'Crew reports'},{key:'radio',label:'Scene radio'}];
  function progress(task,clock){
    if(task&&task.field)return Math.round(Math.max(0,Math.min(1,task.field.elapsed/task.field.duration))*100);
    if(!task||!(task.endsAt>task.startedAt))return 0;
    var elapsed=task.awaitingChoice&&task.steps&&task.steps[task.step-1]?task.steps[task.step-1].at:clock-task.startedAt;
    if(task.contact)return Math.round(Math.max(0,Math.min(1,task.contact.elapsed/task.contact.duration))*100);
    return Math.round(Math.max(0,Math.min(1,elapsed/(task.endsAt-task.startedAt)))*100);
  }
  function assignments(response){
    response=response||{};var map={},patients=response.patients||{},units=response.units||{};
    Object.keys(patients).forEach(function(key){
      var p=patients[key],terminal=p.state==='handed_off'||p.completed&&p.completed.confirm||p.coroner&&p.coroner.state==='received';
      map[key]={key:key,locked:!!terminal,kind:terminal?'closed':'available',provider:terminal?(p.state==='handed_off'?'Hospital team':p.coroner&&p.coroner.state==='received'?'Coroner team':'Medic documentation'):'Medic 1',
        status:terminal?(p.state==='handed_off'?'Handoff complete':p.coroner&&p.coroner.state==='received'?'Custody transferred':'Death documented'):'Available for your care',action:'',stage:'',progress:0};
    });
    var tasks=Object.keys(response.aiTasks||{}).map(function(k){return response.aiTasks[k];});if(response.task)tasks.push(response.task);
    tasks.forEach(function(task){
      if(!task||!map[task.key])return;
      var step=(task.steps||[])[task.step-1]||{},automated=task!==response.task;
      map[task.key]={key:task.key,kind:automated?'crew':'player',locked:automated,provider:task.medicName||(units[task.provider]||{}).label||task.provider,
        status:automated?'Crew is treating':'Your active patient',action:task.label||'Patient care',stage:task.awaitingChoice?'Decision needed':task.contact?'Securing equipment':step.label||'In progress',
        detail:step.text||'',progress:progress(task,response.clock),task:task};
    });return map;
  }
  function actions(p){
    if(!p||p.state==='handed_off'||p.completed&&p.completed.confirm)return [];
    var c=p.fieldCare||{},done=p.completed||{},result=[];
    function add(id,label,reason){result.push({id:id,label:label,reason:reason});}
    if(!p.assessed){add('assess','Begin assessment','Check responsiveness, breathing, pulse and immediate injuries.');return result;}
    if(p.dead){add('confirm','Document death','Record the outcome for the coroner team.');add('assess','Reassess','Review the recorded findings.');return result;}
    if(p.arrest)add('cpr','Start CPR','No pulse is recorded.');
    if((c.tourniquet&&!c.bleeding)||(c.airwayPenalty||0)>0||(c.iv&&!c.iv.patent))add('recheck','Inspect equipment','A treatment or equipment concern needs review.');
    if(p.external&&!c.bleeding){add('bleeding','Control external bleeding','External blood loss is still active.');if(p.bleedingLimb&&!done.tourniquet)add('tourniquet','Apply tourniquet','Limb bleeding control is available.');}
    if((p.distress||p.arrest)&&(!done.breathing||((p.failingBreathing||p.arrest)&&!c.ventilation)))add('breathing','Support breathing','Respiratory support needs assessment.');
    if(p.neckRisk&&!c.collar&&!done.collar)add('collar','Fit cervical collar','Movement precautions are indicated by the assessment.');
    if(p.limb&&!done.limb)add('limb','Stabilize injured limb','Support the injured limb during movement.');
    if(p.injured&&!c.iv&&!done.iv&&(c.fluidMl||0)<1000)add('iv','Establish IV access','Establish access and monitor the infusion.');
    if(!result.some(function(a){return a.id==='recheck';}))add('recheck','Recheck interventions','Inspect the wound, collar and IV site.');
    if(p.injured&&(!p.arrest||p.lastResuscitation))add('transport','Prepare hospital handoff','Hospital treatment remains necessary for underlying injuries.');
    add('assess','Reassess patient','Repeat the primary survey.');return result;
  }
  function suggestion(p,owner,response){
    if(!p)return {title:'Select a patient',text:'The roster shows who is caring for each occupant.'};
    if(owner&&owner.locked)return {title:owner.provider+' · '+owner.status,text:owner.action?owner.action+' — '+owner.stage:'You can review this patient’s condition and care record.'};
    if(response.task)return {title:'Continue '+response.task.label,text:'Your active procedure stays pinned on the right. Complete or cancel it before starting another intervention.'};
    var available=actions(p),next=available[0];
    var c=p.fieldCare||{},concern=c.tourniquet&&!c.bleeding||(c.airwayPenalty||0)>0||c.iv&&!c.iv.patent;
    if(!p.assessed||p.dead||p.arrest||p.external&&!c.bleeding||p.distress||concern)return next?{title:next.label,text:next.reason,action:next.id}:{};
    if(!p.monitor)return {title:'Connect patient monitor',text:'Attach the monitor to follow live readings and measure pressure.',monitor:true};
    next=available.find(function(a){return a.id!=='recheck'&&a.id!=='assess';});
    return next?{title:next.label,text:next.reason,action:next.id}:{title:'Continue observation',text:'Reassess changes and review the care record.'};
  }
  function radioMessages(log,width,height,perPage){
    var max=Math.max(100,Math.floor((width-(width<=1250?560:650))/7)*Math.max(2,Math.floor(((height-300)/perPage-65)/18))),result=[];
    list(log).slice().reverse().forEach(function(entry,index){
      var words=String(entry.text||'').split(/\s+/),line='',parts=[];
      words.forEach(function(word){while(word.length>max){if(line){parts.push(line);line='';}parts.push(word.slice(0,max));word=word.slice(max);}if(line.length+word.length+1>max){parts.push(line);line='';}line+=(line?' ':'')+word;});if(line)parts.push(line);
      parts.forEach(function(text,i){result.push({id:String(entry.id==null?index:entry.id)+'-'+i,time:entry.time,speaker:entry.speaker+(i?' · continued':''),text:text});});
    });return result;
  }
  function build(response,key,tab,viewport,forms,unitKey){
    response=response||{};viewport=viewport||{};forms=forms||{};
    var p=(response.patients||{})[key]||{},v=p.vitals||{},care=p.fieldCare||{},cards=[];
    var capacity=Math.max(2,Math.min(6,Math.floor(((viewport.height||900)-420)/48)));
    var chars=Math.max(100,Math.floor(((viewport.width||1440)-620)/15)*Math.max(3,Math.floor(((viewport.height||900)-440)/23))*.8);
    function value(n,u){return n===null||n===undefined||n===''?'Not recorded':n+(u?' '+u:'');}
    function row(k,n,u){return {label:k,value:value(n,u)};}
    function human(n){return n?String(n).replace(/_/g,' ').replace(/^./,function(c){return c.toUpperCase();}):n;}
    function text(title,body){var words=String(body||'No detail recorded.').split(/\s+/),line='',parts=[];words.forEach(function(w){while(w.length>chars){if(line){parts.push(line);line='';}parts.push(w.slice(0,chars));w=w.slice(chars);}if(line.length+w.length+1>chars){parts.push(line);line='';}line+=(line?' ':'')+w;});if(line)parts.push(line);parts.forEach(function(t,i){cards.push({title:title+(i?' · continued':''),text:t});});}
    function rows(title,items){var normal=[];items.forEach(function(r){if(String(r.value).length>55||r.label.length>55)text(title+' · '+r.label,r.value);else normal.push(r);});var size=Math.max(1,Math.ceil(normal.length/Math.ceil(normal.length/capacity)));for(var i=0;i<normal.length;i+=size)cards.push({title:title+(i?' · continued':''),rows:normal.slice(i,i+size)});}
    if(tab==='patient'){
      text('Primary survey',p.assessed?(p.summary||'Assessment complete.')+(p.internal?' Suspected internal bleeding remains active and requires hospital care.':''):'Assessment has not been completed. Begin the primary survey to establish the care plan.');
      rows('Current condition',[row('Responsiveness',p.assessed?(p.unconscious?'Unresponsive to voice':'Responds to voice'):'Assess first'),row('Breathing',p.assessed?(p.arrest?'No effective breathing':p.distress?'Respiratory distress':'No recorded distress'):'Assess first'),row('Priority',p.priority),row('Disposition',human(p.state)),row('External bleeding',p.assessed?(p.external?(care.bleeding?'Controlled':'Active'):'Not identified'):'Assess first'),row('Internal injury',p.assessed?(p.internal?'Suspected':'Not identified'):'Assess first')]);
      if(p.assessed)(p.findings||[]).forEach(function(f,i){text('Finding '+(i+1),[f.title,f.region,f.severity].filter(Boolean).join(' · '));});
      if(p.dead)text('Recorded outcome',p.cause||'No signs of life recorded.');
    }else if(tab==='monitor'){
      rows('Monitor status',[row('Connection',p.monitor?'Connected':'Not connected'),row('Cuff',!p.monitor?'Connect monitor':p.monitor.cuffAt!=null?'Measuring':p.monitor.pressure&&p.monitor.pressure.unreadable?'No measurable pressure':'Reading available'),row('Blood remaining',p.monitor?v.remainingMl:null,'mL'),row('Blood lost',p.monitor?v.lostMl:null,'mL'),row('Blood loss',p.monitor?v.bleed:null,'mL/min')]);
      text('Observation','Recorded trends continue while treatment decisions are open. Pressure is measured by cycling the cuff. The equipment tab shows intervention concerns; care notes and saved readings are in the care record.');
    }else if(tab==='equipment'){
      rows('Bleeding & movement',[row('Tourniquet',care.tourniquet?'Applied':'Not applied'),row('External bleeding control',care.bleeding?'Active':care.bleeding===false?'Ineffective / inactive':'Not applied'),row('Cervical collar',care.collar?'Applied':'Not applied'),row('Collar fit',care.collar?care.collarFit?'Checked':'Concern — inspect':'Not fitted'),row('Limb stabilization',care.limb?'Applied':'Not applied')]);
      rows('Lines & respiratory support',[row('IV line',care.iv?care.iv.patent?'Patent':'Site concern — inspect':'No line'),row('Fluid delivered',Math.round(care.fluidMl||0),'mL'),row('Oxygen',care.oxygen?'Active':'Not applied'),row('Ventilation',care.ventilation?'Active':'Not applied'),row('Resuscitations',care.resuscitations||0)]);
      text('Care limits','Field equipment supports the patient without repairing internal injuries. Recheck after an equipment concern; incorrect placement or failed access can require corrective care.');
    }else if(tab==='chart'){
      list(p.chart&&p.chart.entries).slice().reverse().forEach(function(e){text(e.title,[e.provider,Number.isFinite(e.time)?Math.floor(e.time/60)+':'+String(Math.floor(e.time%60)).padStart(2,'0'):'',e.text].filter(Boolean).join(' · '));if(e.before||e.after)rows('Recorded response',['pulse','oxygen','systolic','bleed'].map(function(k){return row(k,value((e.before||{})[k])+' → '+value((e.after||{})[k]));}));});
      if(p.chart&&p.chart.handoff){var h=p.chart.handoff;text('Hospital handoff',[h.destination,h.priority,h.routingNote].filter(Boolean).join(' · '));}
      if(p.coroner)rows('Coroner record',[row('Status',human(p.coroner.state)),row('Reference',p.coroner.reference),row('Identification',p.coroner.identification)]);
      if(!cards.length)text('Care record','No chart entries yet. Findings, interventions, observations and hospital handoffs appear here as the response progresses.');
    }else if(tab==='team'){
      var keys=unitKey?[unitKey]:Object.keys(response.units||{}).filter(function(k){return !/^(available|locked)$/.test(response.units[k].status);});
      keys.forEach(function(k){var u=(response.units||{})[k]||{},form=forms[k]||{};rows(u.label||k,[row('Status',human(u.status)),row('Department',u.department),row('Current activity',u.message)]);if(form.saved)text((u.label||k)+' · crew report',form.saved.notes);});
    }else if(tab==='radio'){
      list(response.log).slice().reverse().forEach(function(e){text((e.speaker||'Scene')+' · '+(Number.isFinite(e.time)?Math.floor(e.time/60)+':'+String(Math.floor(e.time%60)).padStart(2,'0'):''),e.text);});
    }
    var pages=[];for(var i=0;i<cards.length;i+=2)pages.push({cards:cards.slice(i,i+2),title:cards[i].title});
    if(!pages.length)pages=[{title:'No record yet',cards:[{title:'Scene record',text:'Updates appear here as crews work.'}]}];
    return {pages:pages,capacity:capacity};
  }
  var api={tabs:tabs,assignments:assignments,actions:actions,suggestion:suggestion,build:build,progress:progress,radioMessages:radioMessages};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BeamNGCareWorkspace = api;
})(typeof window !== 'undefined' ? window : globalThis);
