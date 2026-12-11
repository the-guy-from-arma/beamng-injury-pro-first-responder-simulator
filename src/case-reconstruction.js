(function (root) {
  'use strict';
  function summary(record){
    var units=record.units||[],police=units.find(function(u){return /police|patrol|sheriff/i.test(u.label||'');});
    if(police&&police.assessment&&police.assessment.notes&&!/simulated driver|unsupported allegation|crews attended.*recorded occupant/i.test(police.assessment.notes))return {title:police.label+' · collision report',text:police.assessment.notes};
    var p=record.occupants||[],i=record.impacts||{},paragraphs=[];
    paragraphs.push((record.vehicle||'The vehicle')+' was involved in a collision at '+(record.location||'the recorded scene')+'. '+(p.length===1?'One occupant was recorded.':p.length+' occupants were recorded.'));
    var driver=p.find(function(s){return s.key==='driver'||s.label==='Driver';});
    if(driver&&driver.identity&&driver.identity.name)paragraphs.push('The driver was identified as '+driver.identity.name+(driver.age?', age '+driver.age:'')+'.'+(driver.restraint?' The occupant record lists '+driver.restraint.toLowerCase()+'.':''));
    var evidence=[];if(Number.isFinite(i.approach))evidence.push('an approach speed of '+i.approach+' mph');if(Number.isFinite(i.deltaV))evidence.push('an impact speed change of '+i.deltaV+' mph');
    if(evidence.length)paragraphs.push('The vehicle recorder shows '+evidence.join(' and ')+'.'+(i.direction?' The strongest recorded impact was from the '+i.direction.toLowerCase()+'.':''));
    p.forEach(function(s){var text='The '+(s.label||'occupant').toLowerCase()+' ';if(s.dead)text+=s.outcome==='doa'?'had no signs of life before medic arrival.':'died during the response.';else if(s.outcome==='handed_off')text+='was transferred to the receiving hospital team.';else text+='was recorded as '+(s.priority||s.status||'awaiting assessment').toLowerCase()+'.';var findings=(s.findings||[]).slice(0,2).map(function(f){return f.title||f;});if(findings.length)text+=' Reported injuries included '+findings.join('; ').replace(/[.\s]+$/,'')+'.';paragraphs.push(text);});
    return {title:'Incident reconstruction narrative',text:paragraphs.join('\n\n')};
  }
  var api={summary:summary};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BeamNGCaseReconstruction = api;
})(typeof window !== 'undefined' ? window : globalThis);
