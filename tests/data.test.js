'use strict';
const assert = require('node:assert/strict');
const data = require('../data.js');

/* Unique IDs across missions, systems, bodies, and Keepers */
function assertUnique(items, label) {
  const seen = new Set();
  for (const item of items) {
    assert.ok(item.id && typeof item.id === 'string', `${label} entry missing string id`);
    assert.ok(!seen.has(item.id), `Duplicate ${label} id: ${item.id}`);
    seen.add(item.id);
  }
  return seen;
}

const missionIds = assertUnique(data.MISSIONS, 'mission');
const systemIds = assertUnique(data.SYSTEMS, 'system');
const allBodies = data.SYSTEMS.flatMap(s => s.bodies);
assertUnique(allBodies, 'body');
assertUnique(data.KEEPERS, 'keeper');

/* Exact counts */
assert.equal(data.KEEPERS.length, 21, 'Should have exactly 21 Citadel Keepers');
assert.equal(data.SYSTEMS.length, 41, 'Should have 41 star systems across 17 clusters');

const clusters = new Set(data.SYSTEMS.map(s => s.cluster));
assert.equal(clusters.size, 17, 'Should have 17 clusters');

/* Collectible totals reconciliation */
const totals = {
  asari: 0,
  medallion: 0,
  idTag: 0,
  prothean: 0,
  insignia: 0,
  gas: 0,
  heavy: 0,
  light: 0,
  rare: 0
};
for (const b of allBodies) {
  for (const [k, v] of Object.entries(b.yields || {})) {
    assert.ok(k in totals, `Unknown yield key "${k}" on body ${b.id}`);
    assert.ok(Number.isInteger(v) && v > 0, `Invalid yield count ${v} for ${k} on ${b.id}`);
    totals[k] += v;
  }
}

assert.deepEqual(totals, {
  asari: 16,
  medallion: 12,
  idTag: 4,
  prothean: 10,
  insignia: 17,
  gas: 10,
  heavy: 34,
  light: 34,
  rare: 36
});

/* Verify COLLECTIONS metadata matches summed yields */
for (const col of data.COLLECTIONS) {
  assert.equal(col.total, totals[col.id], `COLLECTION ${col.id} total mismatch`);
  assert.ok(col.needed <= col.total, `COLLECTION ${col.id} needed exceeds total`);
  assert.ok(typeof col.singular === 'string' && col.singular.trim().length > 0, `COLLECTION ${col.id} missing singular label`);
}

/* Verify mission category integrity */
const validPeriods = new Set(data.PERIODS.map(p => p.id));
const validAreas = new Set(data.AREAS.map(a => a.id));
const validCutoffs = new Set(data.CUTOFFS.map(c => c.id));
const validUnlock = new Set(data.UNLOCK_PERIODS.map(u => u.id));
const validFoundAreas = new Set(['citadel', 'feros', 'noveria']);

for (const m of data.MISSIONS) {
  assert.ok(validPeriods.has(m.period), `Invalid period ${m.period} on ${m.id}`);
  assert.ok(validAreas.has(m.area), `Invalid area ${m.area} on ${m.id}`);
  assert.ok(validCutoffs.has(m.cutoff), `Invalid cutoff ${m.cutoff} on ${m.id}`);
  if (m.foundArea !== undefined && m.foundArea !== null) {
    assert.ok(validFoundAreas.has(m.foundArea), `Invalid foundArea ${m.foundArea} on ${m.id}`);
  }
  if (m.systemId) {
    assert.ok(systemIds.has(m.systemId), `Invalid systemId ${m.systemId} on ${m.id}`);
  }
}

/* Verify body cross-references and wiki URLs */
for (const s of data.SYSTEMS) {
  assert.ok(validUnlock.has(s.unlockPeriod), `Invalid unlockPeriod ${s.unlockPeriod} on ${s.id}`);
  for (const b of s.bodies) {
    if (b.assignmentId) {
      assert.ok(missionIds.has(b.assignmentId), `Invalid assignmentId ${b.assignmentId} on body ${b.id}`);
    }
    if (b.wikiUrl) {
      assert.match(b.wikiUrl, /^https:\/\/[^\s'"]+$/, `Malformed wikiUrl on ${b.id}: ${b.wikiUrl}`);
    }
  }
}

/* Verify Pinnacle Station marked original-only */
const pinnacleMissions = data.MISSIONS.filter(m => m.area === 'pinnacle');
assert.equal(pinnacleMissions.length, 3, 'Should have 3 Pinnacle Station assignments');
for (const pm of pinnacleMissions) assert.equal(pm.edition, 'original');

/* Verify Noveria: Lorik Qui'in and 8 main story missions present */
assert.ok(missionIds.has('nov_lorik_quiin'), 'Should include Noveria: Lorik Qui\'in');
assert.equal(data.MISSIONS.filter(m => m.kind === 'main').length, 8, 'Should include 8 main story missions');

/* Verify 3 distinct background quests */
const bgQuests = data.MISSIONS.filter(m => m.background);
assert.deepEqual(new Set(bgQuests.map(m => m.background)), new Set(['colonist', 'spacer', 'earthborn']));

/* Verify key spreadsheet fixes */
assert.ok(allBodies.some(b => b.id === 'grissom_zaherux' && b.name === 'Zaherux' && b.yields.light === 1));
assert.ok(allBodies.some(b => b.id === 'herschel_asteroid' && b.name === 'Rocky Asteroid' && b.yields.heavy === 1));
const ontarom = allBodies.find(b => b.id === 'newton_ontarom');
assert.equal(ontarom.wikiUrl, 'https://masseffect.fandom.com/wiki/Ontarom');

/* Verify SQUAD_GUIDE covers core planets & hubs */
const guideText = data.SQUAD_GUIDE.map(g => g.title).join(' | ');
for (const keyword of ['Therum', 'Noveria', 'Feros', 'Virmire', 'Citadel', 'UNC:', 'Ilos']) {
  assert.ok(guideText.includes(keyword), `SQUAD_GUIDE missing ${keyword}`);
}

/* Verify Citadel district labels match KEEPERS districts */
const validDistricts = new Set(data.KEEPERS.map(k => k.district));
const districted = data.MISSIONS.filter(m => m.district);
assert.ok(districted.length >= 25, 'Expected Citadel missions to carry district tags');
for (const m of districted) {
  assert.ok(validDistricts.has(m.district), `Invalid district "${m.district}" on ${m.id}`);
}

/* Verify Wrex softDeadline & alignment exclusive group */
const wrex = data.MISSIONS.find(m => m.id === 'sq_wrex');
assert.ok(wrex && typeof wrex.softDeadline === 'string' && wrex.softDeadline.includes('Virmire'));
const alignGroup = data.MISSIONS.filter(m => m.exclusiveGroup === 'alignment_80');
assert.deepEqual(new Set(alignGroup.map(m => m.id)), new Set(['unc_besieged_base', 'unc_negotiation']));

console.log(`data.test.js passed (${data.MISSIONS.length} missions, ${data.SYSTEMS.length} systems, ${allBodies.length} bodies, ${data.KEEPERS.length} Keepers)`);
