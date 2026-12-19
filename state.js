/* Pure state, validation, visibility filtering, progress & JSON save helpers (UMD). */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'me1-checklist-v1';
  const FORMAT = 'me1-checklist-save';
  const VERSION = 1;
  const MAX_IMPORT_BYTES = 1000000;
  const MAX_NOTES_LENGTH = 4000;

  const VALID_EDITIONS = new Set(['legendary', 'original']);
  const VALID_BACKGROUNDS = new Set(['all', 'colonist', 'spacer', 'earthborn']);
  const VALID_THEMES = new Set(['system', 'light', 'dark']);
  const VALID_HUB_LOCATIONS = new Set(['hub:citadel', 'hub:normandy']);

  function createDefaultState() {
    return {
      format: FORMAT,
      version: VERSION,
      edition: 'legendary',
      includePinnacleMod: false,
      background: 'all',
      theme: 'system',
      showSquadTips: true,
      currentLocation: '',
      missionsDone: [],
      missionsAcquired: [],
      bodiesDone: [],
      bodyItemsDone: [],
      keepersDone: [],
      notes: ''
    };
  }

  function cloneState(state) {
    return {
      format: FORMAT,
      version: VERSION,
      edition: state.edition,
      includePinnacleMod: Boolean(state.includePinnacleMod),
      background: state.background,
      theme: state.theme,
      showSquadTips: state.showSquadTips !== false,
      currentLocation: typeof state.currentLocation === 'string' ? state.currentLocation : '',
      missionsDone: [...state.missionsDone],
      missionsAcquired: [...state.missionsAcquired],
      bodiesDone: [...state.bodiesDone],
      bodyItemsDone: Array.isArray(state.bodyItemsDone) ? [...state.bodyItemsDone] : [],
      keepersDone: [...state.keepersDone],
      notes: state.notes || ''
    };
  }

  function getBodyCollectibles(body, data) {
    if (!body || body.bodyType !== 'land') return [];
    const items = [];
    for (const col of data.COLLECTIONS) {
      const count = (body.yields && body.yields[col.id]) || 0;
      if (count <= 0) continue;
      const singular = col.singular || col.shortLabel || col.label;
      for (let i = 1; i <= count; i += 1) {
        items.push({
          id: `${body.id}::${col.id}:${i}`,
          bodyId: body.id,
          yieldKey: col.id,
          index: i,
          count,
          label: count > 1 ? `${singular} #${i}` : singular
        });
      }
    }
    if (body.assignmentId) {
      items.push({
        id: `${body.id}::site:1`,
        bodyId: body.id,
        yieldKey: 'site',
        isSite: true,
        assignmentId: body.assignmentId,
        index: 1,
        count: 1,
        label: `Mission site · ${body.assignmentLabel || body.assignmentId}`
      });
    }
    return items;
  }

  function findBody(bodyId, data) {
    if (!data || !Array.isArray(data.SYSTEMS)) return null;
    for (const sys of data.SYSTEMS) {
      for (const b of sys.bodies) {
        if (b.id === bodyId) return b;
      }
    }
    return null;
  }

  function collectValidIds(data) {
    const missions = new Set(data.MISSIONS.map(m => m.id));
    const systems = new Set(data.SYSTEMS.map(s => s.id));
    const bodies = new Set();
    const bodyItems = new Set();
    const landBodiesWithItems = [];
    for (const sys of data.SYSTEMS) {
      for (const b of sys.bodies) {
        bodies.add(b.id);
        const items = getBodyCollectibles(b, data);
        if (items.length) {
          landBodiesWithItems.push({ body: b, items });
          for (const it of items) bodyItems.add(it.id);
        }
      }
    }
    const keepers = new Set(data.KEEPERS.map(k => k.id));
    return { missions, systems, bodies, bodyItems, landBodiesWithItems, keepers };
  }

  function filterIdList(input, validSet) {
    if (!Array.isArray(input)) return [];
    const seen = new Set();
    const out = [];
    for (const item of input) {
      if (typeof item === 'string' && validSet.has(item) && !seen.has(item)) {
        seen.add(item);
        out.push(item);
      }
    }
    return out;
  }

  function isValidLocationKey(value, valid) {
    if (value === '') return true;
    if (typeof value !== 'string') return false;
    if (VALID_HUB_LOCATIONS.has(value)) return true;
    if (value.startsWith('body:')) return valid.bodies.has(value.slice(5));
    if (value.startsWith('sys:')) return valid.systems.has(value.slice(4));
    return false;
  }

  function validateState(raw, data) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('Save file must be a JSON object.');
    }
    if (raw.format !== FORMAT || raw.version !== VERSION) {
      throw new Error('Unsupported save file format or version.');
    }
    const valid = collectValidIds(data);
    const edition = VALID_EDITIONS.has(raw.edition) ? raw.edition : 'legendary';
    const background = VALID_BACKGROUNDS.has(raw.background) ? raw.background : 'all';
    const theme = VALID_THEMES.has(raw.theme) ? raw.theme : 'system';
    const includePinnacleMod = Boolean(raw.includePinnacleMod);
    const showSquadTips = typeof raw.showSquadTips === 'boolean' ? raw.showSquadTips : true;
    const currentLocation = isValidLocationKey(raw.currentLocation, valid) ? raw.currentLocation : '';
    const notes = typeof raw.notes === 'string' ? raw.notes.slice(0, MAX_NOTES_LENGTH) : '';

    const bodiesDoneSet = new Set(filterIdList(raw.bodiesDone, valid.bodies));
    const hadBodyItems = Array.isArray(raw.bodyItemsDone);
    const bodyItemsDoneSet = new Set(hadBodyItems ? filterIdList(raw.bodyItemsDone, valid.bodyItems) : []);

    for (const { body, items } of valid.landBodiesWithItems) {
      const siteItem = items.find(it => it.isSite);
      const collectibleItems = items.filter(it => !it.isSite);
      let checkedCount = 0;
      for (const it of items) {
        if (bodyItemsDoneSet.has(it.id)) checkedCount += 1;
      }
      if (!hadBodyItems) {
        if (bodiesDoneSet.has(body.id)) {
          for (const it of items) bodyItemsDoneSet.add(it.id);
        }
      } else if (bodiesDoneSet.has(body.id) && checkedCount === 0) {
        for (const it of items) bodyItemsDoneSet.add(it.id);
      } else if (
        siteItem &&
        !bodyItemsDoneSet.has(siteItem.id) &&
        bodiesDoneSet.has(body.id) &&
        collectibleItems.length > 0 &&
        collectibleItems.every(it => bodyItemsDoneSet.has(it.id))
      ) {
        bodyItemsDoneSet.add(siteItem.id);
      }
      if (items.every(it => bodyItemsDoneSet.has(it.id))) {
        bodiesDoneSet.add(body.id);
      } else {
        bodiesDoneSet.delete(body.id);
      }
    }

    return {
      format: FORMAT,
      version: VERSION,
      edition,
      includePinnacleMod,
      background,
      theme,
      showSquadTips,
      currentLocation,
      missionsDone: filterIdList(raw.missionsDone, valid.missions),
      missionsAcquired: filterIdList(raw.missionsAcquired, valid.missions),
      bodiesDone: [...bodiesDoneSet],
      bodyItemsDone: [...bodyItemsDoneSet],
      keepersDone: filterIdList(raw.keepersDone, valid.keepers),
      notes
    };
  }

  function isPinnacleAllowed(state) {
    return state.edition === 'original' || Boolean(state.includePinnacleMod);
  }

  function isMissionVisible(mission, state) {
    if (mission.edition === 'original' && !isPinnacleAllowed(state)) {
      return false;
    }
    if (mission.background && state.background !== 'all' && mission.background !== state.background) {
      return false;
    }
    return true;
  }

  function isBodyVisible(body, state) {
    if (body.edition === 'original' && !isPinnacleAllowed(state)) {
      return false;
    }
    return true;
  }

  function toggleId(list, id) {
    const idx = list.indexOf(id);
    if (idx === -1) return [...list, id];
    return [...list.slice(0, idx), ...list.slice(idx + 1)];
  }

  function setMissionDone(state, id, done) {
    const doneSet = new Set(state.missionsDone);
    if (done) doneSet.add(id);
    else doneSet.delete(id);
    return {
      ...state,
      missionsDone: [...doneSet]
    };
  }

  function setMissionAcquired(state, id, acquired) {
    const acqSet = new Set(state.missionsAcquired);
    if (acquired) acqSet.add(id);
    else acqSet.delete(id);
    return {
      ...state,
      missionsAcquired: [...acqSet]
    };
  }

  function setBodyDone(state, id, done, data) {
    const bodySet = new Set(state.bodiesDone);
    const itemSet = new Set(Array.isArray(state.bodyItemsDone) ? state.bodyItemsDone : []);
    if (done) bodySet.add(id);
    else bodySet.delete(id);

    if (data) {
      const body = findBody(id, data);
      const items = getBodyCollectibles(body, data);
      for (const it of items) {
        if (done) itemSet.add(it.id);
        else itemSet.delete(it.id);
      }
    }

    return {
      ...state,
      bodiesDone: [...bodySet],
      bodyItemsDone: [...itemSet]
    };
  }

  function setBodyItemDone(state, bodyId, itemId, done, data) {
    const bodySet = new Set(state.bodiesDone);
    const itemSet = new Set(Array.isArray(state.bodyItemsDone) ? state.bodyItemsDone : []);
    if (done) itemSet.add(itemId);
    else itemSet.delete(itemId);

    const body = findBody(bodyId, data);
    const items = getBodyCollectibles(body, data);
    if (items.length) {
      const allChecked = items.every(it => itemSet.has(it.id));
      if (allChecked) bodySet.add(bodyId);
      else bodySet.delete(bodyId);
    }

    return {
      ...state,
      bodiesDone: [...bodySet],
      bodyItemsDone: [...itemSet]
    };
  }

  function setBodyYieldDone(state, bodyId, yieldKey, done, data) {
    const body = findBody(bodyId, data);
    const items = getBodyCollectibles(body, data);
    const matching = items.filter(it => it.yieldKey === yieldKey);
    if (!matching.length) {
      return setBodyDone(state, bodyId, done, data);
    }
    const bodySet = new Set(state.bodiesDone);
    const itemSet = new Set(Array.isArray(state.bodyItemsDone) ? state.bodyItemsDone : []);
    for (const it of matching) {
      if (done) itemSet.add(it.id);
      else itemSet.delete(it.id);
    }
    if (items.every(it => itemSet.has(it.id))) bodySet.add(bodyId);
    else bodySet.delete(bodyId);

    return {
      ...state,
      bodiesDone: [...bodySet],
      bodyItemsDone: [...itemSet]
    };
  }

  function countMissions(missions, doneSet) {
    let total = 0;
    let done = 0;
    const exclusiveSeen = new Map();
    for (const m of missions) {
      if (m.exclusiveGroup) {
        const prev = exclusiveSeen.get(m.exclusiveGroup);
        if (prev === undefined) {
          exclusiveSeen.set(m.exclusiveGroup, doneSet.has(m.id));
        } else if (doneSet.has(m.id)) {
          exclusiveSeen.set(m.exclusiveGroup, true);
        }
        continue;
      }
      total += 1;
      if (doneSet.has(m.id)) done += 1;
    }
    for (const groupDone of exclusiveSeen.values()) {
      total += 1;
      if (groupDone) done += 1;
    }
    return { done, total };
  }

  function setKeeperDone(state, id, done) {
    const kSet = new Set(state.keepersDone);
    if (done) kSet.add(id);
    else kSet.delete(id);
    return {
      ...state,
      keepersDone: [...kSet]
    };
  }

  function computeProgress(state, data) {
    const mDoneSet = new Set(state.missionsDone);
    const bDoneSet = new Set(state.bodiesDone);
    const biDoneSet = new Set(Array.isArray(state.bodyItemsDone) ? state.bodyItemsDone : []);
    const kDoneSet = new Set(state.keepersDone);

    const visibleMissions = data.MISSIONS.filter(m => isMissionVisible(m, state));
    const missionCounts = countMissions(visibleMissions, mDoneSet);
    const missionsTotal = missionCounts.total;
    const missionsDone = missionCounts.done;
    const cutoffRemaining = {};

    for (const c of data.CUTOFFS) {
      cutoffRemaining[c.id] = 0;
    }

    const exclusiveCutoffs = new Map();
    for (const m of visibleMissions) {
      if (m.exclusiveGroup) {
        const key = `${m.exclusiveGroup}::${m.cutoff}`;
        const prev = exclusiveCutoffs.get(key);
        if (!prev) {
          exclusiveCutoffs.set(key, { cutoff: m.cutoff, done: mDoneSet.has(m.id) });
        } else if (mDoneSet.has(m.id)) {
          prev.done = true;
        }
        continue;
      }
      if (!mDoneSet.has(m.id)) {
        cutoffRemaining[m.cutoff] = (cutoffRemaining[m.cutoff] || 0) + 1;
      }
    }
    for (const entry of exclusiveCutoffs.values()) {
      if (!entry.done) {
        cutoffRemaining[entry.cutoff] = (cutoffRemaining[entry.cutoff] || 0) + 1;
      }
    }

    let bodiesTotal = 0;
    let bodiesDone = 0;
    const collectionFound = {};
    const collectionTotals = {};
    const collectionLocations = {};
    const bodyItemProgress = {};

    for (const col of data.COLLECTIONS) {
      collectionFound[col.id] = 0;
      collectionTotals[col.id] = 0;
      collectionLocations[col.id] = [];
    }

    for (const sys of data.SYSTEMS) {
      for (const b of sys.bodies) {
        if (!isBodyVisible(b, state)) continue;
        bodiesTotal += 1;
        const checked = bDoneSet.has(b.id);
        if (checked) bodiesDone += 1;

        const makoItems = getBodyCollectibles(b, data);
        if (makoItems.length) {
          const itemFoundByKey = {};
          let doneCount = 0;
          for (const it of makoItems) {
            if (biDoneSet.has(it.id)) {
              doneCount += 1;
              itemFoundByKey[it.yieldKey] = (itemFoundByKey[it.yieldKey] || 0) + 1;
            }
          }
          bodyItemProgress[b.id] = { done: doneCount, total: makoItems.length };

          for (const [key, count] of Object.entries(b.yields || {})) {
            if (collectionTotals[key] === undefined) continue;
            const foundCount = itemFoundByKey[key] || 0;
            collectionTotals[key] += count;
            collectionFound[key] += foundCount;
            collectionLocations[key].push({
              bodyId: b.id,
              bodyName: b.name,
              systemId: sys.id,
              systemName: sys.name,
              cluster: sys.cluster,
              count,
              foundCount,
              bearing: b.bearing,
              bodyType: b.bodyType,
              routeOrder: sys.routeOrder,
              done: foundCount >= count
            });
          }
        } else {
          for (const [key, count] of Object.entries(b.yields || {})) {
            if (collectionTotals[key] === undefined) continue;
            collectionTotals[key] += count;
            if (checked) collectionFound[key] += count;
            collectionLocations[key].push({
              bodyId: b.id,
              bodyName: b.name,
              systemId: sys.id,
              systemName: sys.name,
              cluster: sys.cluster,
              count,
              foundCount: checked ? count : 0,
              bearing: b.bearing,
              bodyType: b.bodyType,
              routeOrder: sys.routeOrder,
              done: checked
            });
          }
        }
      }
    }

    const keepersTotal = data.KEEPERS.length;
    const keepersNeeded = state.edition === 'legendary' ? 20 : 21;
    let keepersDone = 0;
    for (const k of data.KEEPERS) {
      if (kDoneSet.has(k.id)) keepersDone += 1;
    }

    const collections = data.COLLECTIONS.map(col => {
      const found = collectionFound[col.id] || 0;
      const total = collectionTotals[col.id] || col.total;
      return {
        ...col,
        found,
        total,
        quotaMet: found >= col.needed,
        locations: collectionLocations[col.id] || []
      };
    });

    return {
      missions: { done: missionsDone, total: missionsTotal },
      bodies: { done: bodiesDone, total: bodiesTotal },
      bodyItemProgress,
      keepers: {
        done: keepersDone,
        needed: keepersNeeded,
        total: keepersTotal,
        quotaMet: keepersDone >= keepersNeeded
      },
      collections,
      cutoffRemaining,
      overall: {
        done: missionsDone + bodiesDone,
        total: missionsTotal + bodiesTotal
      }
    };
  }

  function exportSaveJson(state) {
    return JSON.stringify(cloneState(state), null, 2);
  }

  function parseImportJson(text, data) {
    if (typeof text !== 'string') {
      throw new Error('Could not read save file text.');
    }
    if (text.length > MAX_IMPORT_BYTES) {
      throw new Error('Save file is too large (limit 1 MB).');
    }
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error('File is not valid JSON.');
    }
    return validateState(parsed, data);
  }

  const api = {
    STORAGE_KEY,
    FORMAT,
    VERSION,
    MAX_IMPORT_BYTES,
    MAX_NOTES_LENGTH,
    createDefaultState,
    cloneState,
    getBodyCollectibles,
    validateState,
    isMissionVisible,
    isBodyVisible,
    toggleId,
    setMissionDone,
    setMissionAcquired,
    setBodyDone,
    setBodyItemDone,
    setBodyYieldDone,
    countMissions,
    setKeeperDone,
    computeProgress,
    exportSaveJson,
    parseImportJson
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ME1State = api;
})(typeof window !== 'undefined' ? window : globalThis);
