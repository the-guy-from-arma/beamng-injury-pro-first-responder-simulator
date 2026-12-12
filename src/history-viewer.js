(function (root) {
  'use strict';
  var sections = [{key:'brief',label:'Reconstruction'},{key:'vehicle',label:'Vehicle'},{key:'impact',label:'Evidence ledger'},
    {key:'occupants',label:'Patients'},{key:'response',label:'Reports'},{key:'radio',label:'Scene radio'},{key:'costs',label:'Financials'},{key:'integrity',label:'Data record'}];
  function list(a){return Array.isArray(a)?a:[];}
  function value(v,unit){return v===null||v===undefined||v===''?'Not recorded':(typeof v==='number'?Math.round(v*10)/10:v)+(unit?' '+unit:'');}
  function time(v){return Number.isFinite(v)?Math.floor(v/60)+':'+String(Math.floor(v%60)).padStart(2,'0'):'Not recorded';}
  function money(v){return Number.isFinite(v)?'$'+Math.round(v).toLocaleString('en-US'):'Not recorded';}
  function row(k,v,u){return {label:k,value:value(v,u)};}
  function splitText(text,limit){
    var words=String(text||'No narrative recorded.').split(/\s+/),parts=[],line='';
    words.forEach(function(word){
      while(word.length>limit){if(line){parts.push(line);line='';}parts.push(word.slice(0,limit));word=word.slice(limit);}
      if(line.length+word.length+1>limit){parts.push(line);line='';}line+=(line?' ':'')+word;
    });if(line)parts.push(line);return parts;
  }
  function build(record,section,seatKey,viewport){
    record=record||{};viewport=viewport||{};
    var height=viewport.height||900,width=viewport.width||1440;
    var cardHeight=height-(height<=760?426:480);
    var capacity=Math.max(2,Math.min(7,Math.floor((cardHeight-75)/47)));
    var chars=Math.max(100,Math.floor(Math.max(180,(width-380)/2-40)/8.5)*Math.max(3,Math.floor((cardHeight-80)/23))*.8);
    var cards=[],pages=[],imp=record.impacts||{},veh=record.vehicleData||{},scene=record.scene||{},estimate=record.estimate||{};
    var occupants=list(record.occupants),seat=occupants.find(function(p){return (p.key||p.label)===seatKey;})||occupants[0]||{};
    function rows(title,items){if(!items.length)items=[row('Status','No data recorded')];var long=items.filter(function(r){return String(r.value).length>(width<=1150?40:85)||String(r.label).length>55;});items=items.filter(function(r){return long.indexOf(r)<0;});var size=Math.max(1,Math.ceil(items.length/Math.ceil(items.length/capacity)));for(var i=0;i<items.length;i+=size)cards.push({title:title+(i?' · continued':''),rows:items.slice(i,i+size)});long.forEach(function(r){text(title+' · '+r.label,r.value);});}
    function text(title,body){splitText(body,chars).forEach(function(t,i){cards.push({title:title+(i?' · continued':''),text:t});});}
    function pairs(title,obj){rows(title,Object.keys(obj||{}).map(function(k){return row(k.replace(/_/g,' '),typeof obj[k]==='object'?JSON.stringify(obj[k]):obj[k]);}));}
    if(section==='brief'){
      var strongest=list(imp.events).reduce(function(a,b){return (b.peakG||0)>(a.peakG||0)?b:a;},{});
      cards.push({title:'Impact signature',graphic:{bearing:Number.isFinite(strongest.bearing)?strongest.bearing:null,direction:imp.direction,zones:list(imp.zones).slice(0,3)},rows:[row('Approach speed',imp.approach,'mph'),row('Impact speed change',imp.deltaV,'mph'),row('Peak recorded load',imp.peak,'g'),row('Dominant pulse',imp.direction)].slice(0,capacity)});
      var police=list(record.units).find(function(u){return /police|patrol|sheriff/i.test(u.label||'');});
      if(police&&police.assessment)text('Investigating officer · case narrative',police.assessment.notes);
      else text('Reconstruction brief',record.vehicle+' at '+(record.location||'an unrecorded location')+'. Recorded approach: '+value(imp.approach,'mph')+'. Impact change in velocity: '+value(imp.deltaV,'mph')+'. Dominant pulse: '+value(imp.direction)+'. '+occupants.length+' occupant(s), '+value(record.deaths)+' fatality/fatalities. Additional crew narratives appear under Response when saved.');
      rows('Incident at a glance',[row('Vehicle',record.vehicle),row('Location',record.location),row('Case status',record.status),row('Response duration',time(scene.elapsed)),row('Occupants',occupants.length),row('Recorded fatalities',record.deaths),row('Injured occupants',record.injuryCount),row('Vehicle disposition',record.vehicleDisposition)]);
      rows('Evidence summary',[row('Recorded impact pulses',imp.pulseCount),row('Capture groups',imp.captureCount==null?list(imp.captures).length:imp.captureCount),row('Peak seat/vehicle load',imp.peak,'g'),row('Measured crush zones',list(imp.zones).length),row('Responding units',list(scene.units).length),row('Saved replay',record.replay?'Linked':'Not linked'),row('Last saved',record.updated?new Date(record.updated).toLocaleString('en-US'):null)]);
    }else if(section==='vehicle'){
      rows('Vehicle identity',[row('Model',record.vehicle),row('Configuration',veh.config),row('Model ID',veh.key),row('Year',veh.year),row('Map',veh.level),row('Seats',veh.seats),row('Roll cage',veh.cage===true?'Equipped':veh.cage===false?'Absent':null),row('Game value',money(veh.gameValue))]);
      var g=veh.gauges||{};rows('Last vehicle snapshot',[row('Road speed',g.speed,'mph'),row('Gear',g.gear),row('Engine',g.rpm,'rpm'),row('Coolant',g.coolant,'°C'),row('Oil',g.oil,'°C'),row('Fuel',g.fuel,'%')]);
      rows('Deformation survey',list(imp.zones).map(function(z){return row(z.label,z.cm,'cm');}));
      rows('Structure',[row('Dominant impact direction',imp.direction),row('Beams surveyed',imp.structure&&imp.structure.total),row('Broken beams',imp.structure&&imp.structure.broken),row('Deformed beams',imp.structure&&imp.structure.deformed)]);
    }else if(section==='impact'){
      rows('Impact totals',[row('Approach speed',imp.approach,'mph'),row('Combined speed change',imp.deltaV,'mph'),row('Peak acceleration',imp.peak,'g'),row('Pulses recorded',imp.pulseCount),row('Capture groups',imp.captureCount==null?list(imp.captures).length:imp.captureCount)]);
      list(imp.captures).forEach(function(c){rows('Capture '+c.id+' · telemetry',[row('Approach',c.approach,'mph'),row('End speed',c.speedEnd,'mph'),row('Peak',c.peak,'g'),row('Maximum speed change',c.velocityDelta,'mph'),row('Samples',c.samples),row('Sample rate',c.rate,'Hz'),row('Sample coverage',c.sampleSeconds,'s'),row('Chunks retained',c.chunks),row('Stop reason',c.stop),row('Rollover',c.roll,'quarter turns'),row('Roof contact',c.roll==null?null:c.roofContact?'Recorded':'Not recorded'),row('Roll rate',c.rollRate,'°/s'),row('Airborne before capture',c.airborne,'s'),row('Roof intrusion',c.roof,'cm'),row('Door intrusion',c.door,'cm'),row('Dash intrusion',c.dash,'cm')]);});
      list(imp.events).forEach(function(e){rows('Pulse '+e.id+' · '+value(e.direction),[row('Capture',e.capture),row('Capture offset',e.offsetMs,'ms'),row('Bearing',e.bearing,'°'),row('Duration',e.durationMs,'ms'),row('Peak',e.peakG,'g'),row('Speed change',e.mph,'mph'),row('Longitudinal Δ',e.longitudinal,'mph'),row('Lateral Δ',e.lateral,'mph'),row('Vertical Δ',e.vertical,'mph')]);});
    }else if(section==='occupants'){
      var vital=seat.vitals||{},identity=seat.identity||{};
      rows('Patient · '+(seat.label||'No occupant saved'),[row('Name',identity.name),row('Identity reference',identity.id),row('Birth date',identity.birthDate),row('Age',seat.age,'yr'),row('Mass',seat.mass,'kg'),row('Restraint',seat.restraint),row('Helmet',seat.helmet===true?'Equipped':'Not recorded'),row('Outcome',seat.outcome||seat.status),row('Care provider',(seat.assignment||{}).provider),row('Care activity',(seat.assignment||{}).action),row('Triage',seat.priority),row('Injury severity score',seat.iss),row('Peak seat load',seat.force,'g'),row('Modeled survival',seat.survival,'%')]);
      rows('Latest patient readings',[row('Time after impact',time(vital.time)),row('Pulse',vital.pulse,'bpm'),row('Oxygen',vital.oxygen,'%'),row('Respiration',vital.respiratory,'/min'),row('Systolic',vital.systolic,'mmHg'),row('Diastolic',vital.diastolic,'mmHg'),row('Blood remaining',vital.remaining,'mL'),row('Blood baseline',vital.baseline,'mL'),row('Blood lost',vital.lost,'mL'),row('Active blood loss',vital.bleed,'mL/min')]);
      var readings=list(seat.readings).concat([vital]),numeric=function(k){return readings.map(function(v){return v[k];}).filter(Number.isFinite);};
      rows('Recorded trend range',['pulse','oxygen','systolic','lost','bleed'].map(function(k){var v=numeric(k);return row(k+' · min / max',v.length?Math.min.apply(null,v)+' / '+Math.max.apply(null,v):null);}));
      list(seat.findings).forEach(function(f,i){text('Finding '+(i+1)+' · '+(f.title||f),[f.severity,f.ais!=null?'AIS '+f.ais:'',f.description,f.cause].filter(Boolean).join(' · ')||'No additional detail saved.');});
      list(seat.conditions).forEach(function(c){text(c.label||'Condition',[c.value,c.description].filter(Boolean).join('. '));});
      var care=seat.treatment||{};rows('Medication administration',list(care.medications).map(function(m){return row(m.drug+' · '+String(m.route||'').toUpperCase(),['Game dose '+m.level,time(m.time)].join(' · '));}));rows('Equipment & interventions',[row('Tourniquet',care.tourniquet===true?'Applied':null),row('Bleeding control',care.bleeding===true?'Active':care.bleeding===false?'Ineffective / inactive':null),row('Cervical collar',care.collar===true?'Applied':null),row('Collar fit',care.collarFit===true?'Checked':care.collarFit===false?'Concern recorded':null),row('IV status',care.iv?(care.iv.patent?'Patent':'Not patent'):null),row('IV fluids delivered',care.fluidMl,'mL'),row('Oxygen support',care.oxygen===true?'Active':null),row('Assisted ventilation',care.ventilation===true?'Active':null)]);
      list((seat.chart||{}).entries).forEach(function(e){text(time(e.time)+' · '+e.title,[e.provider,e.text].filter(Boolean).join(' · '));if(e.before||e.after){rows('Treatment response · '+e.title,['pulse','oxygen','systolic','bleed'].map(function(k){return row(k,value((e.before||{})[k])+' → '+value((e.after||{})[k]));}));}});
      rows('Vitals observation log',list(seat.readings).map(function(v){return row(time(v.time),value(v.pulse)+' bpm · '+value(v.oxygen)+'% · '+value(v.systolic)+'/'+value(v.diastolic)+' · lost '+value(v.lost)+' mL');}));
      if(seat.cause)text('Recorded cause of death',seat.cause);
      if(seat.coroner)pairs('Coroner record',seat.coroner);
      if((seat.chart||{}).handoff){var handoff=seat.chart.handoff;rows('Hospital handoff',[row('Destination',handoff.destination),row('Priority',handoff.priority),row('Time',time(handoff.time)),row('Internal injury reported',handoff.internalInjury?'Yes':'Not recorded')]);if(handoff.routingNote)text('Receiving team note',handoff.routingNote);}
      rows('Recovery model',[row('Hospital stay',seat.hospitalDays,'days'),row('Recovery estimate',seat.recoveryHours,'hours'),row('Permanent injury modeled',seat.permanent?'Yes':'No')]);
    }else if(section==='response'){
      rows('Response manifest',list(scene.units).map(function(u){return row(u.label,[u.department,u.status,'arrived '+time(u.arrivalOffset)].filter(Boolean).join(' · '));}));
      list(record.units).forEach(function(u){text(u.label+' · report',(u.assessment||{}).notes);pairs(u.label+' · observations',(u.assessment||{}).answers);});

      rows('Scene equipment',list(scene.equipment).map(function(e){return row((e.label||e.kind||'Equipment')+' '+value(e.id),value(e.x,'m E')+' / '+value(e.y,'m N'));}));
      pairs('Access & extrication',scene.access);
      rows('Incident timings',[row('Response elapsed',time(scene.elapsed)),row('First recorded arrival',time(scene.firstArrival)),row('Last recorded arrival',time(scene.lastArrival)),row('Total units',list(scene.units).length)]);
    }else if(section==='radio'){
      list(scene.log).slice().reverse().forEach(function(e){text(time(e.time)+' · '+e.speaker,e.text);});
    }else if(['costs','medical','insurance','repair'].indexOf(section)>=0){
      var allCosts = section === 'costs';
      if (allCosts || section === 'insurance') {
        rows('Collision & recovery',[row('Decision',estimate.disposition),row('Pre-loss value',money(estimate.value)),row('Value source',estimate.valueSource),row('Shop estimate',money(estimate.shop)),row('Insurer estimate',money(estimate.market)),row('Repair / value',Number.isFinite(estimate.repairShare)?Math.round(estimate.repairShare*100)+'%':null),row('Salvage',money(estimate.salvage)),row('Payout',money((estimate.collision||{}).paid)),row('Deductible',money((estimate.collision||{}).deductible))]);
        if (estimate.reason) text('Claim rationale',estimate.reason);
      }
      if (allCosts || section === 'medical') {
        rows('Medical ledger',[row('Region',estimate.medicalRegion),row('Billed',money(estimate.billed)),row('Plan allowed',money(estimate.allowed)),row('Insurer share',money(estimate.insurer)),row('Patient share',money(estimate.patient))]);
      }
      if (allCosts || section === 'repair') {
        if (!allCosts) rows('Vehicle repair estimate', [row('Vehicle',record.vehicle), row('Shop',money(estimate.shop)), row('Insurer',money(estimate.market))]);
        rows('Repair operations',list(estimate.repairLines).map(function(l){return row(l.label+' · '+value(l.quantity,l.unit),money(l.amount));}));
      }
      if (allCosts || section === 'medical') {
        list(estimate.bills).forEach(function(b){rows(b.label+' · itemized medical bill',list(b.rows).map(function(l){return row(l.label,money(l.billed));}));});
      }
      if (allCosts || section === 'insurance') rows('Citation references',list(record.citations).map(function(id){return row('Citation',id);}));
    }else{
      rows('Archive provenance',[row('Case reference',record.key),row('Schema version',record.version||'Legacy'),row('Created',record.date?new Date(record.date).toLocaleString('en-US'):null),row('Updated',record.updated?new Date(record.updated).toLocaleString('en-US'):null),row('Source release',record.release),row('Replay file',record.replay),row('Pulse retention',list(imp.events).length+' / '+value(imp.pulseCount)),row('Capture retention',list(imp.captures).length+' / '+value(imp.captureCount==null?list(imp.captures).length:imp.captureCount))]);
      text('Reading the evidence','Approach speed, speed change and peak acceleration describe different measurements. Snapshot readings are not necessarily the values at impact. Patient trends use retained samples, not continuous hospital monitoring. Missing values remain “Not recorded”; older incidents cannot gain telemetry that was never saved.');
      rows('Patient record coverage',occupants.map(function(p){return row(p.label,list(p.findings).length+' findings · '+list(p.readings).length+' vitals samples · '+list((p.chart||{}).entries).length+' care entries');}));
    }
    for(var i=0;i<cards.length;i+=2)pages.push({title:cards[i].title,cards:cards.slice(i,i+2)});
    return {pages:pages.length?pages:[{title:'No data recorded',cards:[{title:'Archive record',text:'This incident has no saved data for this section.'}]}],seat:seat,capacity:capacity};
  }
  var api={sections:sections,build:build,splitText:splitText};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BeamNGHistoryViewer = api;
})(typeof window !== 'undefined' ? window : globalThis);
