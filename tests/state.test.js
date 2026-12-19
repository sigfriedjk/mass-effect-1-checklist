'use strict';
const assert = require('node:assert/strict');
const data = require('../data.js');
const S = require('../state.js');

/* Default state & round-trip */
const def = S.createDefaultState();
assert.equal(def.edition, 'legendary');
assert.equal(def.includePinnacleMod, false);
assert.equal(def.background, 'all');
assert.equal(def.theme, 'system');
assert.equal(def.showSquadTips, true);
assert.equal(def.currentLocation, '');
assert.deepEqual(def.bodyItemsDone, []);

/* Visibility rules: Pinnacle Station */
const pinMission = data.MISSIONS.find(m => m.id === 'dlc_pinnacle_combat');
const pinBody = data.SYSTEMS.find(s => s.id === 'phoenix').bodies.find(b => b.id === 'phoenix_pinnacle');
assert.equal(S.isMissionVisible(pinMission, def), false);
assert.equal(S.isBodyVisible(pinBody, def), false);

const leModState = { ...def, includePinnacleMod: true };
assert.equal(S.isMissionVisible(pinMission, leModState), true);
assert.equal(S.isBodyVisible(pinBody, leModState), true);

const origState = { ...def, edition: 'original' };
assert.equal(S.isMissionVisible(pinMission, origState), true);
assert.equal(S.isBodyVisible(pinBody, origState), true);

/* Keepers target changes by edition */
assert.equal(S.computeProgress(def, data).keepers.needed, 20);
assert.equal(S.computeProgress(origState, data).keepers.needed, 21);

/* Background filtering */
const bgCount = st => data.MISSIONS.filter(m => m.background && S.isMissionVisible(m, st)).length;
assert.equal(bgCount(def), 3);
assert.equal(bgCount({ ...def, background: 'spacer' }), 1);
assert.equal(bgCount({ ...def, background: 'colonist' }), 1);

/* getBodyCollectibles */
const chohe = data.SYSTEMS.find(s => s.id === 'cacus').bodies.find(b => b.id === 'cacus_chohe');
const choheItems = S.getBodyCollectibles(chohe, data);
assert.equal(choheItems.length, 5, 'Chohe should have 5 surface collectibles (3 Asari, 1 Heavy, 1 Rare)');
assert.deepEqual(choheItems.map(i => i.label), [
  'Asari Writing #1',
  'Asari Writing #2',
  'Asari Writing #3',
  'Heavy Metal',
  'Rare Element'
]);

const antibaar = data.SYSTEMS.find(s => s.id === 'tereshkova').bodies.find(b => b.id === 'tereshkova_antibaar');
const antibaarItems = S.getBodyCollectibles(antibaar, data);
assert.equal(antibaarItems.length, 4, 'Antibaar should have 4 surface collectibles (1 Prothean, 1 Heavy, 2 Light)');

const orbitalBody = data.SYSTEMS.find(s => s.id === 'athens').bodies.find(b => b.id === 'athens_circe');
assert.equal(S.getBodyCollectibles(orbitalBody, data).length, 0, 'Orbital survey bodies should return 0 Mako items');

/* Partial Mako checking & 2-way sync */
let ms = S.createDefaultState();
ms = S.setBodyItemDone(ms, 'cacus_chohe', choheItems[0].id, true, data);
assert.equal(ms.bodiesDone.includes('cacus_chohe'), false, 'Partial items must not mark planet done');
let mp = S.computeProgress(ms, data);
assert.equal(mp.collections.find(c => c.id === 'asari').found, 1);
assert.deepEqual(mp.bodyItemProgress.cacus_chohe, { done: 1, total: 5 });

for (let i = 1; i < choheItems.length; i++) {
  ms = S.setBodyItemDone(ms, 'cacus_chohe', choheItems[i].id, true, data);
}
assert.equal(ms.bodiesDone.includes('cacus_chohe'), true, 'Checking all surface items marks planet done');
mp = S.computeProgress(ms, data);
assert.equal(mp.collections.find(c => c.id === 'asari').found, 3);
assert.deepEqual(mp.bodyItemProgress.cacus_chohe, { done: 5, total: 5 });

ms = S.setBodyItemDone(ms, 'cacus_chohe', choheItems[2].id, false, data);
assert.equal(ms.bodiesDone.includes('cacus_chohe'), false, 'Unchecking 1 surface item removes planet from bodiesDone');
mp = S.computeProgress(ms, data);
assert.equal(mp.collections.find(c => c.id === 'asari').found, 2);

/* setBodyDone 2-way sync */
ms = S.setBodyDone(ms, 'cacus_chohe', true, data);
assert.equal(ms.bodyItemsDone.length, 5);
ms = S.setBodyDone(ms, 'cacus_chohe', false, data);
assert.equal(ms.bodyItemsDone.length, 0);
assert.equal(ms.bodiesDone.includes('cacus_chohe'), false);

/* Collection live calculation and quota threshold */
let s = S.createDefaultState();
const asariBodies = data.SYSTEMS.flatMap(sys => sys.bodies).filter(b => b.yields.asari);
let expected = 0;
for (const b of asariBodies) {
  s = S.setBodyDone(s, b.id, true, data);
  expected += b.yields.asari;
  const col = S.computeProgress(s, data).collections.find(c => c.id === 'asari');
  assert.equal(col.found, expected);
  assert.equal(col.quotaMet, expected >= 10);
}
assert.equal(expected, 16);

/* Keepers quota flip at 20 (LE1) vs 21 (Original) */
let ks = S.createDefaultState();
for (let i = 0; i < 20; i++) {
  ks = S.setKeeperDone(ks, data.KEEPERS[i].id, true);
}
assert.equal(S.computeProgress(ks, data).keepers.quotaMet, true);
assert.equal(S.computeProgress({ ...ks, edition: 'original' }, data).keepers.quotaMet, false);
ks = S.setKeeperDone(ks, data.KEEPERS[20].id, true);
assert.equal(S.computeProgress({ ...ks, edition: 'original' }, data).keepers.quotaMet, true);

/* Export & Import round-trip + new fields + deduplication + invalid ID filtering */
let rich = S.createDefaultState();
rich.edition = 'original';
rich.background = 'earthborn';
rich.theme = 'dark';
rich.showSquadTips = false;
rich.currentLocation = 'body:tereshkova_antibaar';
rich.notes = 'Save Wrex & Jeong';
rich = S.setMissionDone(rich, 'main_eden_prime', true);
rich = S.setMissionAcquired(rich, 'unc_distress_call', true);
rich = S.setBodyDone(rich, 'phoenix_tuntau', true, data);
rich = S.setKeeperDone(rich, 'k_tower_chorban', true);

const json = S.exportSaveJson(rich);
const parsed = S.parseImportJson(json, data);
assert.deepEqual(parsed, rich);

/* Legacy v1 save hydration (missing bodyItemsDone, showSquadTips, currentLocation) */
const legacy = {
  format: S.FORMAT,
  version: S.VERSION,
  edition: 'legendary',
  includePinnacleMod: false,
  background: 'all',
  theme: 'dark',
  missionsDone: ['main_eden_prime'],
  missionsAcquired: [],
  bodiesDone: ['phoenix_tuntau'],
  keepersDone: [],
  notes: 'old save'
};
const hydrated = S.parseImportJson(JSON.stringify(legacy), data);
assert.equal(hydrated.showSquadTips, true);
assert.equal(hydrated.currentLocation, '');
assert.equal(hydrated.bodyItemsDone.length, 3, 'Tuntau legacy save should hydrate 3 Mako items');
assert.equal(S.computeProgress(hydrated, data).collections.find(c => c.id === 'asari').found, 1);

/* Dedup & unknown IDs / invalid currentLocation stripped cleanly */
const noisy = JSON.parse(json);
noisy.missionsDone.push('main_eden_prime', 'not_a_real_id');
noisy.bodiesDone.push('phoenix_tuntau', 'fake_planet');
noisy.currentLocation = 'body:does_not_exist';
const cleaned = S.parseImportJson(JSON.stringify(noisy), data);
assert.deepEqual(cleaned.missionsDone, ['main_eden_prime']);
assert.deepEqual(cleaned.bodiesDone, ['phoenix_tuntau']);
assert.equal(cleaned.currentLocation, '');

/* Invalid JSON & wrong format throw */
assert.throws(() => S.parseImportJson('{bad json', data), /not valid JSON/i);
assert.throws(() => S.parseImportJson('{"format":"wrong","version":1}', data), /Unsupported save file/i);
assert.throws(() => S.parseImportJson('[]', data), /JSON object/i);
assert.throws(() => S.parseImportJson('x'.repeat(S.MAX_IMPORT_BYTES + 1), data), /too large/i);

console.log('state.test.js passed');
