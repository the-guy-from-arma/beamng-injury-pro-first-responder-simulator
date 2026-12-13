(function (root) {
  'use strict';

  function otherPatientVehicleId(patient) {
    if (!patient || patient.otherVehicle === false) return '';
    var key = /^vehicle:([^:]+):/.exec(patient.key || '');
    var id = patient.vehicleId;
    if (key) return key[1];
    return id != null && (patient.otherVehicle || patient.vehicleLabel) ? String(id) : '';
  }

  function list(value) {
    return value && typeof value === 'object' ? Object.values(value).filter(Boolean) : [];
  }

  function snapshotVehicles(response) {
    return list(response.vehicles).filter(function (vehicle) {
      return vehicle.id != null && String(vehicle.id) !== String(response.vehicleId);
    }).map(function (vehicle) {
      return Object.assign({}, vehicle, { evidence: Object.assign({}, vehicle.evidence) });
    });
  }

  function measured(value, fallback) {
    return Number.isFinite(value) ? value : Number.isFinite(fallback) ? fallback : null;
  }

  function humanize(value) {
    return typeof value === 'string' ? value.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ')
      .replace(/^./, function (letter) { return letter.toUpperCase(); }) : '';
  }

  var occupancyLabels = {
    recorded: 'Recorded cabin roster',
    native: 'Driver and occupied seats reported by BeamNG',
    driver_only: 'Modeled driver · passenger occupancy unknown'
  };
  var dispositionLabels = {
    awaiting_ems: 'Awaiting EMS', handed_off: 'Hospital handoff complete', doa: 'Deceased on arrival',
    died_after_arrival: 'Died during scene care'
  };
  var treatmentLabels = {
    bleeding: 'Bleeding control', tourniquet: 'Tourniquet', collar: 'Cervical collar',
    bleedingDressing: 'Wound dressing', bleedingPacking: 'Wound packing', dressingSite: 'Wound dressing',
    breathing: 'Breathing support', ventilation: 'Assisted ventilation', limb: 'Limb stabilization',
    iv: 'IV access'
  };

  function treatmentDetails(care) {
    return Object.keys(treatmentLabels).filter(function (key) { return !!care[key]; })
      .map(function (key) { return treatmentLabels[key]; }).filter(function (label, index, all) {
        return all.indexOf(label) === index;
      }).concat(care.fluidMl > 0 ? ['IV fluids · ' + Math.round(care.fluidMl) + ' mL'] : [],
        list(care.medications).filter(function (entry) { return entry.drug; }).map(function (entry) {
          return humanize(entry.drug) + (entry.route ? ' · ' + entry.route : '');
        }));
  }

  function patientModel(patient, assignment, archived) {
    var identity = patient.identity || {};
    var name = identity.name;
    var vitals = patient.vitals || {};
    var chart = patient.chart || {};
    var handoff = chart.handoff || patient.handoff || {};
    var state = patient.outcome || patient.state;
    var dead = patient.dead || patient.fieldCare && patient.fieldCare.medicalDeath;
    var arrest = patient.arrest || vitals.arrest || vitals.status === 'arrest';
    return {
      key: patient.key,
      recordedPatient: archived ? patient : null,
      seatLabel: patient.seatLabel || (patient.label || 'Occupant').split(' · ')[0],
      name: name === 'Simulated other-vehicle driver' ? '' : name,
      age: measured(patient.age, identity.age), mass: measured(patient.mass, patient.massKg),
      restraint: patient.restraint, identityId: identity.id, birthDate: identity.birthDate,
      status: dead ? 'Deceased' : arrest ? 'Cardiac arrest' : patient.priority || patient.status,
      source: 'Game injury estimate from the recorded vehicle impact',
      provider: (assignment || patient.assignment || {}).provider,
      summary: patient.summary, cause: patient.cause || patient.deathCause || patient.coroner && patient.coroner.cause,
      disposition: dispositionLabels[state] || humanize(state),
      handoff: [handoff.destination, handoff.priority].filter(Boolean).join(' · '),
      findings: list(patient.findings).filter(function (finding) { return !!finding.title; }).map(function (finding) {
        return { title: finding.title, severity: finding.severity, region: humanize(finding.region),
          description: finding.description, cause: finding.cause };
      }),
      vitals: {
        pulse: measured(vitals.pulse), oxygen: measured(vitals.oxygen),
        respiration: measured(vitals.respiration, vitals.respiratory),
        systolic: measured(vitals.systolic), diastolic: measured(vitals.diastolic),
        lost: measured(vitals.lost, vitals.lostMl), remaining: measured(vitals.remaining, vitals.remainingMl),
        bleed: measured(vitals.bleed)
      },
      treatment: treatmentDetails(patient.treatment || patient.fieldCare || {}),
      careEntries: list(chart.entries).map(function (entry) {
        return { title: entry.title, text: entry.text, provider: entry.provider, time: measured(entry.time) };
      })
    };
  }

  function build(source, archived, vehicleId, patientKey, assignments) {
    source = source || {};
    var primaryId = archived ? '' : String(source.vehicleId);
    var group = new Map();
    function addVehicle(id, vehicle) {
      var evidence = vehicle.evidence || {};
      var mph = measured(evidence.deltaVMph);
      if (mph === null && Number.isFinite(evidence.deltaV)) mph = evidence.deltaV * 2.236936;
      var method = evidence.method === 'engine' ? (mph === null ? 'Contact confirmed by BeamNG.'
        : 'Contact confirmed by BeamNG. Speed change uses game-engine samples.')
        : mph !== null || Number.isFinite(evidence.peakG) ? 'Recorded contact telemetry' : '';
      var trafficName = vehicle.model === 'simple_traffic' && vehicle.config;
      var model = { id: id, label: trafficName || vehicle.label || vehicle.vehicleLabel || 'Vehicle ' + id,
        model: trafficName ? null : vehicle.model, config: trafficName ? null : vehicle.config, plate: vehicle.plate, patients: [],
        occupancy: occupancyLabels[vehicle.occupancy],
        evidence: { deltaVMph: mph, peakG: measured(evidence.peakG), method: method }
      };
      group.set(id, model);
      return model;
    }
    (archived ? list(source.otherVehicles) : snapshotVehicles(source)).forEach(function (vehicle) {
      if (vehicle.id != null && String(vehicle.id) !== primaryId) addVehicle(String(vehicle.id), vehicle);
    });
    list(archived ? source.occupants : source.patients).forEach(function (patient) {
      var id = otherPatientVehicleId(patient);
      if (!id || id === primaryId || !patient.key) return;
      var vehicle = group.get(id) || addVehicle(id, { vehicleLabel: patient.vehicleLabel, evidence: patient.evidence });
      if (!vehicle.patients.some(function (seat) { return seat.key === patient.key; })) {
        vehicle.patients.push(patientModel(patient, assignments && assignments[patient.key], archived));
      }
    });
    var vehicles = Array.from(group.values());
    vehicles.forEach(function (vehicle) {
      vehicle.patients.sort(function (a, b) {
        return Number(!/:driver$/.test(a.key)) - Number(!/:driver$/.test(b.key));
      });
      if (!vehicle.occupancy && vehicle.patients.length) {
        vehicle.occupancy = vehicle.patients.length === 1 ? occupancyLabels.driver_only : 'Saved occupant records';
      }
    });
    var vehicle = group.get(vehicleId) || vehicles[0];
    var patient = vehicle && (vehicle.patients.find(function (item) { return item.key === patientKey; }) || vehicle.patients[0]);
    return { vehicles: vehicles, vehicle: vehicle, patient: patient, archived: !!archived,
      vehicleId: vehicle && vehicle.id, patientKey: patient && patient.key };
  }

  var api = { otherPatientVehicleId: otherPatientVehicleId, snapshotVehicles: snapshotVehicles, build: build };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BeamNGOtherVehicles = api;
})(typeof window !== 'undefined' ? window : globalThis);
