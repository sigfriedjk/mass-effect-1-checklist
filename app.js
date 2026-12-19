/* Mass Effect 1 Checklist browser app — zero dependencies, plain JS. */
(function () {
  'use strict';

  const D = window.ME1Data;
  const S = window.ME1State;
  const MAX_UNDO = 20;

  let state = S.createDefaultState();
  let undoStack = [];
  let storageCorrupt = false;
  let corruptRaw = null;
  let storageUnavailable = false;
  let toastTimer = null;

  /* Transient UI state */
  let activeTab = 'missions';
  let missionGroupBy = 'period'; /* 'period' | 'area' | 'cutoff' */
  let galaxyGroupBy = 'route'; /* 'route' | 'cluster' | 'unlock' */
  let missionSearch = '';
  let galaxySearch = '';
  let missionHideDone = false;
  let missionOnlyMissable = false;
  let missionOnlySquad = false;
  let galaxyHideDone = false;
  let squadFilter = 'all';

  const openGroups = new Set([
    'm:period:act1_citadel',
    'm:area:citadel',
    'm:cutoff:before_lockdown',
    'g:route:utopia',
    'g:route:asgard',
    'g:route:sparta',
    'g:cluster:Exodus Cluster',
    'g:unlock:early',
    's:checkpoints'
  ]);
  const openDetails = new Set();

  /* DOM refs */
  const mainEl = document.getElementById('main');
  const editionBadgeEl = document.getElementById('edition-badge');
  const saveStateEl = document.getElementById('save-state');
  const statusProgressEl = document.getElementById('status-progress');
  const editionQuickBtn = document.getElementById('edition-quick-btn');
  const undoBtn = document.getElementById('undo-btn');
  const menuBtn = document.getElementById('menu-button');
  const navSquadLabelEl = document.getElementById('nav-squad-label');
  const recoveryBanner = document.getElementById('recovery-banner');
  const recoveryDownloadBtn = document.getElementById('recovery-download');
  const recoveryImportBtn = document.getElementById('recovery-import');
  const recoveryResetBtn = document.getElementById('recovery-reset');
  const navButtons = Array.from(document.querySelectorAll('.nav-button'));
  const toastEl = document.getElementById('toast');
  const dialogEl = document.getElementById('dialog');
  const importFileEl = document.getElementById('import-file');

  const SYSTEM_BY_ID = new Map(D.SYSTEMS.map(s => [s.id, s]));
  const BODY_INFO_BY_ID = new Map();
  for (const sys of D.SYSTEMS) {
    for (const b of sys.bodies) {
      BODY_INFO_BY_ID.set(b.id, { body: b, sys });
    }
  }
  const MISSION_BY_ID = new Map(D.MISSIONS.map(m => [m.id, m]));
  const COLLECTION_LABEL = new Map(D.COLLECTIONS.map(c => [c.id, c.shortLabel]));
  const CUTOFF_LABEL = new Map(D.CUTOFFS.map(c => [c.id, c.label]));
  const AREA_LABEL = new Map(D.AREAS.map(a => [a.id, a.label]));
  const SQUAD_NAME = new Map(D.SQUADMATES.map(q => [q.id, q.name]));

  const BODY_TO_MISSION_AREA = {
    utopia_eden_prime: 'eden_prime',
    knossos_therum: 'therum',
    pax_noveria: 'noveria',
    theseus_feros: 'feros',
    asgard_x57: 'x57',
    hoc_virmire: 'virmire',
    refuge_ilos: 'ilos',
    phoenix_pinnacle: 'pinnacle',
    phoenix_intaisei: 'pinnacle'
  };

  /* Safe DOM builder */
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') node.className = v;
        else if (k === 'dataset' && typeof v === 'object') {
          for (const [dk, dv] of Object.entries(v)) {
            if (dv !== null && dv !== undefined) node.dataset[dk] = String(dv);
          }
        } else if (k.startsWith('on') && typeof v === 'function') {
          node.addEventListener(k.slice(2), v);
        } else if (k === 'indeterminate') {
          node.indeterminate = Boolean(v);
        } else if (v === true) {
          node.setAttribute(k, '');
        } else {
          node.setAttribute(k, String(v));
        }
      }
    }
    for (const child of children.flat()) {
      if (child === null || child === undefined || child === false) continue;
      node.append(typeof child === 'string' || typeof child === 'number' ? document.createTextNode(String(child)) : child);
    }
    return node;
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('show');
    }, 2400);
  }

  function setSaveStatus(text, warning = false) {
    saveStateEl.textContent = text;
    saveStateEl.dataset.warning = warning ? 'true' : 'false';
  }

  function applyTheme() {
    if (state.theme === 'light' || state.theme === 'dark') {
      document.documentElement.setAttribute('data-theme', state.theme);
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
  }

  function sanitizeLocationForEdition(st) {
    if (!st.currentLocation) return st;
    if (st.currentLocation.startsWith('body:')) {
      const info = BODY_INFO_BY_ID.get(st.currentLocation.slice(5));
      if (!info || !S.isBodyVisible(info.body, st)) {
        return { ...st, currentLocation: '' };
      }
    } else if (st.currentLocation.startsWith('sys:')) {
      const sys = SYSTEM_BY_ID.get(st.currentLocation.slice(4));
      if (!sys || !sys.bodies.some(b => S.isBodyVisible(b, st))) {
        return { ...st, currentLocation: '' };
      }
    }
    return st;
  }

  function loadInitialState() {
    try {
      const raw = localStorage.getItem(S.STORAGE_KEY);
      if (raw === null) {
        state = S.createDefaultState();
        setSaveStatus('Saved on device');
        return;
      }
      const parsed = JSON.parse(raw);
      state = sanitizeLocationForEdition(S.validateState(parsed, D));
      setSaveStatus('Saved on device');
    } catch {
      storageCorrupt = true;
      try {
        corruptRaw = localStorage.getItem(S.STORAGE_KEY);
      } catch {
        corruptRaw = null;
      }
      state = S.createDefaultState();
      setSaveStatus('Recovery needed', true);
    }
  }

  function persistState() {
    if (storageCorrupt) return false;
    try {
      localStorage.setItem(S.STORAGE_KEY, S.exportSaveJson(state));
      storageUnavailable = false;
      setSaveStatus('Saved on device');
      return true;
    } catch {
      storageUnavailable = true;
      setSaveStatus('Memory only (export JSON)', true);
      showToast('Browser storage full or blocked — export JSON to save.');
      return false;
    }
  }

  function commit(nextState, { pushUndo = true, toast = null, preserveScroll = true } = {}) {
    const normalized = sanitizeLocationForEdition(nextState);
    if (pushUndo) {
      undoStack.push(S.cloneState(state));
      if (undoStack.length > MAX_UNDO) undoStack.shift();
    }
    state = normalized;
    if (state.showSquadTips === false) missionOnlySquad = false;
    applyTheme();
    persistState();
    render({ preserveScroll });
    if (toast) showToast(toast);
  }

  function doUndo() {
    if (!undoStack.length) return;
    state = sanitizeLocationForEdition(undoStack.pop());
    applyTheme();
    persistState();
    render({ preserveScroll: true });
    showToast('Undid last change');
  }

  function downloadFile(filename, contents, mime = 'application/json') {
    const blob = new Blob([contents], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportJson() {
    const today = new Date().toISOString().slice(0, 10);
    downloadFile(`me1-checklist-${today}.json`, S.exportSaveJson(state));
    showToast('Exported JSON save file');
  }

  function formatRoute(sys) {
    const arr = sys.routeOrder[state.edition];
    if (!Array.isArray(arr) || !arr.length) return '—';
    return arr.map(n => `#${n}`).join(' / ');
  }

  function firstRouteNumber(sys) {
    const arr = sys.routeOrder[state.edition];
    return Array.isArray(arr) && arr.length ? arr[0] : 999;
  }

  function shortClusterName(cluster) {
    return cluster.replace(/\s+(Cluster|Nebula|Expanse)$/i, '');
  }

  function matchesQuery(text, query) {
    if (!query) return true;
    return text.toLowerCase().includes(query.toLowerCase());
  }

  function syncToggleAllButton() {
    const btn = mainEl.querySelector('[data-toggle-all]');
    if (!btn) return;
    const allDetails = mainEl.querySelectorAll('section.accordion > details.group-details');
    const allOpen = allDetails.length > 0 && Array.from(allDetails).every(d => d.open);
    btn.setAttribute('aria-expanded', allOpen ? 'true' : 'false');
  }

  function updateHeader(progress) {
    const edMeta = D.EDITIONS.find(e => e.id === state.edition) || D.EDITIONS[0];
    editionBadgeEl.textContent = edMeta.label + (state.edition === 'legendary' && state.includePinnacleMod ? ' + Mod' : '');
    editionQuickBtn.textContent = edMeta.shortLabel;
    editionQuickBtn.setAttribute('aria-label', `Edition: ${edMeta.label}. Tap to switch.`);
    statusProgressEl.textContent = `${progress.missions.done}/${progress.missions.total} missions · ${progress.bodies.done}/${progress.bodies.total} worlds`;
    undoBtn.disabled = undoStack.length === 0;
    recoveryBanner.hidden = !storageCorrupt;
    if (navSquadLabelEl) navSquadLabelEl.textContent = state.showSquadTips ? 'Squad' : 'Guide';
    for (const btn of navButtons) {
      if (btn.dataset.tab === activeTab) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    }
  }

  function selectLocation(locationKey) {
    commit({ ...state, currentLocation: locationKey }, { pushUndo: false, preserveScroll: false });
  }

  function jumpToMissionTarget(m) {
    if (m.area === 'citadel') {
      activeTab = 'missions';
      selectLocation('hub:citadel');
      return;
    }
    if (m.area === 'normandy') {
      activeTab = 'missions';
      selectLocation('hub:normandy');
      return;
    }
    if (m.systemId && SYSTEM_BY_ID.has(m.systemId)) {
      const sys = SYSTEM_BY_ID.get(m.systemId);
      const linkedBodies = sys.bodies.filter(b => S.isBodyVisible(b, state) && b.assignmentId === m.id);
      activeTab = 'galaxy';
      if (linkedBodies.length === 1) {
        selectLocation(`body:${linkedBodies[0].id}`);
      } else {
        selectLocation(`sys:${sys.id}`);
      }
    }
  }

  /* === Location Picker Bar === */
  function buildLocationBar() {
    const hubOptions = [
      { value: 'hub:citadel', label: 'The Citadel' },
      { value: 'hub:normandy', label: 'SSV Normandy / Squad' },
      { value: 'body:utopia_eden_prime', label: 'Eden Prime (Exodus › Utopia)' },
      { value: 'body:knossos_therum', label: 'Therum (Artemis Tau › Knossos)' },
      { value: 'body:pax_noveria', label: 'Noveria (Horse Head › Pax)' },
      { value: 'body:theseus_feros', label: 'Feros (Attican Beta › Theseus)' },
      { value: 'body:asgard_x57', label: 'Asteroid X57 (Exodus › Asgard)' },
      { value: 'body:hoc_virmire', label: 'Virmire (Sentry Omega › Hoc)' },
      { value: 'body:refuge_ilos', label: 'Ilos (Pangaea › Refuge)' }
    ];
    const pinnacleInfo = BODY_INFO_BY_ID.get('phoenix_pinnacle');
    if (pinnacleInfo && S.isBodyVisible(pinnacleInfo.body, state)) {
      hubOptions.push({ value: 'body:phoenix_pinnacle', label: 'Pinnacle Station (Argos Rho › Phoenix)' });
    }

    const landOptions = [];
    for (const sys of D.SYSTEMS) {
      for (const b of sys.bodies) {
        if (b.bodyType !== 'land' || !S.isBodyVisible(b, state)) continue;
        landOptions.push({
          value: `body:${b.id}`,
          name: b.name,
          label: `${b.name} (${shortClusterName(sys.cluster)} › ${sys.name.replace(' System', '')})`
        });
      }
    }
    landOptions.sort((a, b) => a.name.localeCompare(b.name));

    const systemOptions = D.SYSTEMS
      .filter(sys => sys.bodies.some(b => S.isBodyVisible(b, state)))
      .map(sys => ({
        value: `sys:${sys.id}`,
        sortKey: `${sys.cluster} ${sys.name}`,
        label: `${sys.cluster} › ${sys.name} (${formatRoute(sys)})`
      }))
      .sort((a, b) => a.sortKey.localeCompare(b.sortKey));

    const selectEl = el('select', {
      id: 'location-select',
      class: 'location-select',
      'aria-label': 'Filter by current location',
      onchange: e => selectLocation(e.target.value)
    },
      el('option', { value: '', selected: state.currentLocation === '' }, 'All locations (browse all)'),
      el('optgroup', { label: 'Hubs & Story Worlds' },
        hubOptions.map(o => el('option', { value: o.value, selected: state.currentLocation === o.value }, o.label))
      ),
      el('optgroup', { label: 'Mako Landing Planets (A–Z)' },
        landOptions.map(o => el('option', { value: o.value, selected: state.currentLocation === o.value }, o.label))
      ),
      el('optgroup', { label: 'Star Systems' },
        systemOptions.map(o => el('option', { value: o.value, selected: state.currentLocation === o.value }, o.label))
      )
    );

    return el('div', { class: 'location-bar' },
      el('label', { class: 'visually-hidden', for: 'location-select' }, 'Current location'),
      selectEl,
      state.currentLocation
        ? el('button', {
          type: 'button',
          class: 'clear-search',
          onclick: () => selectLocation('')
        }, 'Clear')
        : null
    );
  }

  /* === Reusable Mako Surface Checklist === */
  function buildMakoChecklist(body, progress, { card = true, showHeader = true } = {}) {
    const items = S.getBodyCollectibles(body, D);
    if (!items.length) return null;
    const itemDoneSet = new Set(state.bodyItemsDone);
    const bp = progress.bodyItemProgress[body.id] || { done: 0, total: items.length };
    const allDone = bp.done >= bp.total;

    const rows = items.map(it => {
      const checked = itemDoneSet.has(it.id);
      const cbId = `mi-${card ? 'c' : 'g'}-${it.id}`;
      return el('label', { class: `mako-item${checked ? ' done' : ''}`, for: cbId },
        el('input', {
          id: cbId,
          type: 'checkbox',
          checked,
          onchange: e => commit(S.setBodyItemDone(state, body.id, it.id, e.target.checked, D))
        }),
        el('span', { class: 'mako-label' }, it.label)
      );
    });

    const head = showHeader
      ? el('div', { class: 'mako-head' },
        el('div', { class: 'mako-head-title' },
          el('strong', null, `Mako Surface · ${body.name}`),
          el('span', null, allDone ? `All ${bp.total}/${bp.total} collected ✓` : `${bp.done}/${bp.total} collected on surface`)
        ),
        el('button', {
          type: 'button',
          class: 'mako-bulk-btn',
          onclick: () => commit(S.setBodyDone(state, body.id, !allDone, D))
        }, allDone ? 'Uncheck all' : 'Mark all')
      )
      : null;

    const extraNotes = [];
    if (card && body.notes) extraNotes.push(el('div', null, el('strong', null, 'Note: '), body.notes));
    if (card && body.wikiUrl) {
      extraNotes.push(el('a', { class: 'wiki-link', href: body.wikiUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Mass Effect Wiki ↗'));
    }

    return el('div', { class: card ? 'mako-card' : 'mako-inline' },
      head,
      el('div', { class: 'mako-list' }, rows),
      extraNotes.length ? el('div', { class: 'location-note-box' }, extraNotes) : null
    );
  }

  /* === Reusable Keepers Checklist Body === */
  function buildKeepersBody() {
    const kDoneSet = new Set(state.keepersDone);
    const districts = new Map();
    for (const k of D.KEEPERS) {
      if (!districts.has(k.district)) districts.set(k.district, []);
      districts.get(k.district).push(k);
    }
    const keeperBody = [];
    for (const [district, list] of districts.entries()) {
      keeperBody.push(el('div', { class: 'district-heading' }, district));
      for (const k of list) {
        const isDone = kDoneSet.has(k.id);
        const cbId = `k-cb-${activeTab}-${state.currentLocation ? 'loc' : 'all'}-${k.id}`;
        keeperBody.push(
          el('div', { class: `item-row${isDone ? ' done' : ''}` },
            el('div', { class: 'item-main' },
              el('label', { class: 'check-hit', for: cbId },
                el('input', {
                  id: cbId,
                  type: 'checkbox',
                  checked: isDone,
                  'aria-label': `Keeper: ${k.label}`,
                  onchange: e => commit(S.setKeeperDone(state, k.id, e.target.checked))
                })
              ),
              el('div', { class: 'item-content' },
                el('div', { class: 'item-title' }, k.label),
                k.note ? el('div', { class: 'item-alt' }, k.note) : null
              )
            )
          )
        );
      }
    }
    return keeperBody;
  }

  /* === Focused Location View (3 player questions) === */
  function renderLocationFocus(progress) {
    const loc = state.currentLocation;
    const doneSet = new Set(state.missionsDone);
    const acqSet = new Set(state.missionsAcquired);
    const bodyDoneSet = new Set(state.bodiesDone);
    const locationBar = buildLocationBar();

    const bannerMeta = {
      title: '',
      crumb: '',
      badges: [],
      wikiUrl: null
    };
    const dontMissItems = [];
    const dontMissNotes = [];
    const makoCards = [];
    const doWhileHereMissions = [];
    const extraSections = [];
    let missableOpenCount = 0;

    const addMissableMission = m => {
      dontMissItems.push(m);
      if (!doneSet.has(m.id)) missableOpenCount += 1;
    };

    if (loc === 'hub:citadel') {
      bannerMeta.title = 'The Citadel';
      bannerMeta.crumb = `Serpent Nebula › Widow System · ${formatRoute(SYSTEM_BY_ID.get('widow'))}`;
      bannerMeta.badges.push(el('span', { class: 'badge missable' }, 'Locks permanently after Virmire / Lockdown'));
      const kp = progress.keepers;
      const keepersRem = Math.max(0, kp.needed - kp.done);
      if (keepersRem > 0) {
        dontMissNotes.push(el('div', { class: 'callout danger' },
          el('strong', null, `Scan the Keepers: ${keepersRem} more needed `),
          `(${kp.done}/${kp.needed} for ${state.edition === 'legendary' ? 'LE1' : 'Original 2007'}).`
        ));
        missableOpenCount += 1;
      }

      for (const m of D.MISSIONS) {
        if (!S.isMissionVisible(m, state)) continue;
        if (m.area === 'citadel' && m.missable) {
          addMissableMission(m);
        } else if (m.area === 'citadel' || m.foundArea === 'citadel') {
          doWhileHereMissions.push(m);
        }
      }

      extraSections.push(
        el('div', { class: 'card' },
          el('div', { class: 'card-head' },
            el('div', { class: 'card-title' }, 'Citadel: Scan the Keepers'),
            el('span', { class: `count-badge${kp.quotaMet ? ' complete' : ''}` }, kp.quotaMet ? 'Quota met' : `${kp.done}/${kp.needed}`)
          ),
          el('div', { class: 'progress-row' },
            el('div', { class: 'progress-meta' },
              el('span', { class: 'muted' }, state.edition === 'legendary' ? 'LE1 target: 20 of 21 Keepers' : 'Original 2007 target: all 21 Keepers'),
              el('strong', null, `${kp.done} / ${kp.needed} (${kp.total} total)`)
            ),
            el('progress', {
              class: kp.quotaMet ? 'met' : '',
              value: Math.min(kp.done, kp.needed),
              max: kp.needed,
              'aria-label': 'Keepers scanned progress'
            })
          ),
          el('details', {
            class: 'group-details',
            open: openGroups.has('loc:keepers'),
            dataset: { groupKey: 'loc:keepers' }
          },
            el('summary', null, el('span', { class: 'summary-title' }, 'All 21 Keeper locations by district')),
            el('div', { class: 'group-body' }, buildKeepersBody())
          )
        )
      );
    } else if (loc === 'hub:normandy') {
      bannerMeta.title = 'SSV Normandy / Squad';
      bannerMeta.crumb = 'Mobile hub · Check crew after each plot world';
      dontMissNotes.push(el('div', { class: 'callout' },
        el('strong', null, 'Wrex before Virmire: '),
        'Finish Wrex: Family Armor before Virmire to remove the 8 Charm/Intimidate check.'
      ));
      for (const m of D.MISSIONS) {
        if (!S.isMissionVisible(m, state)) continue;
        if (m.area === 'normandy') doWhileHereMissions.push(m);
      }
      extraSections.push(
        el('div', { class: 'card' },
          el('div', { class: 'card-title' }, 'Crew Check-Ins'),
          el('p', { class: 'small muted' }, 'Talk to Ashley, Kaidan, Garrus, Wrex, Tali, and Liara after every major story world (Therum, Feros, Noveria, Virmire) to unlock progressive dialogue and squadmate assignments.')
        )
      );
    } else if (loc.startsWith('body:')) {
      const info = BODY_INFO_BY_ID.get(loc.slice(5));
      if (!info) {
        selectLocation('');
        return;
      }
      const { body, sys } = info;
      const hubArea = BODY_TO_MISSION_AREA[body.id] || null;
      bannerMeta.title = body.name;
      bannerMeta.crumb = `${sys.cluster} › ${sys.name} · ${formatRoute(sys)}`;
      bannerMeta.wikiUrl = body.wikiUrl || null;

      const typeLabel = { mission: 'Plot World', land: 'Land (Mako)', survey: 'Survey', ship: 'Board Ship', station: 'Station' };
      bannerMeta.badges.push(el('span', { class: `badge${body.bodyType === 'mission' ? ' main' : ''}` }, typeLabel[body.bodyType] || body.bodyType));
      if (body.bearing) bannerMeta.badges.push(el('span', { class: 'badge' }, body.bearing));
      if (body.hazard) bannerMeta.badges.push(el('span', { class: 'badge hazard' }, body.hazard));
      if (sys.unlock) bannerMeta.badges.push(el('span', { class: 'badge' }, sys.unlock));

      if (hubArea) {
        for (const m of D.MISSIONS) {
          if (!S.isMissionVisible(m, state)) continue;
          if (m.area === hubArea && m.missable) {
            addMissableMission(m);
          } else if (m.area === hubArea || m.foundArea === hubArea) {
            doWhileHereMissions.push(m);
          }
        }
        if (hubArea === 'feros') {
          dontMissNotes.push(el('div', { class: 'callout' },
            el('strong', null, 'Feros reminders: '),
            'Finish Zhu\'s Hope side quests and grab the Anti-Thorian gas grenades before the Thorian. Save Ethan Jeong with 12 Charm / 10 Intimidate.'
          ));
        } else if (hubArea === 'noveria') {
          dontMissNotes.push(el('div', { class: 'callout' },
            el('strong', null, 'Noveria cutoff: '),
            'Squad locks once leaving Port Hanshan for Peak 15. Finish Smuggling, Espionage, Lorik Qui\'in, and hack the upper mezzanine terminal before departing.'
          ));
        } else if (hubArea === 'virmire') {
          const remLock = progress.cutoffRemaining.before_lockdown || 0;
          const remNov = progress.cutoffRemaining.before_leave_noveria || 0;
          const remFer = progress.cutoffRemaining.before_leave_feros || 0;
          const totalPre = remLock + remNov + remFer;
          if (totalPre > 0) {
            dontMissNotes.push(el('div', { class: 'callout danger' },
              el('strong', null, 'Citadel Lockdown warning: '),
              `Completing Virmire as your 4th plot world locks the Citadel! Still open: ${remLock} Citadel/pre-Lockdown, ${remNov} Noveria, ${remFer} Feros.`
            ));
            missableOpenCount += 1;
          }
        } else if (hubArea === 'ilos') {
          const remIlos = progress.cutoffRemaining.before_ilos || 0;
          if (remIlos > 0) {
            dontMissNotes.push(el('div', { class: 'callout danger' },
              el('strong', null, 'Galaxy Point of No Return: '),
              `${remIlos} UNC / Galaxy assignment(s) still open before traveling through the Mu Relay.`
            ));
            missableOpenCount += 1;
          }
        }
      } else {
        if (body.assignmentId && MISSION_BY_ID.has(body.assignmentId)) {
          const m = MISSION_BY_ID.get(body.assignmentId);
          if (S.isMissionVisible(m, state)) {
            if (m.missable) addMissableMission(m);
            else doWhileHereMissions.push(m);
          }
        }
        if (body.id === 'hercules_eletania') {
          dontMissNotes.push(el('div', { class: 'callout' },
            el('strong', null, 'One-visit special: '),
            'Bring the Consort\'s Trinket (from Citadel: Asari Consort + Xeltan\'s Complaint) to trigger the hidden Prothean Sphere vision.'
          ));
        } else if (body.id === 'grissom_solcrum') {
          dontMissNotes.push(el('div', { class: 'callout' },
            el('strong', null, 'Decryption required: '),
            'Hack the Geth data terminal inside the Solcrum base to obtain the data for Tali\'s Pilgrimage.'
          ));
        } else if (body.id === 'acheron_altahe') {
          dontMissNotes.push(el('div', { class: 'callout' },
            el('strong', null, 'Terminal pickup: '),
            'Read the computer inside Listening Post Theta to unlock UNC: Depot Sigma-23.'
          ));
        }
      }

      const mako = buildMakoChecklist(body, progress, { card: true, showHeader: true });
      if (mako) makoCards.push(mako);
      else if (body.bodyType === 'survey' || body.bodyType === 'ship' || body.bodyType === 'station') {
        const isDone = bodyDoneSet.has(body.id);
        const cbId = `loc-body-cb-${body.id}`;
        makoCards.push(
          el('div', { class: 'card' },
            el('label', { class: 'checkbox-line', for: cbId },
              el('input', {
                id: cbId,
                type: 'checkbox',
                checked: isDone,
                onchange: e => commit(S.setBodyDone(state, body.id, e.target.checked, D))
              }),
              `Mark ${body.name} ${body.bodyType === 'survey' ? 'surveyed' : 'completed'}`
            ),
            body.notes ? el('p', { class: 'small muted' }, body.notes) : null
          )
        );
      }

      const siblings = sys.bodies.filter(sb => sb.id !== body.id && S.isBodyVisible(sb, state));
      if (siblings.length) {
        const sibDone = siblings.filter(sb => bodyDoneSet.has(sb.id)).length;
        extraSections.push(
          el('div', { class: 'card card-flush' },
            el('div', { class: 'location-section-head' },
              el('h3', null, `Also in ${sys.name} (Orbit)`),
              el('span', { class: `count-badge${sibDone === siblings.length ? ' complete' : ''}` }, `${sibDone}/${siblings.length}`)
            ),
            siblings.map(sb => buildBodyRow(sb, sys, bodyDoneSet, progress, false, { focusOnTap: true }))
          )
        );
      }
    } else if (loc.startsWith('sys:')) {
      const sys = SYSTEM_BY_ID.get(loc.slice(4));
      if (!sys) {
        selectLocation('');
        return;
      }
      bannerMeta.title = sys.name;
      bannerMeta.crumb = `${sys.cluster} · Route ${formatRoute(sys)}`;
      if (sys.unlock) bannerMeta.badges.push(el('span', { class: 'badge' }, sys.unlock));

      const visibleBodies = sys.bodies.filter(b => S.isBodyVisible(b, state));
      const sysBodiesDone = visibleBodies.filter(b => bodyDoneSet.has(b.id)).length;
      bannerMeta.badges.push(el('span', { class: `badge${sysBodiesDone === visibleBodies.length ? ' done' : ''}` }, `${sysBodiesDone}/${visibleBodies.length} bodies`));

      if (sys.id === 'widow') {
        extraSections.push(
          el('button', {
            type: 'button',
            class: 'btn primary full',
            onclick: () => selectLocation('hub:citadel')
          }, 'Open Full Citadel Checklist (Keepers & Missables) →')
        );
      }

      const sysMissionSeen = new Set();
      for (const m of D.MISSIONS) {
        if (!S.isMissionVisible(m, state)) continue;
        if (m.systemId === sys.id && !sysMissionSeen.has(m.id)) {
          sysMissionSeen.add(m.id);
          if (m.missable) addMissableMission(m);
          else doWhileHereMissions.push(m);
        }
      }

      for (const b of visibleBodies) {
        const mako = buildMakoChecklist(b, progress, { card: true, showHeader: true });
        if (mako) makoCards.push(mako);
      }

      extraSections.push(
        el('div', { class: 'card card-flush' },
          el('div', { class: 'location-section-head' },
            el('h3', null, `Bodies in ${sys.name}`),
            el('span', { class: `count-badge${sysBodiesDone === visibleBodies.length ? ' complete' : ''}` }, `${sysBodiesDone}/${visibleBodies.length}`)
          ),
          visibleBodies.map(b => buildBodyRow(b, sys, bodyDoneSet, progress, false, { focusOnTap: b.bodyType === 'land' }))
        )
      );
    }

    const bannerStatusBadge = missableOpenCount > 0
      ? el('span', { class: 'badge missable' }, `${missableOpenCount} missable / warning left`)
      : el('span', { class: 'badge done' }, 'All clear before leaving ✓');

    const bannerCard = el('div', { class: 'location-banner' },
      el('div', { class: 'location-crumb' }, bannerMeta.crumb),
      el('h2', null, bannerMeta.title),
      el('div', { class: 'badges' }, bannerStatusBadge, ...bannerMeta.badges),
      bannerMeta.wikiUrl
        ? el('a', { class: 'wiki-link', href: bannerMeta.wikiUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Mass Effect Wiki ↗')
        : null
    );

    /* Section 1: Don't Miss Before Leaving */
    const dontMissSection = el('div', { class: 'card card-flush' },
      el('div', { class: 'location-section-head' },
        el('h3', null, "Don't Miss Before Leaving"),
        el('span', { class: `count-badge${missableOpenCount === 0 ? ' complete' : ''}` }, missableOpenCount === 0 ? 'Clear ✓' : `${missableOpenCount} open`)
      ),
      ...dontMissNotes,
      dontMissItems.length
        ? dontMissItems.map(m => buildMissionRow(m, doneSet, acqSet, { hideAreaBadge: true }))
        : (!dontMissNotes.length
          ? el('div', { class: 'callout ok', style: 'border-bottom:0;' }, el('strong', null, 'Nothing missable left here ✓ '), 'Safe to depart once you finish any surface collectibles or surveys.')
          : null)
    );

    /* Section 3: Do & Collect While Here (missions) */
    const whileHereCard = doWhileHereMissions.length
      ? el('div', { class: 'card card-flush' },
        el('div', { class: 'location-section-head' },
          el('h3', null, 'Other Missions & Pickups Here'),
          el('span', { class: `count-badge${doWhileHereMissions.every(m => doneSet.has(m.id)) ? ' complete' : ''}` },
            `${doWhileHereMissions.filter(m => doneSet.has(m.id)).length}/${doWhileHereMissions.length}`)
        ),
        doWhileHereMissions.map(m => buildMissionRow(m, doneSet, acqSet, { hideAreaBadge: true }))
      )
      : null;

    const nodes = [
      locationBar,
      bannerCard,
      dontMissSection,
      ...makoCards,
      whileHereCard,
      ...extraSections,
      el('p', { class: 'footer-note' }, 'Tap "Clear" beside the location picker anytime to return to the full list.')
    ].filter(Boolean);
    mainEl.replaceChildren(...nodes);
  }

  /* === Render Missions Tab === */
  function missionMatches(m, doneSet, q) {
    if (!S.isMissionVisible(m, state)) return false;
    if (missionHideDone && doneSet.has(m.id)) return false;
    if (missionOnlyMissable && !m.missable) return false;
    if (state.showSquadTips && missionOnlySquad && !m.squadTip) return false;
    if (q) {
      const hay = [
        m.title,
        m.altTitle || '',
        m.found || '',
        m.takesPlace || '',
        m.notes || '',
        m.persuade || '',
        (m.skills || []).join(' '),
        state.showSquadTips && m.squadTip ? m.squadTip.note + ' ' + m.squadTip.squad.join(' ') : '',
        AREA_LABEL.get(m.area) || '',
        CUTOFF_LABEL.get(m.cutoff) || ''
      ].join(' ');
      if (!matchesQuery(hay, q)) return false;
    }
    return true;
  }

  function buildMissionRow(m, doneSet, acqSet, { hideAreaBadge = false } = {}) {
    const isDone = doneSet.has(m.id);
    const isAcq = acqSet.has(m.id);
    const cbId = `m-cb-${state.currentLocation ? 'loc' : 'all'}-${m.id}`;
    const detailKey = `md:${m.id}`;

    const badges = [];
    if (m.kind === 'main') badges.push(el('span', { class: 'badge main' }, 'Main'));
    else if (m.kind === 'dlc') badges.push(el('span', { class: 'badge main' }, m.edition === 'original' ? 'DLC · Original' : 'DLC'));
    if (m.missable) badges.push(el('span', { class: 'badge missable' }, 'Missable'));
    if (m.background) badges.push(el('span', { class: 'badge' }, m.background.charAt(0).toUpperCase() + m.background.slice(1)));
    if (m.persuade) badges.push(el('span', { class: 'badge persuade' }, m.persuade));
    for (const sk of m.skills || []) badges.push(el('span', { class: 'badge' }, sk));
    const activeHubArea = state.currentLocation.startsWith('hub:')
      ? state.currentLocation.slice(4)
      : state.currentLocation.startsWith('body:')
        ? (BODY_TO_MISSION_AREA[state.currentLocation.slice(5)] || null)
        : null;
    if (m.foundArea && m.foundArea !== m.area && activeHubArea === m.foundArea) {
      badges.push(el('span', { class: 'badge' }, 'Pickup here'));
    }
    if (state.showSquadTips && m.squadTip && m.squadTip.squad.length) {
      const names = m.squadTip.squad.map(id => SQUAD_NAME.get(id) || id).join(', ');
      badges.push(el('span', { class: 'badge squad' }, `Squad: ${names}`));
    }
    if (!hideAreaBadge && missionGroupBy !== 'area') {
      badges.push(el('span', { class: 'badge' }, AREA_LABEL.get(m.area) || m.area));
    }

    const detailBody = [];
    if (m.available) detailBody.push(el('div', { class: 'detail-line' }, el('strong', null, 'Available: '), m.available));
    if (m.found) detailBody.push(el('div', { class: 'detail-line' }, el('strong', null, 'Found: '), m.found));
    if (m.takesPlace) detailBody.push(el('div', { class: 'detail-line' }, el('strong', null, 'Location: '), m.takesPlace));
    if (missionGroupBy !== 'cutoff' && m.cutoff && m.cutoff !== 'main_story') {
      detailBody.push(el('div', { class: 'detail-line' }, el('strong', null, 'Deadline: '), CUTOFF_LABEL.get(m.cutoff) || m.cutoff));
    }
    if (state.showSquadTips && m.squadTip) {
      detailBody.push(el('div', { class: 'detail-squad' }, el('strong', null, 'Dialogue tip: '), m.squadTip.note));
    }
    if (m.notes) detailBody.push(el('div', { class: 'detail-line' }, el('strong', null, 'Notes: '), m.notes));
    if (m.substeps && m.substeps.length) {
      detailBody.push(
        el('div', { class: 'detail-line' },
          el('strong', null, 'Steps:'),
          el('ul', { class: 'detail-sublist' }, m.substeps.map(s => el('li', null, s)))
        )
      );
    }
    if (m.systemId && SYSTEM_BY_ID.has(m.systemId) && state.currentLocation !== `sys:${m.systemId}`) {
      const sys = SYSTEM_BY_ID.get(m.systemId);
      const linkedBodies = sys.bodies.filter(b => S.isBodyVisible(b, state) && b.assignmentId === m.id);
      const targetLabel = linkedBodies.length === 1 && m.area === 'uncharted'
        ? `Open ${linkedBodies[0].name} →`
        : m.area === 'citadel'
          ? 'Open The Citadel →'
          : `Open ${sys.name} →`;
      detailBody.push(
        el('button', {
          type: 'button',
          class: 'btn secondary inline-link-btn',
          onclick: () => jumpToMissionTarget(m)
        }, targetLabel)
      );
    }

    return el('div', { class: `item-row${isDone ? ' done' : ''}` },
      el('div', { class: 'item-main' },
        el('label', { class: 'check-hit', for: cbId },
          el('input', {
            id: cbId,
            type: 'checkbox',
            checked: isDone,
            'aria-label': `Mark ${m.title} done`,
            onchange: e => commit(S.setMissionDone(state, m.id, e.target.checked))
          })
        ),
        el('div', { class: 'item-content' },
          el('div', { class: 'item-title' }, m.title),
          m.altTitle ? el('div', { class: 'item-alt' }, m.altTitle) : null,
          badges.length ? el('div', { class: 'badges' }, badges) : null
        ),
        m.trackAcquired && !isDone
          ? el('button', {
            type: 'button',
            class: 'acq-btn',
            'aria-pressed': isAcq ? 'true' : 'false',
            'aria-label': `Mark ${m.title} acquired`,
            onclick: () => commit(S.setMissionAcquired(state, m.id, !isAcq))
          }, isAcq ? 'Active' : 'Acquire')
          : null
      ),
      detailBody.length
        ? el('details', {
          class: 'item-details',
          open: openDetails.has(detailKey),
          dataset: { detailKey }
        },
          el('summary', null, 'Details'),
          el('div', { class: 'detail-body' }, detailBody)
        )
        : null
    );
  }

  function buildPeriodCallout(periodId, progress) {
    if (periodId === 'virmire') {
      const remLock = progress.cutoffRemaining.before_lockdown || 0;
      const remNov = progress.cutoffRemaining.before_leave_noveria || 0;
      const remFer = progress.cutoffRemaining.before_leave_feros || 0;
      const total = remLock + remNov + remFer;
      if (total > 0) {
        const parts = [];
        if (remLock > 0) parts.push(`${remLock} Citadel/pre-Lockdown`);
        if (remNov > 0) parts.push(`${remNov} Noveria`);
        if (remFer > 0) parts.push(`${remFer} Feros`);
        return el('div', { class: 'callout danger' },
          el('strong', null, 'Cutoff warning: '),
          `Finishing Virmire as your 4th plot world triggers Citadel Lockdown. Still open: ${parts.join(', ')}.`
        );
      }
      return el('div', { class: 'callout ok' }, el('strong', null, 'All clear: '), 'No pre-Lockdown Citadel, Noveria, or Feros assignments remain.');
    }
    if (periodId === 'lockdown') {
      const rem = progress.cutoffRemaining.before_steal_normandy || 0;
      return rem > 0
        ? el('div', { class: 'callout danger' }, el('strong', null, 'Last chance on Citadel: '), `${rem} Lockdown-only assignment(s) left before talking to Anderson to steal the Normandy.`)
        : el('div', { class: 'callout ok' }, el('strong', null, 'Lockdown clear: '), 'Both Lockdown-only Citadel assignments are done.');
    }
    if (periodId === 'endgame') {
      const remIlos = progress.cutoffRemaining.before_ilos || 0;
      if (remIlos > 0) {
        return el('div', { class: 'callout danger' },
          el('strong', null, 'Point of no return: '),
          `${remIlos} UNC / Galaxy assignment(s) still open before traveling through the Mu Relay to Ilos.`
        );
      }
      return el('div', { class: 'callout ok' }, el('strong', null, 'Ready for Ilos: '), 'Every pre-Ilos assignment is checked off!');
    }
    return null;
  }

  function renderMissions(progress) {
    if (state.currentLocation) {
      renderLocationFocus(progress);
      return;
    }

    const doneSet = new Set(state.missionsDone);
    const acqSet = new Set(state.missionsAcquired);
    const q = missionSearch.trim();

    const controls = el('div', { class: 'controls' },
      buildLocationBar(),
      el('search', null,
        el('div', { class: 'search-row' },
          el('input', {
            type: 'search',
            class: 'search-input',
            id: 'mission-search',
            value: missionSearch,
            placeholder: state.showSquadTips ? 'Search missions, NPCs, planets, squad…' : 'Search missions, NPCs, planets…',
            'aria-label': 'Search missions',
            oninput: e => {
              missionSearch = e.target.value;
              renderMissionsListOnly(progress);
            }
          }),
          q ? el('button', {
            type: 'button',
            class: 'clear-search',
            onclick: () => {
              missionSearch = '';
              render({ preserveScroll: false });
              document.getElementById('mission-search')?.focus();
            }
          }, 'Clear') : null
        )
      ),
      el('div', { class: 'segmented', role: 'group', 'aria-label': 'Group missions by' },
        ['period', 'area', 'cutoff'].map(mode => {
          const labels = { period: 'Period', area: 'Area / Planet', cutoff: 'Cutoff' };
          return el('button', {
            type: 'button',
            'aria-pressed': missionGroupBy === mode ? 'true' : 'false',
            onclick: () => {
              missionGroupBy = mode;
              render({ preserveScroll: false });
            }
          }, labels[mode]);
        })
      ),
      el('div', { class: 'filter-row' },
        el('button', {
          type: 'button',
          class: 'pill-btn',
          'aria-pressed': missionHideDone ? 'true' : 'false',
          onclick: () => {
            missionHideDone = !missionHideDone;
            render({ preserveScroll: true });
          }
        }, 'Hide done'),
        el('button', {
          type: 'button',
          class: 'pill-btn',
          'aria-pressed': missionOnlyMissable ? 'true' : 'false',
          onclick: () => {
            missionOnlyMissable = !missionOnlyMissable;
            render({ preserveScroll: true });
          }
        }, 'Missable'),
        state.showSquadTips
          ? el('button', {
            type: 'button',
            class: 'pill-btn',
            'aria-pressed': missionOnlySquad ? 'true' : 'false',
            onclick: () => {
              missionOnlySquad = !missionOnlySquad;
              render({ preserveScroll: true });
            }
          }, 'Squad tip')
          : null,
        el('span', { class: 'grow-spacer' }),
        el('button', {
          type: 'button',
          class: 'toggle-all-btn',
          dataset: { toggleAll: 'true' },
          'aria-expanded': 'false',
          onclick: handleToggleAll
        },
          el('span', { class: 'label-expand' }, 'Expand all'),
          el('span', { class: 'label-collapse' }, 'Collapse all')
        )
      )
    );

    const listHost = el('section', { class: 'accordion', id: 'missions-list', 'aria-label': 'Mission groups' });
    fillMissionsList(listHost, progress, doneSet, acqSet, q);

    mainEl.replaceChildren(
      controls,
      listHost,
      el('p', { class: 'footer-note' }, 'Tip: Pick your current planet or the Citadel above to see what not to miss before leaving.')
    );
    syncToggleAllButton();
  }

  function fillMissionsList(host, progress, doneSet, acqSet, q) {
    const groupsDef = missionGroupBy === 'period' ? D.PERIODS : missionGroupBy === 'area' ? D.AREAS : D.CUTOFFS;
    const keyProp = missionGroupBy;
    const frag = document.createDocumentFragment();
    let anyRendered = false;

    for (const grp of groupsDef) {
      const visibleAllInGroup = D.MISSIONS.filter(m => S.isMissionVisible(m, state) && m[keyProp] === grp.id);
      if (!visibleAllInGroup.length) continue;

      const filtered = visibleAllInGroup.filter(m => missionMatches(m, doneSet, q));
      if (!filtered.length) continue;
      anyRendered = true;

      const grpDone = visibleAllInGroup.filter(m => doneSet.has(m.id)).length;
      const grpTotal = visibleAllInGroup.length;
      const groupKey = `m:${missionGroupBy}:${grp.id}`;
      const isOpen = Boolean(q) || openGroups.has(groupKey);

      const bodyChildren = [];
      if (missionGroupBy === 'period') {
        const callout = buildPeriodCallout(grp.id, progress);
        if (callout) bodyChildren.push(callout);
      } else if (missionGroupBy === 'cutoff' && grp.id !== 'main_story') {
        const rem = grpTotal - grpDone;
        bodyChildren.push(
          rem > 0
            ? el('div', { class: `callout${grp.id === 'before_lockdown' || grp.id === 'before_steal_normandy' ? ' danger' : ''}` },
              el('strong', null, `${rem} remaining`),
              ` — complete ${grp.label.toLowerCase()}.`)
            : el('div', { class: 'callout ok' }, el('strong', null, 'Complete — '), 'everything in this cutoff is done.')
        );
      }

      for (const m of filtered) bodyChildren.push(buildMissionRow(m, doneSet, acqSet));

      frag.append(
        el('details', {
          class: 'group-details',
          open: isOpen,
          dataset: { groupKey }
        },
          el('summary', null,
            el('span', { class: 'summary-title' }, grp.label),
            el('span', { class: `count-badge${grpDone === grpTotal ? ' complete' : ''}` }, `${grpDone}/${grpTotal}`)
          ),
          el('div', { class: 'group-body' }, bodyChildren)
        )
      );
    }

    if (!anyRendered) {
      frag.append(el('div', { class: 'empty' }, 'No missions match your current search or filters.'));
    }
    host.replaceChildren(frag);
  }

  function renderMissionsListOnly(progress) {
    const host = document.getElementById('missions-list');
    if (!host) {
      render({ preserveScroll: true });
      return;
    }
    fillMissionsList(host, progress, new Set(state.missionsDone), new Set(state.missionsAcquired), missionSearch.trim());
    syncToggleAllButton();
  }

  /* === Render Galaxy Tab === */
  function bodyMatches(b, sys, doneSet, q) {
    if (!S.isBodyVisible(b, state)) return false;
    if (galaxyHideDone && doneSet.has(b.id)) return false;
    if (q) {
      const yieldText = Object.entries(b.yields || {}).map(([k]) => COLLECTION_LABEL.get(k) || k).join(' ');
      const hay = [
        sys.cluster,
        sys.name,
        sys.unlock,
        b.name,
        b.assignmentLabel || '',
        b.bearing || '',
        b.hazard || '',
        b.notes || '',
        yieldText
      ].join(' ');
      if (!matchesQuery(hay, q)) return false;
    }
    return true;
  }

  function buildBodyRow(b, sys, doneSet, progress, showSystemName, { focusOnTap = false } = {}) {
    const isDone = doneSet.has(b.id);
    const bp = progress.bodyItemProgress[b.id] || null;
    const isPartial = bp && bp.done > 0 && bp.done < bp.total;
    const cbId = `b-cb-${state.currentLocation ? 'loc' : 'all'}-${b.id}`;
    const detailKey = `bd:${b.id}`;

    const badges = [];
    const typeLabel = { mission: 'Plot World', land: 'Land (Mako)', survey: 'Survey', ship: 'Board Ship', station: 'Station' };
    badges.push(el('span', { class: `badge${b.bodyType === 'mission' ? ' main' : ''}` }, typeLabel[b.bodyType] || b.bodyType));
    if (b.bearing) badges.push(el('span', { class: 'badge' }, b.bearing));
    if (b.hazard) badges.push(el('span', { class: 'badge hazard' }, b.hazard));
    if (b.assignmentLabel) badges.push(el('span', { class: 'badge squad' }, b.assignmentLabel));
    if (bp) {
      badges.push(el('span', {
        class: `badge ${bp.done >= bp.total ? 'done' : bp.done > 0 ? 'persuade' : 'collect'}`
      }, `${bp.done}/${bp.total} Mako`));
    } else {
      for (const [k, count] of Object.entries(b.yields || {})) {
        const label = COLLECTION_LABEL.get(k) || k;
        const isMineral = k === 'gas' || k === 'heavy' || k === 'light' || k === 'rare';
        badges.push(el('span', { class: `badge ${isMineral ? 'mineral' : 'collect'}` }, count > 1 ? `${label} ×${count}` : label));
      }
    }

    const extra = [];
    if (bp) {
      const makoInline = buildMakoChecklist(b, progress, { card: false, showHeader: true });
      if (makoInline) extra.push(makoInline);
    }
    if (b.notes) extra.push(el('div', { class: 'detail-line' }, b.notes));
    if (b.assignmentId && MISSION_BY_ID.has(b.assignmentId)) {
      const m = MISSION_BY_ID.get(b.assignmentId);
      extra.push(
        el('div', { class: 'detail-line' },
          el('strong', null, 'Mission: '),
          m.title,
          m.persuade ? ` (${m.persuade})` : ''
        )
      );
    }
    if (b.wikiUrl) {
      extra.push(
        el('a', { class: 'wiki-link', href: b.wikiUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Mass Effect Wiki ↗')
      );
    }
    if (focusOnTap || (b.bodyType === 'land' && state.currentLocation !== `body:${b.id}`)) {
      extra.push(
        el('button', {
          type: 'button',
          class: 'btn secondary inline-link-btn',
          onclick: () => selectLocation(`body:${b.id}`)
        }, `Focus ${b.name} →`)
      );
    }

    const summaryLabel = bp ? `Mako checklist (${bp.done}/${bp.total})` : 'Notes / Link';

    return el('div', { class: `item-row${isDone ? ' done' : ''}` },
      el('div', { class: 'item-main' },
        el('label', { class: 'check-hit', for: cbId },
          el('input', {
            id: cbId,
            type: 'checkbox',
            checked: isDone,
            indeterminate: isPartial,
            'aria-label': `Mark ${b.name} surveyed or completed`,
            onchange: e => commit(S.setBodyDone(state, b.id, e.target.checked, D))
          })
        ),
        el('div', { class: 'item-content' },
          el('div', { class: 'item-title' }, b.name),
          showSystemName ? el('div', { class: 'item-alt' }, `${sys.name} · ${formatRoute(sys)}`) : null,
          el('div', { class: 'badges' }, badges)
        )
      ),
      extra.length
        ? el('details', { class: 'item-details', open: openDetails.has(detailKey), dataset: { detailKey } },
          el('summary', null, summaryLabel),
          el('div', { class: 'detail-body' }, extra)
        )
        : null
    );
  }

  function renderGalaxy(progress) {
    if (state.currentLocation) {
      renderLocationFocus(progress);
      return;
    }

    const doneSet = new Set(state.bodiesDone);
    const q = galaxySearch.trim();

    const controls = el('div', { class: 'controls' },
      buildLocationBar(),
      el('search', null,
        el('div', { class: 'search-row' },
          el('input', {
            type: 'search',
            class: 'search-input',
            id: 'galaxy-search',
            value: galaxySearch,
            placeholder: 'Search planets, clusters, asteroids, minerals…',
            'aria-label': 'Search galaxy',
            oninput: e => {
              galaxySearch = e.target.value;
              renderGalaxyListOnly(progress);
            }
          }),
          q ? el('button', {
            type: 'button',
            class: 'clear-search',
            onclick: () => {
              galaxySearch = '';
              render({ preserveScroll: false });
              document.getElementById('galaxy-search')?.focus();
            }
          }, 'Clear') : null
        )
      ),
      el('div', { class: 'segmented', role: 'group', 'aria-label': 'Group galaxy by' },
        ['route', 'cluster', 'unlock'].map(mode => {
          const labels = { route: 'Route #', cluster: 'Cluster', unlock: 'Unlock' };
          return el('button', {
            type: 'button',
            'aria-pressed': galaxyGroupBy === mode ? 'true' : 'false',
            onclick: () => {
              galaxyGroupBy = mode;
              render({ preserveScroll: false });
            }
          }, labels[mode]);
        })
      ),
      el('div', { class: 'filter-row' },
        el('button', {
          type: 'button',
          class: 'pill-btn',
          'aria-pressed': galaxyHideDone ? 'true' : 'false',
          onclick: () => {
            galaxyHideDone = !galaxyHideDone;
            render({ preserveScroll: true });
          }
        }, 'Hide done'),
        el('span', { class: 'grow-spacer' }),
        el('button', {
          type: 'button',
          class: 'toggle-all-btn',
          dataset: { toggleAll: 'true' },
          'aria-expanded': 'false',
          onclick: handleToggleAll
        },
          el('span', { class: 'label-expand' }, 'Expand all'),
          el('span', { class: 'label-collapse' }, 'Collapse all')
        )
      )
    );

    const listHost = el('section', { class: 'accordion', id: 'galaxy-list', 'aria-label': 'Star systems' });
    fillGalaxyList(listHost, doneSet, progress, q);

    mainEl.replaceChildren(
      controls,
      listHost,
      el('p', { class: 'footer-note' }, 'Mako landing planets have per-item surface checklists synced 1:1 with the Collect tab.')
    );
    syncToggleAllButton();
  }

  function fillGalaxyList(host, doneSet, progress, q) {
    const frag = document.createDocumentFragment();
    let anyRendered = false;

    if (galaxyGroupBy === 'route') {
      const sorted = [...D.SYSTEMS].sort((a, b) => firstRouteNumber(a) - firstRouteNumber(b));
      for (const sys of sorted) {
        const visibleAll = sys.bodies.filter(b => S.isBodyVisible(b, state));
        if (!visibleAll.length) continue;
        const filtered = visibleAll.filter(b => bodyMatches(b, sys, doneSet, q));
        if (!filtered.length) continue;
        anyRendered = true;

        const grpDone = visibleAll.filter(b => doneSet.has(b.id)).length;
        const grpTotal = visibleAll.length;
        const groupKey = `g:route:${sys.id}`;

        frag.append(
          el('details', {
            class: 'group-details',
            id: `sys-${sys.id}`,
            open: Boolean(q) || openGroups.has(groupKey),
            dataset: { groupKey }
          },
            el('summary', null,
              el('span', { class: 'route-badge' }, formatRoute(sys)),
              el('span', { class: 'summary-title' },
                sys.name,
                el('span', { class: 'summary-sub' }, `${sys.cluster} · ${sys.unlock}`)
              ),
              el('span', { class: `count-badge${grpDone === grpTotal ? ' complete' : ''}` }, `${grpDone}/${grpTotal}`)
            ),
            el('div', { class: 'group-body' }, filtered.map(b => buildBodyRow(b, sys, doneSet, progress, false)))
          )
        );
      }
    } else if (galaxyGroupBy === 'cluster') {
      const clusters = new Map();
      for (const sys of D.SYSTEMS) {
        if (!clusters.has(sys.cluster)) clusters.set(sys.cluster, []);
        clusters.get(sys.cluster).push(sys);
      }
      const names = Array.from(clusters.keys()).sort((a, b) => a.localeCompare(b));
      for (const clusterName of names) {
        const systems = clusters.get(clusterName).sort((a, b) => a.name.localeCompare(b.name));
        const allBodies = systems.flatMap(s => s.bodies.filter(b => S.isBodyVisible(b, state)));
        if (!allBodies.length) continue;
        const matchingPairs = [];
        for (const sys of systems) {
          for (const b of sys.bodies) {
            if (bodyMatches(b, sys, doneSet, q)) matchingPairs.push({ b, sys });
          }
        }
        if (!matchingPairs.length) continue;
        anyRendered = true;

        const grpDone = allBodies.filter(b => doneSet.has(b.id)).length;
        const groupKey = `g:cluster:${clusterName}`;
        frag.append(
          el('details', {
            class: 'group-details',
            open: Boolean(q) || openGroups.has(groupKey),
            dataset: { groupKey }
          },
            el('summary', null,
              el('span', { class: 'summary-title' },
                clusterName,
                el('span', { class: 'summary-sub' }, `${systems.length} system(s)`)
              ),
              el('span', { class: `count-badge${grpDone === allBodies.length ? ' complete' : ''}` }, `${grpDone}/${allBodies.length}`)
            ),
            el('div', { class: 'group-body' }, matchingPairs.map(({ b, sys }) => buildBodyRow(b, sys, doneSet, progress, true)))
          )
        );
      }
    } else {
      for (const up of D.UNLOCK_PERIODS) {
        const systems = D.SYSTEMS
          .filter(s => s.unlockPeriod === up.id)
          .sort((a, b) => firstRouteNumber(a) - firstRouteNumber(b));
        const allBodies = systems.flatMap(s => s.bodies.filter(b => S.isBodyVisible(b, state)));
        if (!allBodies.length) continue;
        const matchingPairs = [];
        for (const sys of systems) {
          for (const b of sys.bodies) {
            if (bodyMatches(b, sys, doneSet, q)) matchingPairs.push({ b, sys });
          }
        }
        if (!matchingPairs.length) continue;
        anyRendered = true;

        const grpDone = allBodies.filter(b => doneSet.has(b.id)).length;
        const groupKey = `g:unlock:${up.id}`;
        frag.append(
          el('details', {
            class: 'group-details',
            open: Boolean(q) || openGroups.has(groupKey),
            dataset: { groupKey }
          },
            el('summary', null,
              el('span', { class: 'summary-title' }, up.label),
              el('span', { class: `count-badge${grpDone === allBodies.length ? ' complete' : ''}` }, `${grpDone}/${allBodies.length}`)
            ),
            el('div', { class: 'group-body' }, matchingPairs.map(({ b, sys }) => buildBodyRow(b, sys, doneSet, progress, true)))
          )
        );
      }
    }

    if (!anyRendered) {
      frag.append(el('div', { class: 'empty' }, 'No planets or systems match your search or filters.'));
    }
    host.replaceChildren(frag);
  }

  function renderGalaxyListOnly(progress) {
    const host = document.getElementById('galaxy-list');
    if (!host) {
      render({ preserveScroll: true });
      return;
    }
    fillGalaxyList(host, new Set(state.bodiesDone), progress, galaxySearch.trim());
    syncToggleAllButton();
  }

  /* === Render Collect Tab === */
  function renderCollect(progress) {
    const kp = progress.keepers;

    const keeperCard = el('div', { class: 'card' },
      el('div', { class: 'card-head' },
        el('div', { class: 'card-title' }, 'Citadel: Scan the Keepers'),
        el('span', { class: `count-badge${kp.quotaMet ? ' complete' : ''}` }, kp.quotaMet ? 'Quota met' : `${kp.done}/${kp.needed}`)
      ),
      el('div', { class: 'progress-row' },
        el('div', { class: 'progress-meta' },
          el('span', { class: 'muted' }, state.edition === 'legendary' ? 'LE1 target: 20 of 21 Keepers' : 'Original 2007 target: all 21 Keepers'),
          el('strong', null, `${kp.done} / ${kp.needed} (${kp.total} total)`)
        ),
        el('progress', {
          class: kp.quotaMet ? 'met' : '',
          value: Math.min(kp.done, kp.needed),
          max: kp.needed,
          'aria-label': 'Keepers scanned progress'
        })
      ),
      el('details', {
        class: 'group-details',
        open: openGroups.has('c:keepers'),
        dataset: { groupKey: 'c:keepers' }
      },
        el('summary', null, el('span', { class: 'summary-title' }, 'All 21 Keeper locations by district')),
        el('div', { class: 'group-body' }, buildKeepersBody())
      )
    );

    const byAssignment = new Map();
    for (const col of progress.collections) {
      if (!byAssignment.has(col.assignment)) byAssignment.set(col.assignment, []);
      byAssignment.get(col.assignment).push(col);
    }

    const colCards = [];
    for (const [assignmentName, cols] of byAssignment.entries()) {
      const allMet = cols.every(c => c.quotaMet);
      const bars = cols.map(c =>
        el('div', { class: 'progress-row' },
          el('div', { class: 'progress-meta' },
            el('span', null, c.label),
            el('strong', null, `${c.found} / ${c.needed} (${c.total} total)`)
          ),
          el('progress', {
            class: c.quotaMet ? 'met' : '',
            value: Math.min(c.found, c.needed),
            max: c.needed,
            'aria-label': `${c.label} progress`
          })
        )
      );

      const locationSections = cols.map(c => {
        const key = `c:${c.id}`;
        const rows = c.locations.map(loc => {
          const cbId = `cl-${c.id}-${loc.bodyId}`;
          const isPartial = loc.foundCount > 0 && loc.foundCount < loc.count;
          const countSuffix = loc.count > 1
            ? (isPartial ? ` (${loc.foundCount}/${loc.count})` : ` (×${loc.count})`)
            : '';
          return el('div', { class: `item-row${loc.done ? ' done' : ''}` },
            el('div', { class: 'item-main' },
              el('label', { class: 'check-hit', for: cbId },
                el('input', {
                  id: cbId,
                  type: 'checkbox',
                  checked: loc.done,
                  indeterminate: isPartial,
                  'aria-label': `Mark ${loc.bodyName} surveyed`,
                  onchange: e => commit(S.setBodyDone(state, loc.bodyId, e.target.checked, D))
                })
              ),
              el('div', { class: 'item-content' },
                el('div', { class: 'item-title' }, `${loc.bodyName}${countSuffix}`),
                el('div', { class: 'item-alt' }, `${loc.cluster} › ${loc.systemName}${loc.bearing ? ` · ${loc.bearing}` : ''}`)
              )
            )
          );
        });
        return el('details', {
          class: 'group-details',
          open: openGroups.has(key),
          dataset: { groupKey: key }
        },
          el('summary', null,
            el('span', { class: 'summary-title' }, `${c.label} locations`),
            el('span', { class: `count-badge${c.quotaMet ? ' complete' : ''}` }, `${c.found}/${c.total}`)
          ),
          el('div', { class: 'group-body' }, rows)
        );
      });

      colCards.push(
        el('div', { class: 'card' },
          el('div', { class: 'card-head' },
            el('div', { class: 'card-title' }, assignmentName),
            el('span', { class: `count-badge${allMet ? ' complete' : ''}` }, allMet ? 'Quota met' : 'In progress')
          ),
          ...bars,
          ...locationSections
        )
      );
    }

    mainEl.replaceChildren(
      keeperCard,
      ...colCards,
      el('p', { class: 'footer-note' }, 'UNC collection checkboxes stay synced 1:1 with planets, Mako surface items, and asteroids in Galaxy and Location views.')
    );
  }

  /* === Render Squad & Guide Tab === */
  function renderSquad() {
    const checkpointsDetails = el('details', {
      class: 'group-details',
      open: openGroups.has('s:checkpoints'),
      dataset: { groupKey: 's:checkpoints' }
    },
      el('summary', null, el('span', { class: 'summary-title' }, 'Major Checkpoints & Lockouts')),
      el('div', { class: 'group-body' },
        D.CHECKPOINTS.map(cp =>
          el('div', { class: 'guide-card' },
            el('div', { class: 'guide-card-title' }, cp.title),
            el('p', { class: 'small muted' }, cp.detail)
          )
        )
      )
    );

    const persuadeDetails = el('details', {
      class: 'group-details',
      open: openGroups.has('s:persuade'),
      dataset: { groupKey: 's:persuade' }
    },
      el('summary', null, el('span', { class: 'summary-title' }, 'Persuade (Charm / Intimidate) Cheat Sheet')),
      el('div', { class: 'group-body' },
        el('table', { class: 'persuade-table' },
          el('caption', { class: 'visually-hidden' }, 'Charm, Intimidate, and skill checks sorted from highest to lowest'),
          el('thead', null,
            el('tr', null,
              el('th', { scope: 'col' }, 'Mission'),
              el('th', { scope: 'col' }, 'Charm'),
              el('th', { scope: 'col' }, 'Intim.'),
              el('th', { scope: 'col' }, 'Note')
            )
          ),
          el('tbody', null,
            D.PERSUADE_CHEATSHEET.map(row =>
              el('tr', null,
                el('td', null, row.mission),
                el('td', null, String(row.charm)),
                el('td', null, String(row.intimidate)),
                el('td', null, row.skill || '—')
              )
            )
          )
        )
      )
    );

    const diffDetails = el('details', {
      class: 'group-details',
      open: openGroups.has('s:diffs'),
      dataset: { groupKey: 's:diffs' }
    },
      el('summary', null, el('span', { class: 'summary-title' }, 'Legendary Edition vs. Original (2007)')),
      el('div', { class: 'group-body' },
        D.EDITION_DIFFERENCES.map(df =>
          el('div', { class: 'guide-card' },
            el('div', { class: 'guide-card-title' }, df.title),
            el('p', { class: 'small muted' }, df.detail)
          )
        )
      )
    );

    const quickRefSection = el('section', { class: 'accordion', 'aria-label': 'Reference guides' },
      checkpointsDetails,
      persuadeDetails,
      diffDetails
    );

    if (!state.showSquadTips) {
      mainEl.replaceChildren(
        el('h2', { class: 'section-heading' }, 'Quick Reference'),
        quickRefSection,
        el('button', {
          type: 'button',
          class: 'btn secondary full',
          onclick: () => commit({ ...state, showSquadTips: true }, { toast: 'Squadmate recommendations shown' })
        }, 'Show squadmate recommendations')
      );
      return;
    }

    const filterPills = el('div', { class: 'filter-row', role: 'group', 'aria-label': 'Filter matchups by squadmate' },
      el('button', {
        type: 'button',
        class: 'pill-btn',
        'aria-pressed': squadFilter === 'all' ? 'true' : 'false',
        onclick: () => { squadFilter = 'all'; render({ preserveScroll: true }); }
      }, 'All'),
      ...D.SQUADMATES.map(sq =>
        el('button', {
          type: 'button',
          class: 'pill-btn',
          'aria-pressed': squadFilter === sq.id ? 'true' : 'false',
          onclick: () => { squadFilter = sq.id; render({ preserveScroll: true }); }
        }, sq.name)
      )
    );

    const filteredGuide = D.SQUAD_GUIDE.filter(item =>
      squadFilter === 'all' || item.squadmates.includes(squadFilter)
    );

    const byGroup = new Map();
    for (const item of filteredGuide) {
      if (!byGroup.has(item.group)) byGroup.set(item.group, []);
      byGroup.get(item.group).push(item);
    }

    const matchupSections = [];
    for (const [groupName, items] of byGroup.entries()) {
      matchupSections.push(
        el('div', { class: 'card card-flush' },
          el('div', { class: 'district-heading' }, groupName),
          items.map(it =>
            el('div', { class: 'guide-card' },
              el('div', { class: 'guide-card-title' }, it.title),
              el('div', { class: 'badges' },
                el('span', { class: 'badge squad' }, `Best: ${it.recommendation}`)
              ),
              el('p', { class: 'small muted' }, it.notes)
            )
          )
        )
      );
    }

    mainEl.replaceChildren(
      el('h2', { class: 'section-heading' }, 'Squadmate Matchups for Dialogue'),
      el('p', { class: 'small muted' }, 'Adapted from Temporaryeditor78\'s Mass Effect Wiki guide. Tap a squadmate to filter, or hide these in Settings.'),
      filterPills,
      ...matchupSections,
      el('h2', { class: 'section-heading', style: 'margin-top:6px;' }, 'Quick Reference'),
      quickRefSection
    );
  }

  function render({ preserveScroll = true } = {}) {
    const scrollTop = preserveScroll ? mainEl.scrollTop : 0;
    const progress = S.computeProgress(state, D);
    updateHeader(progress);

    if (activeTab === 'missions') renderMissions(progress);
    else if (activeTab === 'galaxy') renderGalaxy(progress);
    else if (activeTab === 'collect') renderCollect(progress);
    else renderSquad();

    if (preserveScroll) mainEl.scrollTop = scrollTop;
    else mainEl.scrollTop = 0;
  }

  function handleToggleAll(e) {
    const btn = e.currentTarget;
    const expand = btn.getAttribute('aria-expanded') !== 'true';
    const items = mainEl.querySelectorAll('section.accordion > details.group-details');
    for (const d of items) {
      d.open = expand;
      const key = d.dataset.groupKey;
      if (key) {
        if (expand) openGroups.add(key);
        else openGroups.delete(key);
      }
    }
    btn.setAttribute('aria-expanded', expand ? 'true' : 'false');
  }

  /* === Settings & Save Dialog === */
  function openSettingsDialog() {
    const pinnacleWrap = el('div', { id: 'pinnacle-opt-wrap', hidden: state.edition !== 'legendary' },
      el('label', { class: 'checkbox-line', for: 'opt-pinnacle' },
        el('input', {
          id: 'opt-pinnacle',
          type: 'checkbox',
          checked: Boolean(state.includePinnacleMod),
          onchange: e => commit(
            { ...state, includePinnacleMod: e.target.checked },
            { toast: e.target.checked ? 'Pinnacle Station shown' : 'Pinnacle Station hidden' }
          )
        }),
        'Include Pinnacle Station (PC Mod)'
      )
    );

    const squadTipsToggle = el('label', { class: 'checkbox-line', for: 'opt-squad-tips' },
      el('input', {
        id: 'opt-squad-tips',
        type: 'checkbox',
        checked: state.showSquadTips !== false,
        onchange: e => commit(
          { ...state, showSquadTips: e.target.checked },
          { toast: e.target.checked ? 'Squadmate recommendations shown' : 'Squadmate recommendations hidden' }
        )
      }),
      'Show squadmate recommendations'
    );

    const bgSelect = el('select', {
      id: 'opt-bg',
      onchange: e => commit({ ...state, background: e.target.value }, { toast: 'Background filter updated' })
    }, D.BACKGROUNDS.map(b => el('option', { value: b.id, selected: state.background === b.id }, b.label)));

    const themeSeg = el('div', { class: 'segmented', role: 'group', 'aria-label': 'Color theme' },
      ['system', 'light', 'dark'].map(t =>
        el('button', {
          type: 'button',
          'aria-pressed': state.theme === t ? 'true' : 'false',
          onclick: () => {
            commit({ ...state, theme: t });
            openSettingsDialog();
          }
        }, t.charAt(0).toUpperCase() + t.slice(1))
      )
    );

    const edSeg = el('div', { class: 'segmented', role: 'group', 'aria-label': 'Game edition' },
      D.EDITIONS.map(ed =>
        el('button', {
          type: 'button',
          'aria-pressed': state.edition === ed.id ? 'true' : 'false',
          onclick: () => {
            commit({ ...state, edition: ed.id }, { toast: `Switched to ${ed.label}` });
            openSettingsDialog();
          }
        }, ed.label)
      )
    );

    const notesArea = el('textarea', {
      id: 'opt-notes',
      maxlength: S.MAX_NOTES_LENGTH,
      placeholder: 'Romance choice, morality target, Wrex/Virmire plan…',
      oninput: e => {
        state = { ...state, notes: e.target.value };
        persistState();
      }
    }, state.notes || '');

    dialogEl.replaceChildren(
      el('div', { class: 'dialog-head' },
        el('h1', { id: 'dialog-title' }, 'Settings & Save'),
        el('button', {
          type: 'button',
          class: 'icon-button dialog-close',
          'aria-label': 'Close settings',
          onclick: () => dialogEl.close()
        }, '✕')
      ),
      el('fieldset', { class: 'field', style: 'border:0;padding:0;margin:0;' },
        el('legend', null, 'Game Edition'),
        edSeg
      ),
      pinnacleWrap,
      squadTipsToggle,
      el('div', { class: 'field' },
        el('label', { for: 'opt-bg' }, 'Shepard Background Assignment'),
        bgSelect
      ),
      el('fieldset', { class: 'field', style: 'border:0;padding:0;margin:0;' },
        el('legend', null, 'Theme'),
        themeSeg
      ),
      el('div', { class: 'field' },
        el('label', { for: 'opt-notes' }, 'Playthrough Notes (saved in JSON)'),
        notesArea
      ),
      el('hr', { class: 'divider' }),
      el('div', { class: 'dialog-actions' },
        el('button', { type: 'button', class: 'btn primary', onclick: exportJson }, 'Export JSON'),
        el('button', {
          type: 'button',
          class: 'btn secondary',
          onclick: () => importFileEl.click()
        }, 'Import JSON')
      ),
      el('button', {
        type: 'button',
        class: 'btn danger full',
        onclick: openResetConfirmDialog
      }, 'Reset progress'),
      el('p', { class: 'small muted' }, 'Everything autosaves in your browser on this device. Export JSON before clearing browser data or switching devices.')
    );

    if (!dialogEl.open) dialogEl.showModal();
  }

  function openResetConfirmDialog() {
    dialogEl.replaceChildren(
      el('div', { class: 'dialog-head' },
        el('h1', { id: 'dialog-title' }, 'Reset all progress?'),
        el('button', {
          type: 'button',
          class: 'icon-button dialog-close',
          'aria-label': 'Close',
          onclick: () => dialogEl.close()
        }, '✕')
      ),
      el('p', { class: 'small muted' }, 'This clears all checked missions, surveyed planets, Mako surface items, Keepers, and notes. Export JSON first if you want a backup.'),
      el('div', { class: 'dialog-actions' },
        el('button', {
          type: 'button',
          class: 'btn secondary',
          autofocus: true,
          onclick: () => dialogEl.close()
        }, 'Cancel'),
        el('button', {
          type: 'button',
          class: 'btn danger',
          onclick: () => {
            storageCorrupt = false;
            corruptRaw = null;
            commit(S.createDefaultState(), { toast: 'Progress reset (tap Undo to restore)' });
            dialogEl.close();
          }
        }, 'Reset')
      )
    );
    if (!dialogEl.open) dialogEl.showModal();
  }

  function openImportPreviewDialog(importedState) {
    const p = S.computeProgress(importedState, D);
    const edLabel = importedState.edition === 'legendary' ? 'Legendary Edition' : 'Original (2007)';
    dialogEl.replaceChildren(
      el('div', { class: 'dialog-head' },
        el('h1', { id: 'dialog-title' }, 'Import save file?'),
        el('button', {
          type: 'button',
          class: 'icon-button dialog-close',
          'aria-label': 'Close',
          onclick: () => dialogEl.close()
        }, '✕')
      ),
      el('p', { class: 'small' }, `Replace current checklist with this ${edLabel} save?`),
      el('div', { class: 'callout' },
        `${p.missions.done}/${p.missions.total} missions · ${p.bodies.done}/${p.bodies.total} worlds · ${p.keepers.done}/${p.keepers.needed} Keepers`
      ),
      el('div', { class: 'dialog-actions' },
        el('button', {
          type: 'button',
          class: 'btn secondary',
          autofocus: true,
          onclick: () => dialogEl.close()
        }, 'Cancel'),
        el('button', {
          type: 'button',
          class: 'btn primary',
          onclick: () => {
            storageCorrupt = false;
            corruptRaw = null;
            commit(importedState, { toast: 'Save file imported' });
            dialogEl.close();
          }
        }, 'Import & Replace')
      )
    );
    if (!dialogEl.open) dialogEl.showModal();
  }

  /* === Event Listeners === */
  mainEl.addEventListener('toggle', e => {
    const t = e.target;
    if (!(t instanceof HTMLDetailsElement)) return;
    if (t.dataset.groupKey) {
      if (t.open) openGroups.add(t.dataset.groupKey);
      else openGroups.delete(t.dataset.groupKey);
      syncToggleAllButton();
    } else if (t.dataset.detailKey) {
      if (t.open) openDetails.add(t.dataset.detailKey);
      else openDetails.delete(t.dataset.detailKey);
    }
  }, { capture: true });

  for (const btn of navButtons) {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      render({ preserveScroll: false });
      mainEl.focus({ preventScroll: false });
    });
  }

  editionQuickBtn.addEventListener('click', () => {
    const nextEdition = state.edition === 'legendary' ? 'original' : 'legendary';
    const nextLabel = nextEdition === 'legendary' ? 'Legendary Edition' : 'Original (2007)';
    commit({ ...state, edition: nextEdition }, { toast: `Switched to ${nextLabel}` });
  });

  undoBtn.addEventListener('click', doUndo);
  menuBtn.addEventListener('click', openSettingsDialog);

  importFileEl.addEventListener('change', async () => {
    const file = importFileEl.files?.[0];
    importFileEl.value = '';
    if (!file) return;
    if (file.size > S.MAX_IMPORT_BYTES) {
      showToast('File is too large (1 MB max).');
      return;
    }
    try {
      const text = await file.text();
      const imported = S.parseImportJson(text, D);
      openImportPreviewDialog(imported);
    } catch (err) {
      showToast(err?.message || 'Invalid save file.');
    }
  });

  recoveryDownloadBtn.addEventListener('click', () => {
    downloadFile('me1-checklist-raw-backup.txt', corruptRaw || '', 'text/plain');
    showToast('Downloaded raw backup');
  });
  recoveryImportBtn.addEventListener('click', () => importFileEl.click());
  recoveryResetBtn.addEventListener('click', openResetConfirmDialog);

  /* Safari fallback for <dialog closedby="any"> */
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    dialogEl.addEventListener('pointerdown', e => {
      pressedOutside = isOutside(e, dialogEl);
    });
    dialogEl.addEventListener('pointerup', e => {
      if (pressedOutside && isOutside(e, dialogEl)) dialogEl.close();
      pressedOutside = false;
    });
  }

  /* Clear stale dialog returnValue on close */
  dialogEl.addEventListener('close', () => {
    dialogEl.returnValue = '';
  });

  /* Boot */
  loadInitialState();
  applyTheme();
  render({ preserveScroll: false });
})();
