const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');
const catalog = require('../src/ems-traffic.json');

function start(disk) {
  const watchers = {};
  const ems = {};
  const scope = {
    response: { active: true, atScene: true, elapsed: 16, recordKey: 'crash-1', incidentId: 1,
      units: { police: { status: 'on_scene' } } },
    reportSeats: [{ key: 'driver', label: 'Driver' }, { key: 'rearLeft', label: 'Rear left' }],
    $on(name, listener) { watchers[name] = listener; },
    $watch() {}
  };
  const context = {
    scope, ems,
    occupantSeats: scope.reportSeats,
    activeOccupants: { driver: { age: 38 }, rearLeft: { age: 22 } },
    reportVehicle: { id: 10, plate: '123 ABC', name: 'Cherrier Vivace' },
    reportVehicleId: () => 10,
    requestReportVehicle() {},
    recordCrash() {},
    injuryEffectsStorage: {},
    injuryEffectsApi: {
      readPreference: (_, key, fallback) => disk.get(key) ?? fallback,
      savePreference: (_, key, value) => disk.set(key, JSON.parse(JSON.stringify(value)))
    }
  };
  runInNewContext(readFileSync(require.resolve('../src/ems-units.js'), 'utf8')
    .replace('__INJURY_TRAFFIC_CATALOG__', JSON.stringify(catalog)), context);
  return { scope, ems, rotate: context.rotateOccupantIdentities };
}

test('a selected observation and multiple traffic items are saved against a generated occupant', () => {
  const { scope, ems } = start(new Map());
  scope.emsSelectUnit('police');
  scope.emsChooseObservation('scene', 'Road closed');
  ems.unitForms.police.notes = 'Right lane open to responders.';
  scope.emsSaveUnitAssessment();
  assert.equal(ems.unitForms.police.saved.answers.scene, 'Road closed');
  assert.equal(ems.unitForms.police.saved.notes, 'Right lane open to responders.');
  assert.match(ems.citation.vehicle, /123 ABC/);
  for (const category of ['Speeding', 'DUI / DWI']) {
    scope.emsCitationCategory(category);
    const entry = catalog[category].find(item => category === 'Speeding' || item[0].startsWith('DWI'));
    scope.emsCitationViolation(entry);
    ems.citation.source = 'Officer observation';
    scope.emsCitationAdd();
    assert.equal(ems.citation.items.at(-1).amount, entry[1]);
  }
  scope.emsIssueCitation();
  assert.equal(ems.citations[0].items.length, 2);
  assert.equal(ems.citations[0].subject.id, ems.identities[0].person.id);
  assert.equal(ems.citations[0].incident, 'crash-1');
});

test('identities survive HUD reload and rotate together while existing citations retain their original subject', () => {
  const disk = new Map();
  const first = start(disk);
  first.scope.emsSelectUnit('police');
  const ids = first.ems.identities.map(entry => entry.person.id).join(',');
  const next = start(disk);
  next.scope.emsSelectUnit('police');
  assert.equal(next.ems.identities.map(entry => entry.person.id).join(','), ids);
  next.scope.emsCitationViolation(catalog.Speeding[0]);
  next.ems.citation.evidence = 'Radar reading';
  next.scope.emsCitationAdd();
  next.scope.emsIssueCitation();
  const originalId = next.ems.citations[0].subject.id;
  next.rotate();
  assert.ok(next.ems.identities.every(entry => !ids.split(',').includes(entry.person.id)));
  assert.equal(next.ems.citations[0].subject.id, originalId);
});

test('the imported catalog includes road DUI/DWI and excludes the unrelated catalogs', () => {
  assert.ok(catalog['DUI / DWI'].some(([name]) => /^DUI/.test(name)));
  assert.ok(catalog['DUI / DWI'].some(([name]) => /^DWI/.test(name)));
  assert.ok(catalog['Warnings · Traffic'].every(([, fine]) => fine === 0));
  assert.ok(!Object.values(catalog).flat().some(([name]) => /Boating|Chop Shop|Public Intoxication|Public Urination/i.test(name)));
});
