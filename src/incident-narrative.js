(function (root) {
  'use strict';
  function officerReport(input) {
    var response=input.response || {},impacts=input.impacts || {},driver=input.driver || {},profile=input.profile || {};
    var patients=Object.values(response.patients || {}),location=response.location || 'the reported collision scene';
    var vehicle=input.vehicle || 'the involved vehicle',count=patients.length;
    var openings=['I responded to a reported collision at ','Our unit attended a collision at ','I attended the collision scene at '];
    var paragraphs=[openings[(Number(response.incidentId)||0)%openings.length]+location+' involving '+vehicle+'. '+
      (count===1?'One occupant was accounted for.':count+' occupants were accounted for.')];
    if(driver.name) paragraphs.push('The driver was identified in the scene records as '+driver.name+(profile.age?', age '+profile.age:'')+'. '+
      (profile.belted===true?'The occupant record indicated seat-belt use.':profile.belted===false?'The occupant record indicated the driver was not belted.':'Restraint use had not been confirmed in the available scene record.'));
    var evidence=[];
    if(Number.isFinite(impacts.approach)) evidence.push('an approach speed of approximately '+Math.round(impacts.approach)+' mph');
    if(Number.isFinite(impacts.deltaV)) evidence.push('a recorded speed change of '+impacts.deltaV.toFixed(1)+' mph during the impact');
    if(evidence.length) paragraphs.push('I reviewed the vehicle recorder, which indicated '+evidence.join(' and ')+'. '+
      (impacts.direction?'The strongest recorded pulse was from the '+impacts.direction.toLowerCase()+'. ':'')+
      (Number.isFinite(impacts.peak)?'Peak recorded acceleration was approximately '+Math.round(impacts.peak)+' g.':''));
    patients.forEach(function(p){
      var label=(p.label||'occupant').toLowerCase(),finding=(p.summary||'').replace(/[.\s]+$/,'');
      var line='Medical personnel reported that the '+label+' ';
      if(p.dead) line+=p.doa?'had no signs of life before the medic crews arrived.':'deteriorated and died during the response.';
      else if(p.state==='handed_off') line+='was assessed and transferred to the receiving hospital team.';
      else if(p.arrest) line+='was in cardiac arrest and required resuscitation.';
      else if(p.assessed) line+='was assessed'+(p.unconscious?' and was unresponsive to voice.':'.');
      else line+='was awaiting a completed medical assessment.';
      if(p.assessed&&finding) line+=' Reported findings included '+finding.charAt(0).toLowerCase()+finding.slice(1)+'.';
      var c=p.fieldCare||{};
      if(c.tourniquet)line+=' Limb bleeding control was applied'+(c.bleeding?'.':'; further bleeding required reassessment.');
      if(c.iv)line+=c.iv.patent?' IV support was established.':' IV access was attempted; a line concern was noted.';
      if(p.dead&&p.assessed&&p.cause)line+=' The medical record lists '+p.cause.replace(/[.\s]+$/,'').toLowerCase()+' as the recorded cause.';
      paragraphs.push(line);
    });
    paragraphs.push('This report reflects the scene records, recorder evidence and medical updates available at the time of writing. The collision investigation remains open pending any further evidence.');
    return paragraphs.join('\n\n');
  }
  function build(input) {
    var response = input.response || {}, patients = Object.values(response.patients || {});
    var impacts = input.impacts || {}, person = input.driver || {}, profile = input.profile || {};
    var assessed = patients.filter(function (p) { return p.assessed; }).length;
    var dead = patients.filter(function (p) { return p.dead; }).length;
    var critical = patients.filter(function (p) { return p.priority === 'Immediate'; }).length;
    var location = response.location || 'the crash scene';
    var scene=response.scene || {};
    var access=Object.keys(scene.openDoors || {}).length;
    return {
      police:{title:'Collision investigation report',answers:{scene:response.clearingTraffic?'Traffic control in progress':'Scene response in progress',evidence:'Vehicle recorder and scene records reviewed',disposition:'Investigation open'},notes:officerReport(input)},
      ladder:{title:'Automated rescue assessment',answers:{access:access?'Access opened':'Access survey underway',entrapment:patients.some(function(p){return p.neckRisk || p.critical;})?'Injury-related movement precautions':'No confirmed entrapment in telemetry',tools:access?'Extrication access recorded':'Tools available if access is required'},
        notes:'Ladder support at '+location+'. '+patients.length+' occupant(s); '+critical+' immediate, '+dead+' deceased. '+access+' access point(s) opened. '+(scene.lastTool || 'Crew is surveying vehicle access and coordinating with Engine and Medic 1.')+' Entrapment is not inferred solely from injury severity.'},
      engine:{title:'Automated scene safety report',answers:{traffic:'Responders coordinating traffic',vehicle:scene.lastTool || 'Stability survey underway',fire:input.fire?'Fire exposure recorded':'No fire exposure recorded'},notes:'Engine supports vehicle stabilization and safe access at '+location+'. '+(input.fire?'Recorded fire exposure warrants a hazard check.':'Continue checking for secondary hazards.')},
      ems:{title:'Automated crew report',answers:{access:access?'Access opened':'Access under review',resources:patients.length>1?'Multiple crews assigned':'Single patient response',triage:assessed+' of '+patients.length+' assessed'},notes:assessed+' patients assessed; '+critical+' immediate; '+dead+' deceased. Supporting medics manage passengers while the player operates Medic 1.'},
      tow:{title:'Automated recovery report',answers:{access:'Recovery staging under review',condition:response.totalLoss?'Winch/recovery likely':'Vehicle movement requires inspection',destination:response.vehicleDisposition==='impound'?'Impound holding':'Recovery holding'},notes:'Recovery disposition: '+(response.vehicleDisposition || 'pending')+'. Await patient clearance and scene release.'}
    };
  }
  var api={build:build};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BeamNGIncidentNarrative = api;
})(typeof window!=='undefined'?window:globalThis);
