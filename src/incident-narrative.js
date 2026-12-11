(function (root) {
  'use strict';
  function build(input) {
    var response = input.response || {}, patients = Object.values(response.patients || {});
    var impacts = input.impacts || {}, person = input.driver || {}, profile = input.profile || {};
    var assessed = patients.filter(function (p) { return p.assessed; }).length;
    var dead = patients.filter(function (p) { return p.dead; }).length;
    var critical = patients.filter(function (p) { return p.priority === 'Immediate'; }).length;
    var location = response.location || 'the crash scene';
    var facts = ['At ' + location + ', crews attended ' + (input.vehicle || 'the involved vehicle') +
      ' with ' + patients.length + ' recorded occupant(s).'];
    if (Number.isFinite(impacts.approach)) facts.push('The recorder captured an approach speed of ' + Math.round(impacts.approach) + ' mph.');
    if (impacts.direction) facts.push('The dominant recorded impact was ' + impacts.direction + '.');
    if (Number.isFinite(impacts.deltaV)) facts.push('Recorded change in velocity was ' + impacts.deltaV.toFixed(1) + ' mph; this is distinct from approach speed.');
    if (Number.isFinite(impacts.peak)) facts.push('Peak recorded load was ' + Math.round(impacts.peak) + ' g across ' + (impacts.pulseCount || 0) + ' recorded impact pulse(s).');
    var rolls = (impacts.captures || []).reduce(function (n, c) { return Math.max(n, c.roll || 0); }, 0);
    if (rolls) facts.push('Rollover telemetry recorded ' + rolls + ' quarter-turn(s).');
    facts.push('The simulated driver is ' + (person.name || 'not yet identified') +
      (profile.age ? ', age ' + profile.age : '') + '. ' + (profile.belted === false ? 'The occupant profile records no seat belt.' :
      profile.belted === true ? 'The occupant profile records a seat belt.' : 'Restraint use has not been established.'));
    patients.forEach(function (p) {
      facts.push(p.label + ': ' + (p.dead ? (p.doa ? 'deceased before medic arrival' : 'died during response') :
        p.state === 'handed_off' ? 'hospital handoff complete' : p.arrest ? 'cardiac arrest' : p.priority || 'assessment pending') +
        '. ' + (p.assessed && p.summary ? p.summary + ' ' : '') +
        (p.dead && p.cause ? 'Recorded outcome: ' + p.cause + '. ' : '') +
        (p.fieldCare && p.fieldCare.tourniquet ? 'Limb bleeding control recorded. ' : '') +
        (p.fieldCare && p.fieldCare.iv ? 'IV care recorded. ' : ''));
    });
    facts.push('Investigation remains evidence-led: recorder data alone does not establish fault, intoxication, distraction, or a witness account. No unsupported allegation is entered.');
    var scene=response.scene || {};
    var access=Object.keys(scene.openDoors || {}).length;
    return {
      police:{title:'Automated crash investigation',answers:{scene:response.clearingTraffic?'Traffic control in progress':'Scene resources deployed',evidence:'Recorder and occupant records',disposition:'Investigation open'},notes:facts.join(' ')},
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
