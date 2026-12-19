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

  function createDefaultState() {
    return {
      format: FORMAT,
      version: VERSION,
      edition: 'legendary',
      includePinnacleMod: false,
      background: 'all',
      theme: 'system',
      missionsDone: [],
      missionsAcquired: [],
      bodiesDone: [],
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
      missionsDone: [...state.missionsDone],
      missionsAcquired: [...state.missionsAcquired],
      bodiesDone: [...state.bodiesDone],
      keepersDone: [...state.keepersDone],
      notes: state.notes || ''
    };
  }

  function collectValidIds(data) {
    const missions = new Set(data.MISSIONS.map(m => m.id));
    const bodies = new Set();
    for (const sys of data.SYSTEMS) {
      for (const b of sys.bodies) bodies.add(b.id);
    }
    const keepers = new Set(data.KEEPERS.map(k => k.id));
    return { missions, bodies, keepers };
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
    const notes = typeof raw.notes === 'string' ? raw.notes.slice(0, MAX_NOTES_LENGTH) : '';

    return {
      format: FORMAT,
      version: VERSION,
      edition,
      includePinnacleMod,
      background,
      theme,
      missionsDone: filterIdList(raw.missionsDone, valid.missions),
      missionsAcquired: filterIdList(raw.missionsAcquired, valid.missions),
      bodiesDone: filterIdList(raw.bodiesDone, valid.bodies),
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

  function setBodyDone(state, id, done) {
    const bodySet = new Set(state.bodiesDone);
    if (done) bodySet.add(id);
    else bodySet.delete(id);
    return {
      ...state,
      bodiesDone: [...bodySet]
    };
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
    const kDoneSet = new Set(state.keepersDone);

    let missionsTotal = 0;
    let missionsDone = 0;
    const cutoffRemaining = {};

    for (const c of data.CUTOFFS) {
      cutoffRemaining[c.id] = 0;
    }

    for (const m of data.MISSIONS) {
      if (!isMissionVisible(m, state)) continue;
      missionsTotal += 1;
      if (mDoneSet.has(m.id)) {
        missionsDone += 1;
      } else {
        cutoffRemaining[m.cutoff] = (cutoffRemaining[m.cutoff] || 0) + 1;
      }
    }

    let bodiesTotal = 0;
    let bodiesDone = 0;
    const collectionFound = {};
    const collectionTotals = {};
    const collectionLocations = {};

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
            bearing: b.bearing,
            bodyType: b.bodyType,
            done: checked
          });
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
    validateState,
    isMissionVisible,
    isBodyVisible,
    toggleId,
    setMissionDone,
    setMissionAcquired,
    setBodyDone,
    setKeeperDone,
    computeProgress,
    exportSaveJson,
    parseImportJson
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ME1State = api;
})(typeof window !== 'undefined' ? window : globalThis);
