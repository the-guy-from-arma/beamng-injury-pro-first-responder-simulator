const {readFileSync} = require('node:fs');
const {runInNewContext} = require('node:vm');
const assert = require('node:assert/strict');
const {test} = require('node:test');

test('a bus supplies independent seats by row without changing car seat settings', () => {
  const source = readFileSync(require.resolve('../src/cabin-seats.js'), 'utf8');
  const carSeats = [{key: 'driver'}, {key: 'frontRight'}, {key: 'rearLeft'}, {key: 'rearRight'}];
  const scope = {settings: {seats: {rearLeft: {occupied: true}}, gear: {}}, injuryOccupantEditor: {key: 'driver'}};
  const profiles = new Set();
  const context = {
    scope, SEAT_DEFS: carSeats, window: {}, syncTierFromGear() {},
    ensureOccupantProfile(key) { profiles.add(key); },
    seatDef(key) { return context.SEAT_DEFS.find(seat => seat.key === key); }
  };
  runInNewContext(source, context);
  const ids = ['1LA', '1LB', '1RA', '1RB', '2LW', '2LA', '2RA', '2RW', '8LW', '8LA', '8C', '8RA', '8RW'];
  const info = {objID: 12, cabin: {seats: ids.map(id => ({id}))}};
  context.applyCabinSeats(info);
  assert.equal(scope.injuryEffectsSeats.length, ids.length + 1);
  assert.equal(profiles.size, ids.length);
  assert.equal(info.rearSeats, ids.length);
  assert.equal(scope.injuryCabinRows[2].seats.find(seat => seat.short === '8C').column, 4);
  assert.equal(scope.injuryEffectsSeats.find(seat => seat.key === 'bus_2LA').label, 'Row 2 left aisle');
  assert.equal(scope.settings.gear.bus_2LA.gear, 'none');
  scope.settings.seats.bus_1LB.occupied = true;
  assert.equal(scope.settings.seats.bus_1LA.occupied, false);
  scope.injuryOccupantEditor.key = 'bus_1LB';
  context.applyCabinSeats({objID: 13});
  assert.deepEqual(Array.from(scope.injuryEffectsSeats), carSeats);
  assert.equal(scope.injuryOccupantEditor.key, 'driver');
  assert.equal(scope.settings.seats.rearLeft.occupied, true);
  context.applyCabinSeats(info);
  assert.equal(scope.settings.seats.bus_1LB.occupied, true);
  context.applyCabinSeats({objID: 14, cabin: {seats: [
    {id: 'capsule_l01a', deck: 'lower', row: 1, letter: 'A', x: -0.9, y: 1.9},
    {id: 'capsule_u01a', deck: 'upper', row: 1, letter: 'A', x: 0.25, y: -4.8, stockOccupant: true}
  ]}});
  assert.deepEqual(Array.from(scope.injuryCabinDecks, deck => deck.key), ['lower', 'upper']);
  assert.equal(scope.injuryCabinRows[0].seats[0].label, 'Lower deck · Seat 1A');
  assert.equal(scope.injuryCabinRows[1].seats[0].stockOccupant, true);
  scope.selectInjuryCabinDeck('upper');
  assert.equal(scope.injuryOccupantEditor.key, 'bus_capsule_u01a');
  assert.equal(scope.injuryOccupantEditor.deck, 'upper');
});
