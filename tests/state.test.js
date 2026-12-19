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

/* Collection live calculation and quota threshold */
let s = S.createDefaultState();
const asariBodies = data.SYSTEMS.flatMap(sys => sys.bodies).filter(b => b.yields.asari);
let expected = 0;
for (const b of asariBodies) {
  s = S.setBodyDone(s, b.id, true);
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

/* Export & Import round-trip + deduplication + invalid ID filtering */
let rich = S.createDefaultState();
rich.edition = 'original';
rich.background = 'earthborn';
rich.theme = 'dark';
rich.notes = 'Save Wrex & Jeong';
rich = S.setMissionDone(rich, 'main_eden_prime', true);
rich = S.setMissionAcquired(rich, 'unc_distress_call', true);
rich = S.setBodyDone(rich, 'phoenix_tuntau', true);
rich = S.setKeeperDone(rich, 'k_tower_chorban', true);

const json = S.exportSaveJson(rich);
const parsed = S.parseImportJson(json, data);
assert.deepEqual(parsed, rich);

/* Dedup & unknown IDs stripped cleanly */
const noisy = JSON.parse(json);
noisy.missionsDone.push('main_eden_prime', 'not_a_real_id');
noisy.bodiesDone.push('phoenix_tuntau', 'fake_planet');
const cleaned = S.parseImportJson(JSON.stringify(noisy), data);
assert.deepEqual(cleaned.missionsDone, ['main_eden_prime']);
assert.deepEqual(cleaned.bodiesDone, ['phoenix_tuntau']);

/* Invalid JSON & wrong format throw */
assert.throws(() => S.parseImportJson('{bad json', data), /not valid JSON/i);
assert.throws(() => S.parseImportJson('{"format":"wrong","version":1}', data), /Unsupported save file/i);
assert.throws(() => S.parseImportJson('[]', data), /JSON object/i);
assert.throws(() => S.parseImportJson('x'.repeat(S.MAX_IMPORT_BYTES + 1), data), /too large/i);

console.log('state.test.js passed');
