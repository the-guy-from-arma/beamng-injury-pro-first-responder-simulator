const {test} = require('node:test');
const assert = require('node:assert/strict');
const {build} = require('../src/report-other-vehicles.js');

test('other vehicles group patients by car and retain zero readings and documented care', () => {
  const source = {
    vehicleId: 3,
    vehicles: {
      7: {id: 7, label: 'Capsule', occupancy: 'recorded', evidence: {deltaV: 10, peakG: 0}},
      8: {id: 8, label: 'Covet', occupancy: 'driver_only'}
    },
    patients: {
      driver: {key: 'driver', vehicleId: 3, vehicleLabel: 'Your vehicle', otherVehicle: false},
      'vehicle:7:R8A': {key: 'vehicle:7:R8A', seatLabel: 'Row 8', identity: {name: 'Jo Vega'}, age: 28,
        massKg: 64, restraint: 'Belted', vitals: {pulse: 0, respiration: 0, remainingMl: 4100},
        fieldCare: {collar: true}, chart: {handoff: {destination: 'Trauma center'},
          entries: [{title: 'Assessment', provider: 'Medic 1', time: 0}]}},
      'vehicle:7:driver': {key: 'vehicle:7:driver', seatLabel: 'Driver'},
      'vehicle:8:driver': {key: 'vehicle:8:driver', seatLabel: 'Driver'}
    }
  };
  const view = build(source, false, '7', 'vehicle:7:R8A');
  assert.deepEqual(view.vehicles.map(vehicle => vehicle.id), ['7', '8']);
  assert.deepEqual(view.vehicle.patients.map(patient => patient.seatLabel), ['Driver', 'Row 8']);
  assert.equal(view.vehicle.evidence.deltaVMph, 22.36936);
  assert.equal(view.vehicle.evidence.peakG, 0);
  assert.equal(view.patient.name, 'Jo Vega');
  assert.equal(view.patient.age, 28);
  assert.equal(view.patient.mass, 64);
  assert.equal(view.patient.vitals.pulse, 0);
  assert.equal(view.patient.vitals.respiration, 0);
  assert.equal(view.patient.vitals.remaining, 4100);
  assert.deepEqual(view.patient.treatment, ['Cervical collar']);
  assert.equal(view.patient.handoff, 'Trauma center');
  assert.equal(view.patient.careEntries[0].time, 0);
  assert.equal(build(source, false, '8', view.patientKey).patient.key, 'vehicle:8:driver');
});

test('legacy history can display a secondary driver with unavailable identity and telemetry', () => {
  const view = build({occupants: [
    {key: 'driver', label: 'Driver'},
    {key: 'vehicle:9:driver', vehicleId: 9, vehicleLabel: 'Pessima',
      label: 'Driver · Pessima', identity: {name: 'Simulated other-vehicle driver'}, vitals: {respiratory: 30}}
  ]}, true);
  assert.equal(view.vehicle.label, 'Pessima');
  assert.equal(view.patient.seatLabel, 'Driver');
  assert.equal(view.patient.name, '');
  assert.equal(view.patient.age, null);
  assert.equal(view.patient.vitals.respiration, 30);
  assert.equal(view.vehicle.evidence.deltaVMph, null);
  assert.match(view.vehicle.occupancy, /unknown/);
});

test('simplified traffic displays the configured car name when BeamNG provides it', () => {
  const view = build({otherVehicles: [{id: 7, model: 'simple_traffic', label: 'Simplified Traffic Vehicles',
    config: 'Bruckell Bastion Base', plate: 'TEST123'}]}, true);
  assert.equal(view.vehicle.label, 'Bruckell Bastion Base');
  assert.equal(view.vehicle.plate, 'TEST123');
  assert.equal(view.vehicle.config, null);
});
