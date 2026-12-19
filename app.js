/* Mass Effect 1 Checklist browser app — zero dependencies, plain JS, Material Design 3 UI. */
(function () {
  'use strict';

  const D = window.ME1Data;
  const S = window.ME1State;
  const MAX_UNDO = 20;
  const UI_STORAGE_KEY = 'me1-checklist-ui';
  const VALID_TABS = new Set(['here', 'missions', 'galaxy', 'collect', 'squad']);
  const ONE_WAY_HUBS = new Set(['eden_prime', 'therum', 'feros', 'noveria', 'x57', 'virmire', 'ilos']);
  const PLOT_WORLD_IDS = ['main_therum', 'main_feros', 'main_noveria', 'main_virmire'];
  const PLOT_ID_TO_AREA = {
    main_therum: 'therum',
    main_feros: 'feros',
    main_noveria: 'noveria',
    main_virmire: 'virmire'
  };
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
  const HUB_MAIN_MISSION_ID = {
    eden_prime: 'main_eden_prime',
    therum: 'main_therum',
    noveria: 'main_noveria',
    feros: 'main_feros',
    virmire: 'main_virmire',
    ilos: 'main_ilos'
  };
  const STORY_PROGRESSION = [
    { id: 'main_eden_prime', bodyId: 'utopia_eden_prime', label: 'Eden Prime' },
    { id: 'main_therum', bodyId: 'knossos_therum', label: 'Therum' },
    { id: 'main_noveria', bodyId: 'pax_noveria', label: 'Noveria' },
    { id: 'main_feros', bodyId: 'theseus_feros', label: 'Feros' },
    { id: 'main_virmire', bodyId: 'hoc_virmire', label: 'Virmire' },
    { id: 'main_ilos', bodyId: 'refuge_ilos', label: 'Ilos' }
  ];
  const DISTRICT_CHIPS = [
    { id: 'all', label: 'All' },
    { id: 'Citadel Tower', label: 'Tower' },
    { id: 'Presidium', label: 'Presidium' },
    { id: 'Wards Access', label: 'Wards Access' },
    { id: 'The Wards', label: 'Wards' },
    { id: 'C-Sec & Docking Bay', label: 'C-Sec & Docks' }
  ];
  const SHORT_CUTOFF_LABEL = {
    before_leave_noveria: 'Before leaving Noveria',
    before_leave_feros: 'Before leaving Feros',
    before_lockdown: 'Before Lockdown',
    during_virmire: 'During Virmire',
    before_steal_normandy: 'Before stealing Normandy',
    before_ilos: 'Before Ilos'
  };

  /* Trusted constant inline SVG icons (no external icon fonts or CDNs) */
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ICONS = {
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    pin: '<path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/>',
    openNew: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    warning: '<path d="M12 3.5 2.5 20h19L12 3.5z"/><path d="M12 10v4.5M12 17.5h.01"/>',
    lockOpen: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    squad: '<circle cx="9" cy="8" r="3.2"/><path d="M3 19c0-3.2 2.7-5.5 6-5.5s6 2.3 6 5.5"/><circle cx="17" cy="9" r="2.4"/><path d="M17.2 13.8c2.2.3 3.8 2 3.8 4.4"/>',
    history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>'
  };

  function icon(name, cls = 'ic') {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', cls);
    svg.innerHTML = ICONS[name];
    return svg;
  }

  let state = S.createDefaultState();
  let undoStack = [];
  let storageCorrupt = false;
  let corruptRaw = null;
  let toastTimer = null;
  let wakeLockSentinel = null;

  /* UI preferences stored separately from me1-checklist-v1 */
  let uiPrefs = loadUiPrefs();
  let activeTab = uiPrefs.activeTab;
  let missionGroupBy = uiPrefs.missionGroupBy;
  let galaxyGroupBy = uiPrefs.galaxyGroupBy;
  let collectRemainingOnly = uiPrefs.collectRemainingOnly;
  let keepScreenOn = uiPrefs.keepScreenOn;
  let recentLocations = uiPrefs.recentLocations;

  /* Transient filter/search state */
  let hereSearch = '';
  let hereSearchOpen = false;
  let citadelDistrict = 'all';
  let missionSearch = '';
  let galaxySearch = '';
  let missionHideDone = false;
  let missionOnlyMissable = false;
  let missionOnlyActive = false;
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
  const headerEl = document.querySelector('.header');
  const mainEl = document.getElementById('main');
  const editionBadgeEl = document.getElementById('edition-badge');
  const saveStateEl = document.getElementById('save-state');
  const cutoffMeterBtn = document.getElementById('cutoff-meter');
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

  /* UI preferences storage */
  function loadUiPrefs() {
    const defaults = {
      activeTab: 'here',
      recentLocations: [],
      keepScreenOn: false,
      collectRemainingOnly: false,
      missionGroupBy: 'period',
      galaxyGroupBy: 'route'
    };
    try {
      const raw = localStorage.getItem(UI_STORAGE_KEY);
      if (!raw) return defaults;
      const p = JSON.parse(raw);
      if (!p || typeof p !== 'object') return defaults;
      return {
        activeTab: VALID_TABS.has(p.activeTab) ? p.activeTab : 'here',
        recentLocations: Array.isArray(p.recentLocations)
          ? p.recentLocations.filter(k => typeof k === 'string' && k.length > 0).slice(0, 3)
          : [],
        keepScreenOn: Boolean(p.keepScreenOn),
        collectRemainingOnly: Boolean(p.collectRemainingOnly),
        missionGroupBy: ['period', 'area', 'cutoff'].includes(p.missionGroupBy) ? p.missionGroupBy : 'period',
        galaxyGroupBy: ['route', 'cluster', 'unlock'].includes(p.galaxyGroupBy) ? p.galaxyGroupBy : 'route'
      };
    } catch {
      return defaults;
    }
  }

  function saveUiPrefs() {
    try {
      localStorage.setItem(UI_STORAGE_KEY, JSON.stringify({
        activeTab,
        recentLocations: recentLocations.slice(0, 3),
        keepScreenOn,
        collectRemainingOnly,
        missionGroupBy,
        galaxyGroupBy
      }));
    } catch {
      /* Ignore UI storage errors (e.g. private browsing quota) */
    }
  }

  /* Screen Wake Lock */
  async function syncWakeLock() {
    if (!('wakeLock' in navigator)) return;
    if (!keepScreenOn || document.visibilityState !== 'visible') {
      if (wakeLockSentinel) {
        try {
          await wakeLockSentinel.release();
        } catch {
          /* Ignore release error */
        }
        wakeLockSentinel = null;
      }
      return;
    }
    if (wakeLockSentinel) return;
    try {
      wakeLockSentinel = await navigator.wakeLock.request('screen');
      wakeLockSentinel.addEventListener('release', () => {
        wakeLockSentinel = null;
      });
    } catch {
      wakeLockSentinel = null;
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && keepScreenOn) {
      syncWakeLock();
    }
  });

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

  /* Quiet dot-separated metadata helper & restrained indicator chip */
  function metaLine(segs, cls = 'li-meta', lead = []) {
    const parts = segs.filter(Boolean).map(s => (typeof s === 'string' ? { text: s } : s));
    if (!parts.length && !lead.length) return null;
    return el('span', { class: cls },
      lead,
      parts.map(p => el('span', { class: `seg${p.tone ? ` seg-${p.tone}` : ''}` }, p.text))
    );
  }

  function indicatorChip({ tone, icon: ic, text }) {
    return el('span', { class: `ind ind-${tone}` }, ic ? icon(ic, 'ic xs') : null, text);
  }

  function cap(s) {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function showToast(msg, { actionLabel = null, onAction = null } = {}) {
    const nodes = [el('span', { class: 'toast-msg' }, msg)];
    if (actionLabel) {
      nodes.push(el('button', {
        type: 'button',
        class: 'toast-action',
        onclick: () => {
          toastEl.classList.remove('show');
          if (typeof onAction === 'function') onAction();
        }
      }, actionLabel));
    }
    toastEl.replaceChildren(...nodes);
    toastEl.classList.toggle('has-action', Boolean(actionLabel));
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('show');
    }, actionLabel ? 5000 : 2400);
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

  function isLocationValidForEdition(key, st) {
    if (!key) return false;
    if (key === 'hub:citadel' || key === 'hub:normandy') return true;
    if (key.startsWith('body:')) {
      const info = BODY_INFO_BY_ID.get(key.slice(5));
      return Boolean(info && S.isBodyVisible(info.body, st));
    }
    if (key.startsWith('sys:')) {
      const sys = SYSTEM_BY_ID.get(key.slice(4));
      return Boolean(sys && sys.bodies.some(b => S.isBodyVisible(b, st)));
    }
    return false;
  }

  function sanitizeLocationForEdition(st) {
    if (!st.currentLocation) return st;
    if (!isLocationValidForEdition(st.currentLocation, st)) {
      return { ...st, currentLocation: '' };
    }
    return st;
  }

  function loadInitialState() {
    try {
      const raw = localStorage.getItem(S.STORAGE_KEY);
      if (raw === null) {
        state = S.createDefaultState();
        setSaveStatus('Saved');
        return;
      }
      const parsed = JSON.parse(raw);
      state = sanitizeLocationForEdition(S.validateState(parsed, D));
      setSaveStatus('Saved');
    } catch {
      storageCorrupt = true;
      try {
        corruptRaw = localStorage.getItem(S.STORAGE_KEY);
      } catch {
        corruptRaw = null;
      }
      state = S.createDefaultState();
      setSaveStatus('Recovery', true);
    }
  }

  function persistState() {
    if (storageCorrupt) return false;
    try {
      localStorage.setItem(S.STORAGE_KEY, S.exportSaveJson(state));
      setSaveStatus('Saved');
      return true;
    } catch {
      setSaveStatus('Memory only', true);
      showToast('Storage full or blocked — export JSON to save');
      return false;
    }
  }

  function commit(nextState, { pushUndo = true, toast = null, undoable = false, preserveScroll = true } = {}) {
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
    if (toast) {
      showToast(toast, undoable && pushUndo ? { actionLabel: 'Undo', onAction: doUndo } : undefined);
    }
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

  function firstRouteNumberFromOrder(routeOrder) {
    const arr = routeOrder && routeOrder[state.edition];
    return Array.isArray(arr) && arr.length ? arr[0] : 999;
  }

  function firstRouteNumber(sys) {
    return firstRouteNumberFromOrder(sys.routeOrder);
  }

  function shortClusterName(cluster) {
    return cluster.replace(/\s+(Cluster|Nebula|Expanse)$/i, '');
  }

  function shortLocationLabel(key) {
    if (key === 'hub:citadel') return 'The Citadel';
    if (key === 'hub:normandy') return 'Normandy';
    if (key.startsWith('body:')) {
      const info = BODY_INFO_BY_ID.get(key.slice(5));
      return info ? info.body.name : '';
    }
    if (key.startsWith('sys:')) {
      const sys = SYSTEM_BY_ID.get(key.slice(4));
      return sys ? sys.name.replace(' System', '') : '';
    }
    return '';
  }

  function matchesQuery(text, query) {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    const hay = text.toLowerCase();
    return words.every(w => hay.includes(w));
  }

  function getStoryProgress(doneSet) {
    const remainingIds = PLOT_WORLD_IDS.filter(id => !doneSet.has(id));
    const plotDoneCount = PLOT_WORLD_IDS.length - remainingIds.length;
    const remainingPlotMission = remainingIds.length === 1 ? (MISSION_BY_ID.get(remainingIds[0]) || null) : null;
    const remainingPlotArea = remainingPlotMission ? (PLOT_ID_TO_AREA[remainingPlotMission.id] || null) : null;
    return {
      plotDoneCount,
      remainingPlotMission,
      remainingPlotArea,
      exposeSarenDone: doneSet.has('main_expose_saren'),
      lockdownDone: doneSet.has('main_lockdown'),
      ilosDone: doneSet.has('main_ilos')
    };
  }

  function getNextRouteSystem(currentSysId, bodyDoneSet) {
    const sorted = D.SYSTEMS
      .filter(s => s.bodies.some(b => S.isBodyVisible(b, state)))
      .sort((a, b) => firstRouteNumber(a) - firstRouteNumber(b));
    if (!sorted.length) return null;
    const hasOpen = sys => sys.bodies.some(b => S.isBodyVisible(b, state) && !bodyDoneSet.has(b.id));
    if (!currentSysId) return sorted.find(hasOpen) || null;
    const idx = sorted.findIndex(s => s.id === currentSysId);
    if (idx === -1) return sorted.find(hasOpen) || null;
    for (let offset = 1; offset < sorted.length; offset += 1) {
      const candidate = sorted[(idx + offset) % sorted.length];
      if (hasOpen(candidate)) return candidate;
    }
    return null;
  }

  function getTargetForMission(m) {
    if (m.systemId && SYSTEM_BY_ID.has(m.systemId) && m.area !== 'citadel') {
      const sys = SYSTEM_BY_ID.get(m.systemId);
      const linkedBodies = sys.bodies.filter(b => S.isBodyVisible(b, state) && b.assignmentId === m.id);
      if (linkedBodies.length === 1) {
        return { key: `body:${linkedBodies[0].id}`, label: `Open ${linkedBodies[0].name}` };
      }
      return { key: `sys:${sys.id}`, label: `Open ${sys.name}` };
    }
    if (m.area === 'citadel') {
      return { key: 'hub:citadel', label: 'Open The Citadel' };
    }
    if (m.area === 'normandy') {
      return { key: 'hub:normandy', label: 'Open Normandy' };
    }
    return null;
  }

  function jumpToMissionTarget(m) {
    const target = getTargetForMission(m);
    if (!target) return;
    hereSearch = '';
    hereSearchOpen = false;
    activeTab = 'here';
    selectLocation(target.key);
  }

  function selectLocation(locationKey) {
    if (locationKey) {
      recentLocations = [locationKey, ...recentLocations.filter(k => k !== locationKey)].slice(0, 3);
    }
    hereSearch = '';
    hereSearchOpen = false;
    saveUiPrefs();
    commit({ ...state, currentLocation: locationKey }, { pushUndo: false, preserveScroll: false });
  }

  function setActiveTab(tab) {
    if (!VALID_TABS.has(tab)) return;
    activeTab = tab;
    saveUiPrefs();
    render({ preserveScroll: false });
    mainEl.focus({ preventScroll: false });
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
    editionBadgeEl.textContent = edMeta.shortLabel + (state.edition === 'legendary' && state.includePinnacleMod ? ' + Mod' : '');

    const doneSet = new Set(state.missionsDone);
    const sp = getStoryProgress(doneSet);
    const remLock = progress.cutoffRemaining.before_lockdown || 0;
    const remSteal = progress.cutoffRemaining.before_steal_normandy || 0;
    const remIlos = progress.cutoffRemaining.before_ilos || 0;

    if (sp.plotDoneCount < 4) {
      cutoffMeterBtn.textContent = remLock > 0
        ? `Before 4th plot world: ${remLock} left ›`
        : `Pre-Lockdown clear · ${remIlos} before Ilos ›`;
    } else if (!sp.lockdownDone) {
      cutoffMeterBtn.textContent = `Citadel Lockdown: ${remSteal} left ›`;
    } else if (!sp.ilosDone) {
      cutoffMeterBtn.textContent = `Before Ilos: ${remIlos} left ›`;
    } else {
      cutoffMeterBtn.textContent = `${progress.missions.done}/${progress.missions.total} missions · ${progress.bodies.done}/${progress.bodies.total} worlds`;
    }

    undoBtn.disabled = undoStack.length === 0;
    recoveryBanner.hidden = !storageCorrupt;
    if (navSquadLabelEl) navSquadLabelEl.textContent = state.showSquadTips ? 'Squad' : 'Guide';
    for (const btn of navButtons) {
      if (btn.dataset.tab === activeTab) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    }
  }

  function buildFourthPlotCallout(progress, sp, doneSet) {
    const remLock = progress.cutoffRemaining.before_lockdown || 0;
    const remNov = progress.cutoffRemaining.before_leave_noveria || 0;
    const remFer = progress.cutoffRemaining.before_leave_feros || 0;
    const total = remLock + remNov + remFer;
    if (total === 0) {
      return {
        openCount: 0,
        node: el('div', { class: 'callout ok' },
          el('strong', null, 'Pre-Lockdown clear. '),
          'No pre-Lockdown Citadel, Noveria, or Feros assignments remain.'
        )
      };
    }

    const openParts = [];
    const missedParts = [];
    if (remLock > 0) openParts.push(`${remLock} Citadel/pre-Lockdown`);
    if (remNov > 0) {
      if (doneSet.has('main_noveria')) missedParts.push(`Noveria missed (${remNov})`);
      else openParts.push(`${remNov} Noveria`);
    }
    if (remFer > 0) {
      if (doneSet.has('main_feros')) missedParts.push(`Feros missed (${remFer})`);
      else openParts.push(`${remFer} Feros`);
    }

    const lead = sp.remainingPlotMission
      ? `Finishing ${AREA_LABEL.get(sp.remainingPlotArea) || sp.remainingPlotMission.title} (your 4th plot world) closes the Citadel permanently.`
      : 'Finishing your 4th plot world triggers Citadel Lockdown and closes the Citadel permanently.';
    const segments = [];
    if (openParts.length) segments.push(`Still open: ${openParts.join(', ')}.`);
    if (missedParts.length) segments.push(`${missedParts.join(', ')}.`);

    return {
      openCount: remLock + (doneSet.has('main_noveria') ? 0 : remNov) + (doneSet.has('main_feros') ? 0 : remFer),
      node: el('div', { class: 'callout danger' },
        el('strong', null, '4th plot world cutoff: '),
        `${lead} ${segments.join(' ')}`
      )
    };
  }

  /* === Location Search-Bar Pill (sticky in Here tab) === */
  function buildLocationSticky() {
    const searchExpanded = hereSearchOpen || Boolean(hereSearch.trim());

    if (searchExpanded) {
      const clearBtn = el('button', {
        type: 'button',
        class: 'icon-button',
        id: 'here-search-clear',
        hidden: !hereSearch,
        'aria-label': 'Clear search',
        onclick: () => {
          hereSearch = '';
          const inp = document.getElementById('here-search');
          if (inp) {
            inp.value = '';
            inp.focus();
          }
          clearBtn.hidden = true;
          renderHereContentOnly(S.computeProgress(state, D));
        }
      }, icon('close'));

      return el('div', { class: 'location-sticky' },
        el('search', null,
          el('div', { class: 'location-bar search-mode' },
            el('button', {
              type: 'button',
              class: 'icon-button',
              'aria-label': 'Close search',
              onclick: () => {
                hereSearch = '';
                hereSearchOpen = false;
                render({ preserveScroll: true });
              }
            }, icon('back')),
            el('input', {
              type: 'search',
              class: 'search-input',
              id: 'here-search',
              value: hereSearch,
              placeholder: 'Search missions, planets, Keepers',
              'aria-label': 'Global search',
              oninput: e => {
                hereSearch = e.target.value;
                clearBtn.hidden = !hereSearch;
                renderHereContentOnly(S.computeProgress(state, D));
              }
            }),
            clearBtn
          )
        )
      );
    }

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
      class: `location-select${state.currentLocation === '' ? ' is-empty' : ''}`,
      'aria-label': 'Current location',
      onchange: e => selectLocation(e.target.value)
    },
      el('option', { value: '', selected: state.currentLocation === '' }, 'Pick current location…'),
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

    return el('div', { class: 'location-sticky' },
      el('div', { class: 'location-bar' },
        icon('pin'),
        el('label', { class: 'visually-hidden', for: 'location-select' }, 'Current location'),
        el('span', { class: 'select-wrap' }, selectEl),
        el('button', {
          type: 'button',
          class: 'icon-button',
          'aria-label': 'Search everything',
          'aria-pressed': 'false',
          onclick: () => {
            hereSearchOpen = true;
            render({ preserveScroll: true });
            document.getElementById('here-search')?.focus();
          }
        }, icon('search')),
        state.currentLocation
          ? el('button', {
            type: 'button',
            class: 'icon-button',
            'aria-label': 'Clear location (show overview)',
            onclick: () => selectLocation('')
          }, icon('close'))
          : null
      )
    );
  }

  function buildRecentChips() {
    const validRecents = recentLocations
      .filter(k => k !== state.currentLocation && isLocationValidForEdition(k, state))
      .slice(0, 3);
    if (!validRecents.length) return null;
    return el('div', { class: 'chip-row', role: 'group', 'aria-label': 'Recent locations' },
      icon('history', 'ic sm chip-row-ic'),
      validRecents.map(key =>
        el('button', {
          type: 'button',
          class: 'mini-chip',
          onclick: () => selectLocation(key)
        }, shortLocationLabel(key))
      )
    );
  }

  /* === Reusable Mako Surface Checklist === */
  function buildMakoChecklist(body, progress, { card = true, showHeader = true, showNote = true } = {}) {
    const items = S.getBodyCollectibles(body, D);
    if (!items.length) return null;
    const itemDoneSet = new Set(state.bodyItemsDone);
    const bp = progress.bodyItemProgress[body.id] || { done: 0, total: items.length };
    const allDone = bp.done >= bp.total;

    const rows = items.map(it => {
      const checked = itemDoneSet.has(it.id);
      const cbId = `mi-${card ? 'c' : 'g'}-${it.id}`;
      const labelNode = it.isSite
        ? el('span', { class: 'mako-label' },
          'Mission site',
          el('span', { class: 'li-support' }, it.label.replace(/^Mission site · /, ''))
        )
        : el('span', { class: 'mako-label' }, it.label);
      return el('label', { class: `mako-item${checked ? ' done' : ''}${it.isSite ? ' is-site' : ''}`, for: cbId },
        el('input', {
          id: cbId,
          type: 'checkbox',
          checked,
          onchange: e => commit(S.setBodyItemDone(state, body.id, it.id, e.target.checked, D))
        }),
        labelNode
      );
    });

    const head = showHeader
      ? el('div', { class: 'mako-head' },
        el('strong', { class: 'mako-head-title' }, 'Mako surface'),
        el('span', { class: `count${allDone ? ' complete' : ''}` }, `${bp.done}/${bp.total}`),
        el('button', {
          type: 'button',
          class: 'mako-bulk-btn',
          onclick: () => commit(
            S.setBodyDone(state, body.id, !allDone, D),
            {
              toast: allDone ? `${body.name} surface cleared` : `${body.name} surface marked complete`,
              undoable: true
            }
          )
        }, allDone ? 'Clear all' : 'Mark all')
      )
      : null;

    const progressBar = showHeader
      ? el('progress', {
        class: `li-progress${allDone ? ' met' : ''}`,
        value: bp.done,
        max: bp.total,
        'aria-label': `Mako surface progress for ${body.name}`
      })
      : null;

    const extraNotes = [];
    if (showNote && card) {
      extraNotes.push(el('div', null, 'Generic salvage crates & debris aren\'t tracked.'));
      if (body.notes) extraNotes.push(el('div', null, el('strong', null, 'Note: '), body.notes));
    }

    return el('div', { class: card ? 'mako-card' : 'mako-inline' },
      head,
      progressBar,
      el('div', { class: 'mako-list' }, rows),
      extraNotes.length ? el('div', { class: 'location-note-box' }, extraNotes) : null
    );
  }

  /* === Reusable Keepers Checklist Body === */
  function buildKeepersBody(filterDistrict = 'all', query = '') {
    const kDoneSet = new Set(state.keepersDone);
    const districts = new Map();
    for (const k of D.KEEPERS) {
      if (filterDistrict !== 'all' && k.district !== filterDistrict) continue;
      if (query && !matchesQuery(`${k.district} ${k.label} ${k.note || ''}`, query)) continue;
      if (!districts.has(k.district)) districts.set(k.district, []);
      districts.get(k.district).push(k);
    }
    if (!districts.size) {
      return [el('p', { class: 'empty-inline muted' }, 'No Keepers match this filter.')];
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
              el('label', { class: 'row-check-label', for: cbId },
                el('input', {
                  id: cbId,
                  type: 'checkbox',
                  checked: isDone,
                  'aria-label': `Keeper: ${k.label}`,
                  onchange: e => commit(S.setKeeperDone(state, k.id, e.target.checked))
                }),
                el('span', { class: 'item-content' },
                  el('span', { class: 'item-title' }, k.label),
                  k.note ? el('span', { class: 'li-support' }, k.note) : null
                )
              )
            )
          )
        );
      }
    }
    return keeperBody;
  }

  /* === Global Search Results (inside Here tab) === */
  function buildHereSearchResults(q, progress) {
    const doneSet = new Set(state.missionsDone);
    const acqSet = new Set(state.missionsAcquired);
    const bodyDoneSet = new Set(state.bodiesDone);
    const sections = [];

    const matchedMissions = D.MISSIONS.filter(m => {
      if (!S.isMissionVisible(m, state)) return false;
      const hay = [
        m.title, m.altTitle || '', m.found || '', m.takesPlace || '',
        m.notes || '', m.persuade || '', m.district || '',
        (m.skills || []).join(' '),
        state.showSquadTips && m.squadTip ? m.squadTip.note + ' ' + m.squadTip.squad.join(' ') : '',
        AREA_LABEL.get(m.area) || '',
        CUTOFF_LABEL.get(m.cutoff) || ''
      ].join(' ');
      return matchesQuery(hay, q);
    });

    if (matchedMissions.length) {
      sections.push(
        el('div', { class: 'card card-flush' },
          el('div', { class: 'location-section-head' },
            el('h3', null, 'Missions'),
            el('span', { class: 'count' }, `${matchedMissions.filter(m => doneSet.has(m.id)).length}/${matchedMissions.length}`)
          ),
          matchedMissions.slice(0, 40).map(m => buildMissionRow(m, doneSet, acqSet, { focusCompact: true }))
        )
      );
    }

    const matchedBodies = [];
    for (const sys of D.SYSTEMS) {
      for (const b of sys.bodies) {
        if (!S.isBodyVisible(b, state)) continue;
        const yieldText = Object.keys(b.yields || {}).map(k => COLLECTION_LABEL.get(k) || k).join(' ');
        const hay = [sys.cluster, sys.name, sys.unlock, b.name, b.assignmentLabel || '', b.bearing || '', b.hazard || '', b.notes || '', yieldText].join(' ');
        if (matchesQuery(hay, q)) matchedBodies.push({ b, sys });
      }
    }
    if (matchedBodies.length) {
      sections.push(
        el('div', { class: 'card card-flush' },
          el('div', { class: 'location-section-head' },
            el('h3', null, 'Planets & bodies'),
            el('span', { class: 'count' }, `${matchedBodies.length}`)
          ),
          matchedBodies.slice(0, 40).map(({ b, sys }) => buildBodyRow(b, sys, bodyDoneSet, progress, true, { focusOnTap: true }))
        )
      );
    }

    const matchedKeepers = D.KEEPERS.filter(k => matchesQuery(`keeper ${k.district} ${k.label} ${k.note || ''}`, q));
    if (matchedKeepers.length) {
      sections.push(
        el('div', { class: 'card card-flush' },
          el('div', { class: 'location-section-head' },
            el('h3', null, 'Citadel Keepers'),
            el('button', {
              type: 'button',
              class: 'btn text',
              onclick: () => selectLocation('hub:citadel')
            }, 'Citadel', icon('arrowRight', 'ic sm'))
          ),
          buildKeepersBody('all', q)
        )
      );
    }

    if (!sections.length) {
      sections.push(el('div', { class: 'empty' }, `No missions, planets, or Keepers match "${q}".`));
    }
    return sections;
  }

  /* === Here Landing (borderless heading + Story pick first spanning 2 cols) === */
  function buildHereLanding(progress) {
    const doneSet = new Set(state.missionsDone);
    const bodyDoneSet = new Set(state.bodiesDone);
    const sp = getStoryProgress(doneSet);
    const nextStory = STORY_PROGRESSION.find(item => !doneSet.has(item.id)) || null;
    const nextRouteSys = getNextRouteSystem(null, bodyDoneSet);

    const citOpen = sp.plotDoneCount < 4
      ? (progress.cutoffRemaining.before_lockdown || 0)
      : (!sp.lockdownDone ? (progress.cutoffRemaining.before_steal_normandy || 0) : 0);

    const picks = [];
    if (nextStory) {
      picks.push(
        el('button', {
          type: 'button',
          class: 'quick-pick-btn primary-pick',
          onclick: () => selectLocation(`body:${nextStory.bodyId}`)
        },
          el('span', { class: 'qp-copy' },
            el('span', { class: 'qp-title' }, `Story: ${nextStory.label}`),
            el('span', { class: 'qp-meta' }, 'Next unfinished main world')
          ),
          icon('arrowRight', 'ic sm')
        )
      );
    }

    picks.push(
      el('button', {
        type: 'button',
        class: 'quick-pick-btn',
        onclick: () => selectLocation('hub:citadel')
      },
        el('span', { class: 'qp-title' }, 'The Citadel'),
        el('span', { class: 'qp-meta' }, citOpen > 0 ? `${citOpen} open · Keepers ${progress.keepers.done}/${progress.keepers.needed}` : `Keepers ${progress.keepers.done}/${progress.keepers.needed}`)
      ),
      el('button', {
        type: 'button',
        class: 'quick-pick-btn',
        onclick: () => selectLocation('hub:normandy')
      },
        el('span', { class: 'qp-title' }, 'SSV Normandy'),
        el('span', { class: 'qp-meta' }, !doneSet.has('sq_wrex') && !doneSet.has('main_virmire') ? 'Wrex armor before Virmire' : 'Crew & squad quests')
      )
    );

    if (nextRouteSys) {
      const visBodies = nextRouteSys.bodies.filter(b => S.isBodyVisible(b, state));
      const bDone = visBodies.filter(b => bodyDoneSet.has(b.id)).length;
      picks.push(
        el('button', {
          type: 'button',
          class: 'quick-pick-btn',
          onclick: () => selectLocation(`sys:${nextRouteSys.id}`)
        },
          el('span', { class: 'qp-title' }, `${formatRoute(nextRouteSys)} ${nextRouteSys.name.replace(' System', '')}`),
          el('span', { class: 'qp-meta' }, `Next on route · ${bDone}/${visBodies.length} bodies`)
        )
      );
    }

    return [
      el('div', { class: 'landing-head' },
        el('h2', { class: 'landing-title' }, 'Where are you?'),
        el('p', { class: 'landing-sub' }, 'Pick a place to see what to do, what locks when you leave, and what\'s left on the surface.')
      ),
      el('div', { class: 'quick-picks' }, picks),
      sp.plotDoneCount === 3 ? buildFourthPlotCallout(progress, sp, doneSet).node : null
    ].filter(Boolean);
  }

  /* === Split list into open + collapsed completed items for Focus views === */
  function buildFocusMissionList(items, doneSet, acqSet, isResolvedFn, opts = {}) {
    const open = [];
    const resolved = [];
    for (const m of items) {
      if (isResolvedFn(m)) resolved.push(m);
      else open.push(m);
    }
    const out = open.map(m => buildMissionRow(m, doneSet, acqSet, opts));
    if (resolved.length) {
      const key = `done:${opts.collapseKey || 'default'}`;
      out.push(
        el('details', {
          class: 'done-collapse',
          open: openGroups.has(key),
          dataset: { groupKey: key }
        },
          el('summary', null, `Completed & picked up (${resolved.length})`),
          el('div', { class: 'done-collapse-body' },
            resolved.map(m => buildMissionRow(m, doneSet, acqSet, opts))
          )
        )
      );
    }
    return out;
  }

  /* === Focused Location View (borderless header + tonal sections) === */
  function buildLocationFocusNodes(progress) {
    const loc = state.currentLocation;
    const doneSet = new Set(state.missionsDone);
    const acqSet = new Set(state.missionsAcquired);
    const bodyDoneSet = new Set(state.bodiesDone);
    const sp = getStoryProgress(doneSet);

    const bannerMeta = {
      title: '',
      crumb: '',
      status: null,
      meta: [],
      squadTipText: null,
      wikiUrl: null
    };
    const dontMissItems = [];
    const dontMissNotes = [];
    const dontMissFooterNotes = [];
    const makoCards = [];
    const whileHereMissions = [];
    const extraSections = [];
    let leaveOpenCount = 0;
    let suppressDefaultDontMiss = false;
    let nextRouteSys = null;
    let isUncPlanet = false;

    const addLeaveBound = (m, { isPickup = false } = {}) => {
      dontMissItems.push(m);
      const resolved = isPickup ? (doneSet.has(m.id) || acqSet.has(m.id)) : doneSet.has(m.id);
      if (!resolved) leaveOpenCount += 1;
    };

    const isResolvedGeneral = m => {
      if (m.foundArea && m.foundArea !== m.area && m.trackAcquired && loc.startsWith('body:')) {
        const area = BODY_TO_MISSION_AREA[loc.slice(5)];
        if (area === m.foundArea) return doneSet.has(m.id) || acqSet.has(m.id);
      }
      return doneSet.has(m.id);
    };

    if (loc === 'hub:citadel') {
      suppressDefaultDontMiss = true;
      bannerMeta.title = 'The Citadel';
      bannerMeta.crumb = `Serpent Nebula › Widow · ${formatRoute(SYSTEM_BY_ID.get('widow'))}`;
      const kp = progress.keepers;
      const keepersRem = Math.max(0, kp.needed - kp.done);
      const inLockdown = sp.plotDoneCount === 4 && !sp.lockdownDone;

      if (inLockdown) {
        const remSteal = progress.cutoffRemaining.before_steal_normandy || 0;
        bannerMeta.status = remSteal > 0
          ? { tone: 'error', icon: 'warning', text: `${remSteal} left before stealing the Normandy` }
          : { tone: 'success', icon: 'check', text: 'Lockdown clear' };
        leaveOpenCount = remSteal;
      } else {
        const remLock = progress.cutoffRemaining.before_lockdown || 0;
        bannerMeta.status = remLock > 0
          ? { tone: 'error', icon: 'warning', text: `${remLock} lock at your 4th plot world` }
          : { tone: 'success', icon: 'check', text: 'Pre-Lockdown clear' };
        bannerMeta.meta.push({ text: `Keepers ${kp.done}/${kp.needed}`, tone: kp.quotaMet ? 'success' : null });
        leaveOpenCount = remLock;
        if (state.showSquadTips && !sp.exposeSarenDone) {
          const sarenTip = MISSION_BY_ID.get('main_expose_saren')?.squadTip;
          if (sarenTip?.squad?.length) {
            bannerMeta.squadTipText = `Bring ${sarenTip.squad.map(id => SQUAD_NAME.get(id) || id).join(' + ')} for Expose Saren`;
          }
        }
      }

      /* Borderless background nudge chips (P0-6) */
      if (state.background === 'all') {
        extraSections.push(
          el('div', { class: 'chip-row', role: 'group', 'aria-label': 'Shepard background' },
            el('span', { class: 'chip-row-label' }, 'Your background:'),
            ['colonist', 'spacer', 'earthborn'].map(bg =>
              el('button', {
                type: 'button',
                class: 'mini-chip',
                onclick: () => commit(
                  { ...state, background: bg },
                  { toast: `Filtered to ${cap(bg)} background`, undoable: true }
                )
              }, cap(bg))
            )
          )
        );
      }

      /* District filter chips */
      extraSections.push(
        el('div', { class: 'chip-row', role: 'group', 'aria-label': 'Filter Citadel by district' },
          DISTRICT_CHIPS.map(ch =>
            el('button', {
              type: 'button',
              class: 'mini-chip',
              'aria-pressed': citadelDistrict === ch.id ? 'true' : 'false',
              onclick: () => {
                citadelDistrict = ch.id;
                render({ preserveScroll: true });
              }
            }, ch.label)
          )
        )
      );

      if (sp.plotDoneCount === 3) {
        extraSections.push(buildFourthPlotCallout(progress, sp, doneSet).node);
      }

      const allCit = D.MISSIONS.filter(m =>
        S.isMissionVisible(m, state) &&
        (m.area === 'citadel' || m.foundArea === 'citadel') &&
        (citadelDistrict === 'all' || m.district === citadelDistrict)
      );

      const act1Now = allCit.filter(m => m.period === 'act1_citadel');
      const afterSpectre = allCit.filter(m => m.period === 'open_galaxy');
      const lockdownOnly = allCit.filter(m => m.period === 'lockdown');

      const citIsResolved = m => (m.foundArea === 'citadel' && m.area !== 'citadel' && m.trackAcquired)
        ? (doneSet.has(m.id) || acqSet.has(m.id))
        : doneSet.has(m.id);

      if (inLockdown) {
        const lockAllDone = lockdownOnly.every(citIsResolved);
        extraSections.push(
          el('div', { class: 'card card-flush' },
            el('div', { class: 'location-section-head' },
              el('h3', null, 'Citadel Lockdown — do before stealing the Normandy'),
              el('span', { class: `count${lockAllDone ? ' complete' : ''}` },
                `${lockdownOnly.filter(citIsResolved).length}/${lockdownOnly.length}`)
            ),
            el('div', { class: 'callout danger' },
              el('strong', null, 'Last chance on Citadel: '),
              'Finish these before talking to Anderson — you can never return to the Citadel afterward.'
            ),
            buildFocusMissionList(lockdownOnly, doneSet, acqSet, citIsResolved, {
              hideAreaBadge: true, focusCompact: true, hideMissableBadge: true, collapseKey: 'cit_lockdown'
            })
          )
        );
        const missedPre = [...act1Now, ...afterSpectre].filter(m => !citIsResolved(m));
        if (missedPre.length) {
          extraSections.push(
            el('details', {
              class: 'group-details',
              open: openGroups.has('loc:cit_missed'),
              dataset: { groupKey: 'loc:cit_missed' }
            },
              el('summary', null,
                el('span', { class: 'summary-title' }, 'Locked out after 4th plot world'),
                el('span', { class: 'count' }, `${missedPre.length}`)
              ),
              el('div', { class: 'group-body' },
                missedPre.map(m => buildMissionRow(m, doneSet, acqSet, { hideAreaBadge: true, focusCompact: true }))
              )
            )
          );
        }
      } else {
        const availableNow = sp.exposeSarenDone ? [...act1Now, ...afterSpectre] : act1Now;
        const availableOpenCount = availableNow.filter(m => !citIsResolved(m)).length;
        if (availableNow.length || citadelDistrict !== 'all') {
          extraSections.push(
            el('div', { class: 'card card-flush' },
              el('div', { class: 'location-section-head' },
                el('h3', null, citadelDistrict === 'all' ? 'Available now' : `Available · ${citadelDistrict}`),
                el('span', { class: `count${availableOpenCount === 0 ? ' complete' : ''}` },
                  availableOpenCount === 0 ? 'Clear' : `${availableOpenCount} open`)
              ),
              availableNow.length
                ? buildFocusMissionList(availableNow, doneSet, acqSet, citIsResolved, {
                  hideAreaBadge: true, focusCompact: true, hideMissableBadge: false, showDeadlineChip: true, collapseKey: `cit_now_${citadelDistrict}`
                })
                : el('p', { class: 'empty-inline muted' }, 'No missions available in this district right now.')
            )
          );
        }

        if (!sp.exposeSarenDone && afterSpectre.length) {
          const openLater = afterSpectre.filter(m => !citIsResolved(m)).length;
          extraSections.push(
            el('details', {
              class: 'group-details',
              open: openGroups.has('loc:cit_spectre'),
              dataset: { groupKey: 'loc:cit_spectre' }
            },
              el('summary', null,
                el('span', { class: 'summary-title' }, 'After becoming a Spectre'),
                el('span', { class: `count${openLater === 0 ? ' complete' : ''}` }, `${openLater} left`)
              ),
              el('div', { class: 'group-body' },
                buildFocusMissionList(afterSpectre, doneSet, acqSet, citIsResolved, {
                  hideAreaBadge: true, focusCompact: true, showDeadlineChip: true, collapseKey: `cit_spec_${citadelDistrict}`
                })
              )
            )
          );
        }

        if (lockdownOnly.length) {
          const lockOpen = lockdownOnly.filter(m => !citIsResolved(m)).length;
          extraSections.push(
            el('details', {
              class: 'group-details',
              open: openGroups.has('loc:cit_lock_later'),
              dataset: { groupKey: 'loc:cit_lock_later' }
            },
              el('summary', null,
                el('span', { class: 'summary-title' }, 'During Lockdown (later)'),
                el('span', { class: `count${lockOpen === 0 ? ' complete' : ''}` }, `${lockOpen} left`)
              ),
              el('div', { class: 'group-body' },
                buildFocusMissionList(lockdownOnly, doneSet, acqSet, citIsResolved, {
                  hideAreaBadge: true, focusCompact: true, hideMissableBadge: true, collapseKey: `cit_ll_${citadelDistrict}`
                })
              )
            )
          );
        }
      }

      /* Keepers card with flush expander */
      const distKeepers = citadelDistrict === 'all' ? D.KEEPERS : D.KEEPERS.filter(k => k.district === citadelDistrict);
      if (distKeepers.length > 0) {
        const kDoneSet = new Set(state.keepersDone);
        const distDone = distKeepers.filter(k => kDoneSet.has(k.id)).length;
        extraSections.push(
          el('div', { class: 'card' },
            el('div', { class: 'card-head' },
              el('div', { class: 'card-title' }, citadelDistrict === 'all' ? 'Scan the Keepers' : `Keepers · ${citadelDistrict}`),
              el('span', { class: `count${kp.quotaMet ? ' complete' : ''}` },
                citadelDistrict === 'all' ? (kp.quotaMet ? 'Quota met' : `${kp.done}/${kp.needed}`) : `${distDone}/${distKeepers.length}`)
            ),
            el('div', { class: 'progress-row' },
              el('div', { class: 'progress-meta' },
                el('span', { class: 'muted' }, keepersRem > 0 ? `${keepersRem} more needed · ${state.edition === 'legendary' ? 'LE1 needs 20/21' : "ME1 '07 needs 21/21"}` : 'Quota met'),
                el('span', null,
                  el('strong', null, `${kp.done} / ${kp.needed}`),
                  el('span', { class: 'small muted' }, ` of ${kp.total}`)
                )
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
              open: citadelDistrict !== 'all' || openGroups.has('loc:keepers'),
              dataset: { groupKey: 'loc:keepers' }
            },
              el('summary', null, el('span', { class: 'summary-title' }, citadelDistrict === 'all' ? 'Show all 21 locations' : `Show ${distKeepers.length} Keepers in ${citadelDistrict}`)),
              el('div', { class: 'group-body' }, buildKeepersBody(citadelDistrict))
            )
          )
        );
      }
    } else if (loc === 'hub:normandy') {
      bannerMeta.title = 'SSV Normandy / Squad';
      bannerMeta.crumb = 'Mobile hub · Check crew after each plot world';

      const normandyMissions = D.MISSIONS.filter(m => S.isMissionVisible(m, state) && m.area === 'normandy');
      const wrexPending = !doneSet.has('sq_wrex') && !doneSet.has('main_virmire');
      const normDone = normandyMissions.filter(m => doneSet.has(m.id)).length;

      if (wrexPending) {
        leaveOpenCount += 1;
        bannerMeta.status = { tone: 'error', icon: 'warning', text: 'Wrex armor before Virmire' };
        bannerMeta.meta.push(`${normDone}/${normandyMissions.length} squad missions`);
        dontMissNotes.push(el('div', { class: 'callout' },
          el('strong', null, 'Wrex before Virmire: '),
          'Finish Wrex: Family Armor before Virmire to bypass the 8 Charm/Intimidate check.'
        ));
      } else if (normDone === normandyMissions.length) {
        bannerMeta.status = { tone: 'success', icon: 'check', text: 'Squad missions clear' };
      } else {
        bannerMeta.meta.push(`${normDone}/${normandyMissions.length} squad missions`);
      }

      if (sp.plotDoneCount === 3) {
        const fc = buildFourthPlotCallout(progress, sp, doneSet);
        dontMissNotes.push(fc.node);
        leaveOpenCount += fc.openCount;
      } else if (sp.plotDoneCount === 4 && sp.lockdownDone && !sp.ilosDone) {
        const remIlos = progress.cutoffRemaining.before_ilos || 0;
        if (remIlos > 0) {
          dontMissNotes.push(el('div', { class: 'callout danger' },
            el('strong', null, 'Before launching for Ilos: '),
            `${remIlos} UNC / Galaxy assignment(s) still open. You can still free-roam after Lockdown until you set course for Ilos.`
          ));
          leaveOpenCount += remIlos;
        }
      }

      for (const m of normandyMissions) whileHereMissions.push(m);
      extraSections.push(
        el('div', { class: 'card' },
          el('div', { class: 'card-title' }, 'Crew check-ins'),
          el('p', { class: 'small muted' }, 'Talk to Ashley, Kaidan, Garrus, Wrex, Tali, and Liara after every major story world (Therum, Feros, Noveria, Virmire) to unlock dialogue and squad assignments.')
        )
      );
    } else if (loc.startsWith('body:')) {
      const info = BODY_INFO_BY_ID.get(loc.slice(5));
      if (!info) {
        selectLocation('');
        return [];
      }
      const { body, sys } = info;
      const hubArea = BODY_TO_MISSION_AREA[body.id] || null;
      const isOneWay = Boolean(hubArea && ONE_WAY_HUBS.has(hubArea));
      isUncPlanet = !hubArea && body.bodyType === 'land';
      nextRouteSys = getNextRouteSystem(sys.id, bodyDoneSet);

      bannerMeta.title = body.name;
      bannerMeta.crumb = `${sys.cluster} › ${sys.name} · ${formatRoute(sys)}`;
      bannerMeta.wikiUrl = body.wikiUrl || null;

      /* Inline squad tip without colon */
      if (state.showSquadTips) {
        const tipMissionId = hubArea ? HUB_MAIN_MISSION_ID[hubArea] : body.assignmentId;
        const tipMission = tipMissionId ? MISSION_BY_ID.get(tipMissionId) : null;
        if (tipMission?.squadTip?.squad?.length) {
          bannerMeta.squadTipText = `Bring ${tipMission.squadTip.squad.map(id => SQUAD_NAME.get(id) || id).join(' + ')}`;
        }
      }

      if (hubArea) {
        for (const m of D.MISSIONS) {
          if (!S.isMissionVisible(m, state)) continue;
          const isOneWayPickup = m.foundArea === hubArea && m.trackAcquired && m.area !== hubArea;
          if (isOneWay && ((m.area === hubArea && m.missable) || isOneWayPickup)) {
            addLeaveBound(m, { isPickup: isOneWayPickup });
          } else if (m.area === hubArea || m.foundArea === hubArea) {
            whileHereMissions.push(m);
          }
        }

        if (sp.plotDoneCount === 3 && sp.remainingPlotArea === hubArea) {
          const fc = buildFourthPlotCallout(progress, sp, doneSet);
          dontMissNotes.push(fc.node);
          leaveOpenCount += fc.openCount;
        }
        if (hubArea === 'feros') {
          dontMissFooterNotes.push(el('div', { class: 'callout' },
            el('strong', null, 'Feros tip: '),
            'Finish Zhu\'s Hope quests & grab Anti-Thorian gas grenades before the Thorian (12 Charm / 10 Intimidate for Jeong).'
          ));
        } else if (hubArea === 'noveria') {
          dontMissFooterNotes.push(el('div', { class: 'callout' },
            el('strong', null, 'Noveria tip: '),
            'Finish Smuggling, Espionage, Lorik Qui\'in & hack the mezzanine terminal before departing Port Hanshan for Peak 15.'
          ));
        } else if (hubArea === 'ilos') {
          const remIlos = progress.cutoffRemaining.before_ilos || 0;
          if (remIlos > 0) {
            dontMissNotes.push(el('div', { class: 'callout danger' },
              el('strong', null, 'Galaxy point of no return: '),
              `${remIlos} UNC / Galaxy assignment(s) still open before launching to Ilos.`
            ));
            leaveOpenCount += remIlos;
          }
        }
      } else {
        if (body.assignmentId && MISSION_BY_ID.has(body.assignmentId)) {
          const m = MISSION_BY_ID.get(body.assignmentId);
          if (S.isMissionVisible(m, state)) {
            whileHereMissions.push(m);
          }
        }
        if (body.id === 'hercules_eletania') {
          dontMissFooterNotes.push(el('div', { class: 'callout' },
            el('strong', null, 'One-visit special: '),
            'Bring the Consort\'s Trinket (Citadel: Asari Consort + Xeltan\'s Complaint) for the Prothean Sphere vision.'
          ));
        } else if (body.id === 'grissom_solcrum') {
          dontMissFooterNotes.push(el('div', { class: 'callout' },
            el('strong', null, 'Decryption required: '),
            'Hack the Geth data terminal inside Solcrum for Tali\'s Pilgrimage.'
          ));
        } else if (body.id === 'acheron_altahe') {
          dontMissFooterNotes.push(el('div', { class: 'callout' },
            el('strong', null, 'Terminal pickup: '),
            'Read the computer inside Listening Post Theta to unlock UNC: Depot Sigma-23.'
          ));
        }
      }

      /* Surface Mako card or simple completion checkbox */
      const mako = buildMakoChecklist(body, progress, { card: true, showHeader: true });
      if (mako) {
        makoCards.push(mako);
      } else if (body.bodyType === 'land' || body.bodyType === 'survey' || body.bodyType === 'ship' || body.bodyType === 'station') {
        const isDone = bodyDoneSet.has(body.id);
        const cbId = `loc-body-cb-${body.id}`;
        makoCards.push(
          el('div', { class: 'card' },
            el('label', { class: 'row-check-label', for: cbId },
              el('input', {
                id: cbId,
                type: 'checkbox',
                checked: isDone,
                onchange: e => commit(S.setBodyDone(state, body.id, e.target.checked, D))
              }),
              el('span', { class: 'item-content' },
                el('span', { class: 'item-title' }, `Mark ${body.name} ${body.bodyType === 'survey' ? 'surveyed' : 'completed'}`),
                body.notes ? el('span', { class: 'li-support' }, body.notes) : null
              )
            )
          )
        );
      }

      /* Single status line (Q2) + quiet dot-separated meta line */
      const bp = progress.bodyItemProgress[body.id] || null;
      const siblings = sys.bodies.filter(sb => sb.id !== body.id && S.isBodyVisible(sb, state));
      const sibDone = siblings.filter(sb => bodyDoneSet.has(sb.id)).length;
      const surfaceAllDone = bp ? bp.done >= bp.total : (body.bodyType === 'mission' || bodyDoneSet.has(body.id));

      if (isUncPlanet) {
        bannerMeta.status = (bp && surfaceAllDone)
          ? { tone: 'success', icon: 'check', text: 'Planet 100% · nothing locks here' }
          : { tone: 'neutral', icon: 'lockOpen', text: 'Nothing locks when you leave · revisit before Ilos' };
      } else if (leaveOpenCount > 0) {
        bannerMeta.status = {
          tone: 'error',
          icon: 'warning',
          text: leaveOpenCount === 1 ? '1 thing locks when you leave' : `${leaveOpenCount} things lock when you leave`
        };
      } else if (bp && surfaceAllDone && leaveOpenCount === 0) {
        bannerMeta.status = { tone: 'success', icon: 'check', text: 'Planet 100% complete' };
      } else if (isOneWay) {
        bannerMeta.status = { tone: 'success', icon: 'check', text: 'Clear to leave — nothing missable left' };
      }

      if (bp && !(surfaceAllDone && leaveOpenCount === 0)) {
        bannerMeta.meta.push({ text: `Surface ${bp.done}/${bp.total}`, tone: surfaceAllDone ? 'success' : null });
      }
      if (siblings.length) {
        bannerMeta.meta.push({ text: `Orbit ${sibDone}/${siblings.length}`, tone: sibDone === siblings.length ? 'success' : null });
      }
      if (body.bearing) bannerMeta.meta.push(body.bearing);
      if (body.hazard) bannerMeta.meta.push({ text: body.hazard, tone: 'tertiary' });

      if (siblings.length) {
        extraSections.push(
          el('div', { class: 'card card-flush' },
            el('div', { class: 'location-section-head' },
              el('h3', null, `Also in ${sys.name}`),
              el('span', { class: `count${sibDone === siblings.length ? ' complete' : ''}` }, `${sibDone}/${siblings.length}`)
            ),
            siblings.map(sb => buildBodyRow(sb, sys, bodyDoneSet, progress, false, { focusOnTap: true }))
          )
        );
      }
    } else if (loc.startsWith('sys:')) {
      suppressDefaultDontMiss = true;
      const sys = SYSTEM_BY_ID.get(loc.slice(4));
      if (!sys) {
        selectLocation('');
        return [];
      }
      nextRouteSys = getNextRouteSystem(sys.id, bodyDoneSet);
      bannerMeta.title = sys.name;
      bannerMeta.crumb = `${sys.cluster} · Route ${formatRoute(sys)}`;

      const visibleBodies = sys.bodies.filter(b => S.isBodyVisible(b, state));
      const sysBodiesDone = visibleBodies.filter(b => bodyDoneSet.has(b.id)).length;
      bannerMeta.meta.push({ text: `${sysBodiesDone}/${visibleBodies.length} bodies`, tone: sysBodiesDone === visibleBodies.length ? 'success' : null });

      const sysMissionSeen = new Set();
      for (const m of D.MISSIONS) {
        if (!S.isMissionVisible(m, state)) continue;
        if (m.systemId === sys.id && !sysMissionSeen.has(m.id)) {
          sysMissionSeen.add(m.id);
          whileHereMissions.push(m);
        }
      }
      for (const b of visibleBodies) {
        if (b.assignmentId && MISSION_BY_ID.has(b.assignmentId) && !sysMissionSeen.has(b.assignmentId)) {
          const m = MISSION_BY_ID.get(b.assignmentId);
          if (S.isMissionVisible(m, state)) {
            sysMissionSeen.add(m.id);
            whileHereMissions.push(m);
          }
        }
      }

      if (sys.id === 'widow') {
        extraSections.push(
          el('button', {
            type: 'button',
            class: 'btn primary full',
            onclick: () => selectLocation('hub:citadel')
          }, 'Open full Citadel checklist', icon('arrowRight', 'ic sm'))
        );
      }

      extraSections.push(
        el('div', { class: 'card card-flush' },
          el('div', { class: 'location-section-head' },
            el('h3', null, `Bodies in ${sys.name}`),
            el('span', { class: `count${sysBodiesDone === visibleBodies.length ? ' complete' : ''}` }, `${sysBodiesDone}/${visibleBodies.length}`)
          ),
          visibleBodies.map(b => buildBodyRow(b, sys, bodyDoneSet, progress, false, { focusOnTap: b.bodyType === 'land' || b.bodyType === 'mission' }))
        )
      );
    }

    const header = el('header', { class: 'loc-header' },
      el('div', { class: 'loc-crumb' }, bannerMeta.crumb),
      el('div', { class: 'loc-title-row' },
        el('h2', { class: 'loc-title' }, bannerMeta.title),
        bannerMeta.wikiUrl
          ? el('a', {
            class: 'icon-button',
            href: bannerMeta.wikiUrl,
            target: '_blank',
            rel: 'noopener noreferrer',
            'aria-label': `Open ${bannerMeta.title} on the Mass Effect Wiki`
          }, icon('openNew'))
          : null
      ),
      bannerMeta.status
        ? el('p', { class: `loc-status tone-${bannerMeta.status.tone}` },
          icon(bannerMeta.status.icon, 'ic sm'),
          bannerMeta.status.text
        )
        : null,
      metaLine(bannerMeta.meta, 'loc-meta'),
      bannerMeta.squadTipText
        ? el('p', { class: 'loc-squad' }, icon('squad', 'ic sm'), bannerMeta.squadTipText)
        : null
    );

    const nodes = [header];

    if (isUncPlanet) {
      nodes.push(...makoCards);
      if (dontMissFooterNotes.length) nodes.push(...dontMissFooterNotes);
    } else {
      if (!suppressDefaultDontMiss && (dontMissItems.length || dontMissNotes.length || dontMissFooterNotes.length)) {
        const dmCard = el('div', { class: 'card card-flush' },
          el('div', { class: 'location-section-head' },
            el('h3', null, "Don't miss before leaving"),
            el('span', { class: `count${leaveOpenCount === 0 ? ' complete' : ' alert'}` }, leaveOpenCount === 0 ? 'Clear' : `${leaveOpenCount} open`)
          ),
          ...dontMissNotes,
          dontMissItems.length
            ? buildFocusMissionList(dontMissItems, doneSet, acqSet, m => {
              if (loc.startsWith('body:')) {
                const area = BODY_TO_MISSION_AREA[loc.slice(5)];
                if (m.foundArea === area && m.trackAcquired && m.area !== area) {
                  return doneSet.has(m.id) || acqSet.has(m.id);
                }
              }
              return doneSet.has(m.id);
            }, {
              hideAreaBadge: true,
              focusCompact: true,
              hideMissableBadge: true,
              collapseKey: `dm_${loc}`
            })
            : null,
          ...dontMissFooterNotes
        );
        nodes.push(dmCard);
      }
      nodes.push(...makoCards);
    }

    if (whileHereMissions.length) {
      const doneInWhile = whileHereMissions.filter(isResolvedGeneral).length;
      nodes.push(
        el('div', { class: 'card card-flush' },
          el('div', { class: 'location-section-head' },
            el('h3', null, isUncPlanet ? 'Mission here' : "While you're here"),
            el('span', { class: `count${doneInWhile === whileHereMissions.length ? ' complete' : ''}` }, `${doneInWhile}/${whileHereMissions.length}`)
          ),
          buildFocusMissionList(whileHereMissions, doneSet, acqSet, isResolvedGeneral, {
            hideAreaBadge: true,
            focusCompact: true,
            showDeadlineChip: true,
            collapseKey: `wh_${loc}`
          })
        )
      );
    }

    nodes.push(...extraSections);

    if (nextRouteSys) {
      nodes.push(
        el('button', {
          type: 'button',
          class: 'btn secondary full next-route-btn',
          onclick: () => selectLocation(`sys:${nextRouteSys.id}`)
        }, `Next on route: ${formatRoute(nextRouteSys)} ${nextRouteSys.name}`, icon('arrowRight', 'ic sm'))
      );
    }

    return nodes.filter(Boolean);
  }

  function renderHereContentOnly(progress) {
    const bodyHost = document.getElementById('here-content');
    if (!bodyHost) {
      render({ preserveScroll: true });
      return;
    }
    const q = hereSearch.trim();
    const nodes = q
      ? buildHereSearchResults(q, progress)
      : state.currentLocation
        ? buildLocationFocusNodes(progress)
        : buildHereLanding(progress);
    bodyHost.replaceChildren(...nodes);
  }

  function renderHere(progress) {
    const q = hereSearch.trim();
    const stickyBar = buildLocationSticky();
    const recentRow = !q ? buildRecentChips() : null;
    const contentNodes = q
      ? buildHereSearchResults(q, progress)
      : state.currentLocation
        ? buildLocationFocusNodes(progress)
        : buildHereLanding(progress);

    const contentHost = el('div', { class: 'here-content', id: 'here-content' }, contentNodes);
    mainEl.replaceChildren(...[stickyBar, recentRow, contentHost].filter(Boolean));
  }

  /* === Render Missions Tab (always full browse + search) === */
  function missionMatches(m, doneSet, acqSet, q) {
    if (!S.isMissionVisible(m, state)) return false;
    if (missionHideDone && doneSet.has(m.id)) return false;
    if (missionOnlyMissable && !m.missable) return false;
    if (missionOnlyActive && !(acqSet.has(m.id) && !doneSet.has(m.id))) return false;
    if (state.showSquadTips && missionOnlySquad && !m.squadTip) return false;
    if (q) {
      const hay = [
        m.title,
        m.altTitle || '',
        m.found || '',
        m.takesPlace || '',
        m.notes || '',
        m.persuade || '',
        m.district || '',
        (m.skills || []).join(' '),
        state.showSquadTips && m.squadTip ? m.squadTip.note + ' ' + m.squadTip.squad.join(' ') : '',
        AREA_LABEL.get(m.area) || '',
        CUTOFF_LABEL.get(m.cutoff) || ''
      ].join(' ');
      if (!matchesQuery(hay, q)) return false;
    }
    return true;
  }

  function buildMissionRow(m, doneSet, acqSet, {
    hideAreaBadge = false,
    focusCompact = false,
    hideMissableBadge = false,
    showDeadlineChip = false
  } = {}) {
    const isDone = doneSet.has(m.id);
    const isAcq = acqSet.has(m.id);
    const cbId = `m-cb-${activeTab}-${state.currentLocation ? 'loc' : 'all'}-${m.id}`;
    const detailKey = `md:${m.id}`;

    const activeHubArea = state.currentLocation.startsWith('hub:')
      ? state.currentLocation.slice(4)
      : state.currentLocation.startsWith('body:')
        ? (BODY_TO_MISSION_AREA[state.currentLocation.slice(5)] || null)
        : null;
    const pickupHere = m.foundArea && m.foundArea !== m.area && activeHubArea === m.foundArea;

    const segs = [];
    if (pickupHere) segs.push({ text: 'Pick up here', tone: 'primary' });
    if (m.kind === 'main') segs.push({ text: 'Main', tone: 'primary' });
    else if (m.kind === 'dlc') segs.push({ text: m.edition === 'original' ? 'DLC · Original' : 'DLC', tone: 'primary' });
    if (m.exclusiveLabel) segs.push(m.exclusiveLabel);
    if (!hideAreaBadge && missionGroupBy !== 'area') segs.push(AREA_LABEL.get(m.area) || m.area);
    if (m.background) segs.push(cap(m.background));
    if (m.persuade) segs.push({ text: m.persuade, tone: 'tertiary' });
    for (const sk of m.skills || []) segs.push(sk);
    if (state.showSquadTips && m.squadTip && m.squadTip.squad.length && !focusCompact) {
      const names = m.squadTip.squad.map(id => SQUAD_NAME.get(id) || id).join(', ');
      segs.push({ text: `Squad: ${names}`, tone: 'tertiary' });
    }

    const inds = [];
    if (!isDone) {
      if (showDeadlineChip && m.cutoff && m.cutoff !== 'main_story' && SHORT_CUTOFF_LABEL[m.cutoff]) {
        inds.push({ tone: 'warn', icon: 'clock', text: SHORT_CUTOFF_LABEL[m.cutoff] });
      } else if (m.missable && !hideMissableBadge) {
        inds.push({ tone: 'error', text: 'Missable' });
      }
      if (m.softDeadline) {
        inds.push({ tone: 'warn', icon: 'clock', text: m.softDeadline.split(' (')[0] });
      }
    }

    const detailBody = [];
    if (m.available) detailBody.push(el('div', { class: 'detail-line' }, el('strong', null, 'Available: '), m.available));
    if (m.found) detailBody.push(el('div', { class: 'detail-line' }, el('strong', null, 'Found: '), m.found));
    if (m.takesPlace) detailBody.push(el('div', { class: 'detail-line' }, el('strong', null, 'Location: '), m.takesPlace));
    if (missionGroupBy !== 'cutoff' && m.cutoff && m.cutoff !== 'main_story') {
      detailBody.push(el('div', { class: 'detail-line' }, el('strong', null, 'Deadline: '), CUTOFF_LABEL.get(m.cutoff) || m.cutoff));
    }
    if (m.softDeadline) {
      detailBody.push(el('div', { class: 'detail-line' }, el('strong', null, 'Recommended: '), m.softDeadline));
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
    const target = getTargetForMission(m);
    if (target && target.key !== state.currentLocation) {
      detailBody.push(
        el('button', {
          type: 'button',
          class: 'btn text inline-link-btn',
          onclick: () => jumpToMissionTarget(m)
        }, target.label, icon('arrowRight', 'ic sm'))
      );
    }

    const subtitleText = focusCompact ? (m.found || m.altTitle || null) : (m.altTitle || null);

    return el('div', { class: `item-row${isDone ? ' done' : ''}` },
      el('div', { class: 'item-main' },
        el('label', { class: 'row-check-label', for: cbId },
          el('input', {
            id: cbId,
            type: 'checkbox',
            checked: isDone,
            'aria-label': `Mark ${m.title} done`,
            onchange: e => commit(S.setMissionDone(state, m.id, e.target.checked))
          }),
          el('span', { class: 'item-content' },
            el('span', { class: 'item-title' }, m.title),
            subtitleText ? el('span', { class: 'li-support' }, subtitleText) : null,
            metaLine(segs, 'li-meta', inds.slice(0, 2).map(indicatorChip))
          )
        ),
        m.trackAcquired && !isDone
          ? el('button', {
            type: 'button',
            class: 'acq-btn',
            'aria-pressed': isAcq ? 'true' : 'false',
            'aria-label': `Mark ${m.title} picked up`,
            onclick: () => commit(S.setMissionAcquired(state, m.id, !isAcq))
          }, isAcq ? [icon('check', 'ic xs'), 'Picked up'] : 'Picked up?')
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
    const doneSet = new Set(state.missionsDone);
    const sp = getStoryProgress(doneSet);
    if (periodId === 'virmire') {
      return buildFourthPlotCallout(progress, sp, doneSet).node;
    }
    if (periodId === 'lockdown') {
      const rem = progress.cutoffRemaining.before_steal_normandy || 0;
      return rem > 0
        ? el('div', { class: 'callout danger' }, el('strong', null, 'Last chance on Citadel: '), `${rem} Lockdown-only assignment(s) left before talking to Captain Anderson to steal the Normandy.`)
        : null;
    }
    if (periodId === 'endgame') {
      const remIlos = progress.cutoffRemaining.before_ilos || 0;
      if (remIlos > 0) {
        return el('div', { class: 'callout danger' },
          el('strong', null, 'Point of no return: '),
          `${remIlos} UNC / Galaxy assignment(s) still open before traveling through the Mu Relay to Ilos.`
        );
      }
      return null;
    }
    return null;
  }

  function renderMissions(progress) {
    const doneSet = new Set(state.missionsDone);
    const acqSet = new Set(state.missionsAcquired);
    const q = missionSearch.trim();

    const clearBtn = el('button', {
      type: 'button',
      class: 'icon-button',
      hidden: !missionSearch,
      'aria-label': 'Clear search',
      onclick: () => {
        missionSearch = '';
        const inp = document.getElementById('mission-search');
        if (inp) {
          inp.value = '';
          inp.focus();
        }
        clearBtn.hidden = true;
        renderMissionsListOnly(S.computeProgress(state, D));
      }
    }, icon('close'));

    const controls = el('div', { class: 'controls' },
      el('search', null,
        el('div', { class: 'search-bar' },
          icon('search'),
          el('input', {
            type: 'search',
            class: 'search-input',
            id: 'mission-search',
            value: missionSearch,
            placeholder: state.showSquadTips ? 'Search missions, NPCs, Keepers, squad' : 'Search missions, NPCs, Keepers',
            'aria-label': 'Search missions',
            oninput: e => {
              missionSearch = e.target.value;
              clearBtn.hidden = !missionSearch;
              renderMissionsListOnly(S.computeProgress(state, D));
            }
          }),
          clearBtn
        )
      ),
      el('div', { class: 'segmented', role: 'group', 'aria-label': 'Group missions by' },
        ['period', 'area', 'cutoff'].map(mode => {
          const labels = { period: 'Period', area: 'Area', cutoff: 'Cutoff' };
          return el('button', {
            type: 'button',
            'aria-pressed': missionGroupBy === mode ? 'true' : 'false',
            onclick: () => {
              missionGroupBy = mode;
              saveUiPrefs();
              render({ preserveScroll: false });
            }
          }, labels[mode]);
        })
      ),
      el('div', { class: 'filter-bar' },
        el('div', { class: 'chip-row', role: 'group', 'aria-label': 'Filters' },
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
            'aria-pressed': missionOnlyActive ? 'true' : 'false',
            onclick: () => {
              missionOnlyActive = !missionOnlyActive;
              render({ preserveScroll: true });
            }
          }, 'Active'),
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
            }, 'Squad tips')
            : null
        ),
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

    mainEl.replaceChildren(controls, listHost);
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

      const filtered = visibleAllInGroup.filter(m => missionMatches(m, doneSet, acqSet, q));
      if (!filtered.length) continue;
      anyRendered = true;

      const counts = S.countMissions(visibleAllInGroup, doneSet);
      const grpDone = counts.done;
      const grpTotal = counts.total;
      const groupKey = `m:${missionGroupBy}:${grp.id}`;
      const isOpen = Boolean(q) || missionOnlyActive || openGroups.has(groupKey);

      const bodyChildren = [];
      if (missionGroupBy === 'period') {
        const callout = buildPeriodCallout(grp.id, progress);
        if (callout) bodyChildren.push(callout);
      } else if (missionGroupBy === 'cutoff' && (grp.id === 'before_lockdown' || grp.id === 'before_steal_normandy')) {
        const rem = grpTotal - grpDone;
        if (rem > 0) {
          bodyChildren.push(
            el('div', { class: 'callout danger' },
              el('strong', null, `${rem} remaining`),
              ` — complete ${grp.label.toLowerCase()}.`
            )
          );
        }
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
            el('span', { class: `count${grpDone === grpTotal ? ' complete' : ''}` }, `${grpDone}/${grpTotal}`)
          ),
          el('div', { class: 'group-body' }, bodyChildren)
        )
      );
    }

    if (q) {
      const matchedKeepers = D.KEEPERS.filter(k => matchesQuery(`keeper ${k.district} ${k.label} ${k.note || ''}`, q));
      if (matchedKeepers.length) {
        anyRendered = true;
        frag.append(
          el('details', {
            class: 'group-details',
            open: true,
            dataset: { groupKey: 'm:search:keepers' }
          },
            el('summary', null,
              el('span', { class: 'summary-title' }, 'Citadel Keepers matching search'),
              el('span', { class: 'count' }, `${matchedKeepers.length}`)
            ),
            el('div', { class: 'group-body' }, buildKeepersBody('all', q))
          )
        );
      }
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

  /* === Render Galaxy Tab (always full browse + search) === */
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
    const cbId = `b-cb-${activeTab}-${state.currentLocation ? 'loc' : 'all'}-${b.id}`;
    const detailKey = `bd:${b.id}`;

    const typeLabel = { mission: 'Story world', land: 'Mako', survey: 'Survey', ship: 'Board ship', station: 'Station' };
    const yieldSegs = bp ? [] : Object.entries(b.yields || {}).map(([k, count]) => `${COLLECTION_LABEL.get(k) || k}${count > 1 ? ` ×${count}` : ''}`);
    const segs = [
      b.assignmentLabel ? { text: b.assignmentLabel, tone: 'primary' } : null,
      typeLabel[b.bodyType] || b.bodyType,
      b.bearing || null,
      b.hazard ? { text: b.hazard, tone: 'tertiary' } : null,
      ...yieldSegs
    ];

    const extra = [];
    if (bp) {
      const makoInline = buildMakoChecklist(b, progress, { card: false, showHeader: true, showNote: false });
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
        el('a', { class: 'wiki-link', href: b.wikiUrl, target: '_blank', rel: 'noopener noreferrer' },
          'Mass Effect Wiki',
          icon('openNew', 'ic xs')
        )
      );
    }
    if (focusOnTap || (b.bodyType === 'land' && state.currentLocation !== `body:${b.id}`)) {
      extra.push(
        el('button', {
          type: 'button',
          class: 'btn text inline-link-btn',
          onclick: () => {
            activeTab = 'here';
            selectLocation(`body:${b.id}`);
          }
        }, `Focus ${b.name}`, icon('arrowRight', 'ic sm'))
      );
    }

    const summaryLabel = bp ? 'Surface items' : 'Notes & link';

    return el('div', { class: `item-row${isDone ? ' done' : ''}` },
      el('div', { class: 'item-main' },
        el('label', { class: 'row-check-label', for: cbId },
          el('input', {
            id: cbId,
            type: 'checkbox',
            checked: isDone,
            indeterminate: isPartial,
            'aria-label': `Mark ${b.name} surveyed or completed`,
            onchange: e => commit(S.setBodyDone(state, b.id, e.target.checked, D))
          }),
          el('span', { class: 'item-content' },
            el('span', { class: 'item-title-row' },
              el('span', { class: 'item-title' }, b.name),
              bp ? el('span', { class: `count${bp.done >= bp.total ? ' complete' : ''}` }, `${bp.done}/${bp.total}`) : null
            ),
            showSystemName ? el('span', { class: 'li-support' }, `${sys.name} · ${formatRoute(sys)}`) : null,
            metaLine(segs)
          )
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
    const doneSet = new Set(state.bodiesDone);
    const q = galaxySearch.trim();

    const clearBtn = el('button', {
      type: 'button',
      class: 'icon-button',
      hidden: !galaxySearch,
      'aria-label': 'Clear search',
      onclick: () => {
        galaxySearch = '';
        const inp = document.getElementById('galaxy-search');
        if (inp) {
          inp.value = '';
          inp.focus();
        }
        clearBtn.hidden = true;
        renderGalaxyListOnly(S.computeProgress(state, D));
      }
    }, icon('close'));

    const controls = el('div', { class: 'controls' },
      el('search', null,
        el('div', { class: 'search-bar' },
          icon('search'),
          el('input', {
            type: 'search',
            class: 'search-input',
            id: 'galaxy-search',
            value: galaxySearch,
            placeholder: 'Search planets, clusters, minerals',
            'aria-label': 'Search galaxy',
            oninput: e => {
              galaxySearch = e.target.value;
              clearBtn.hidden = !galaxySearch;
              renderGalaxyListOnly(S.computeProgress(state, D));
            }
          }),
          clearBtn
        )
      ),
      el('div', { class: 'segmented', role: 'group', 'aria-label': 'Group galaxy by' },
        ['route', 'cluster', 'unlock'].map(mode => {
          const labels = { route: 'Route', cluster: 'Cluster', unlock: 'Unlock' };
          return el('button', {
            type: 'button',
            'aria-pressed': galaxyGroupBy === mode ? 'true' : 'false',
            onclick: () => {
              galaxyGroupBy = mode;
              saveUiPrefs();
              render({ preserveScroll: false });
            }
          }, labels[mode]);
        })
      ),
      el('div', { class: 'filter-bar' },
        el('div', { class: 'chip-row', role: 'group', 'aria-label': 'Filters' },
          el('button', {
            type: 'button',
            class: 'pill-btn',
            'aria-pressed': galaxyHideDone ? 'true' : 'false',
            onclick: () => {
              galaxyHideDone = !galaxyHideDone;
              render({ preserveScroll: true });
            }
          }, 'Hide done')
        ),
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

    mainEl.replaceChildren(controls, listHost);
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
              el('span', { class: `count${grpDone === grpTotal ? ' complete' : ''}` }, `${grpDone}/${grpTotal}`)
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
              el('span', { class: `count${grpDone === allBodies.length ? ' complete' : ''}` }, `${grpDone}/${allBodies.length}`)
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
              el('span', { class: `count${grpDone === allBodies.length ? ' complete' : ''}` }, `${grpDone}/${allBodies.length}`)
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

  /* === Render Collect Tab (yield-scoped sync, route sort, flush expanders) === */
  function renderCollect(progress) {
    const kp = progress.keepers;

    const filterBar = el('div', { class: 'filter-bar' },
      el('div', { class: 'chip-row', role: 'group', 'aria-label': 'Filters' },
        el('button', {
          type: 'button',
          class: 'pill-btn',
          'aria-pressed': collectRemainingOnly ? 'true' : 'false',
          onclick: () => {
            collectRemainingOnly = !collectRemainingOnly;
            saveUiPrefs();
            render({ preserveScroll: true });
          }
        }, 'Remaining only')
      ),
      el('span', { class: 'small muted' }, 'Sorted by route')
    );

    const keeperCard = el('div', { class: 'card' },
      el('div', { class: 'card-head' },
        el('div', { class: 'card-title' }, 'Citadel: Scan the Keepers'),
        kp.quotaMet ? el('span', { class: 'count complete' }, 'Quota met') : null
      ),
      el('div', { class: 'progress-row' },
        el('div', { class: 'progress-meta' },
          el('span', { class: 'muted' }, state.edition === 'legendary' ? 'LE1 target: 20 of 21' : 'Original 2007 target: all 21'),
          el('span', null,
            el('strong', null, `${kp.done} / ${kp.needed}`),
            el('span', { class: 'small muted' }, ` of ${kp.total}`)
          )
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
        el('summary', null,
          el('span', { class: 'summary-title' }, 'Keeper locations by district'),
          el('span', { class: `count${kp.quotaMet ? ' complete' : ''}` }, `${kp.done}/${kp.total}`)
        ),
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
            el('span', null,
              el('strong', null, `${c.found} / ${c.needed}`),
              el('span', { class: 'small muted' }, ` of ${c.total}`)
            )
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
        const sortedLocs = [...c.locations]
          .sort((a, b) => firstRouteNumberFromOrder(a.routeOrder) - firstRouteNumberFromOrder(b.routeOrder))
          .filter(loc => !collectRemainingOnly || !loc.done);

        const rows = sortedLocs.length
          ? sortedLocs.map(loc => {
            const cbId = `cl-${c.id}-${loc.bodyId}`;
            const isPartial = loc.foundCount > 0 && loc.foundCount < loc.count;
            const countSuffix = loc.count > 1
              ? (isPartial ? ` (${loc.foundCount}/${loc.count})` : ` (×${loc.count})`)
              : '';
            const routeArr = loc.routeOrder && loc.routeOrder[state.edition];
            const routePrefix = Array.isArray(routeArr) && routeArr.length ? `#${routeArr[0]} · ` : '';
            return el('div', { class: `item-row${loc.done ? ' done' : ''}` },
              el('div', { class: 'item-main' },
                el('label', { class: 'row-check-label', for: cbId },
                  el('input', {
                    id: cbId,
                    type: 'checkbox',
                    checked: loc.done,
                    indeterminate: isPartial,
                    'aria-label': `Mark ${c.shortLabel} on ${loc.bodyName} collected`,
                    onchange: e => commit(S.setBodyYieldDone(state, loc.bodyId, c.id, e.target.checked, D))
                  }),
                  el('span', { class: 'item-content' },
                    el('span', { class: 'item-title' }, `${loc.bodyName}${countSuffix}`),
                    el('span', { class: 'li-support' }, `${routePrefix}${loc.cluster} › ${loc.systemName}${loc.bearing ? ` · ${loc.bearing}` : ''}`)
                  )
                )
              )
            );
          })
          : [el('p', { class: 'empty-inline' }, 'All locations collected')];

        return el('details', {
          class: 'group-details',
          open: openGroups.has(key),
          dataset: { groupKey: key }
        },
          el('summary', null,
            el('span', { class: 'summary-title' }, `${c.label} locations`),
            el('span', { class: `count${c.quotaMet ? ' complete' : ''}` }, `${c.found}/${c.total}`)
          ),
          el('div', { class: 'group-body' }, rows)
        );
      });

      colCards.push(
        el('div', { class: 'card' },
          el('div', { class: 'card-head' },
            el('div', { class: 'card-title' }, assignmentName),
            allMet ? el('span', { class: 'count complete' }, 'Quota met') : null
          ),
          ...bars,
          ...locationSections
        )
      );
    }

    mainEl.replaceChildren(
      filterBar,
      keeperCard,
      ...colCards,
      el('p', { class: 'footer-note' }, 'Ticking a collectible here marks only that item on Mako planets — metals and mission sites stay independent.')
    );
  }

  /* === Render Squad & Guide Tab === */
  function renderSquad() {
    const checkpointsDetails = el('details', {
      class: 'group-details',
      open: openGroups.has('s:checkpoints'),
      dataset: { groupKey: 's:checkpoints' }
    },
      el('summary', null, el('span', { class: 'summary-title' }, 'Major checkpoints & lockouts')),
      el('div', { class: 'group-body' },
        D.CHECKPOINTS.map(cp =>
          el('div', { class: 'guide-card' },
            el('div', { class: 'guide-card-title' }, cp.title),
            el('p', { class: 'muted' }, cp.detail)
          )
        )
      )
    );

    const persuadeDetails = el('details', {
      class: 'group-details',
      open: openGroups.has('s:persuade'),
      dataset: { groupKey: 's:persuade' }
    },
      el('summary', null, el('span', { class: 'summary-title' }, 'Persuade (Charm / Intimidate) cheat sheet')),
      el('div', { class: 'group-body' },
        el('div', { class: 'table-wrap' },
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
            el('p', { class: 'muted' }, df.detail)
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
        el('h2', { class: 'section-heading' }, 'Quick reference'),
        quickRefSection,
        el('button', {
          type: 'button',
          class: 'btn secondary full',
          onclick: () => commit({ ...state, showSquadTips: true }, { toast: 'Squadmate recommendations shown' })
        }, 'Show squadmate recommendations')
      );
      return;
    }

    const filterPills = el('div', { class: 'chip-row', role: 'group', 'aria-label': 'Filter matchups by squadmate' },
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
              el('p', { class: 'guide-best' }, icon('squad', 'ic xs'), it.recommendation),
              el('p', { class: 'muted' }, it.notes)
            )
          )
        )
      );
    }

    mainEl.replaceChildren(
      el('div', { class: 'section-head-row' },
        el('h2', { class: 'section-heading' }, 'Squadmate matchups'),
        el('button', {
          type: 'button',
          class: 'btn text',
          onclick: () => commit({ ...state, showSquadTips: false }, { toast: 'Squadmate recommendations hidden' })
        }, 'Hide squad tips')
      ),
      el('p', { class: 'small muted' }, 'Adapted from Temporaryeditor78\'s Mass Effect Wiki guide. Tap a squadmate to filter.'),
      filterPills,
      ...matchupSections,
      el('h2', { class: 'section-heading', style: 'margin-top:8px;' }, 'Quick reference'),
      quickRefSection
    );
  }

  function render({ preserveScroll = true } = {}) {
    const scrollTop = preserveScroll ? mainEl.scrollTop : 0;
    const prevActive = document.activeElement;
    const restoreFocusId = (prevActive && mainEl.contains(prevActive) && prevActive.id) ? prevActive.id : null;

    const progress = S.computeProgress(state, D);
    updateHeader(progress);

    if (activeTab === 'here') renderHere(progress);
    else if (activeTab === 'missions') renderMissions(progress);
    else if (activeTab === 'galaxy') renderGalaxy(progress);
    else if (activeTab === 'collect') renderCollect(progress);
    else renderSquad();

    if (preserveScroll) mainEl.scrollTop = scrollTop;
    else mainEl.scrollTop = 0;

    if (headerEl) {
      headerEl.dataset.scrolled = mainEl.scrollTop > 4 ? 'true' : 'false';
    }

    if (restoreFocusId) {
      const target = document.getElementById(restoreFocusId);
      if (target && target.offsetParent !== null) {
        target.focus({ preventScroll: true });
      }
    }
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

  /* === Settings & Save Dialog (M3 Basic Dialog) === */
  function openSettingsDialog() {
    const pinnacleWrap = el('div', { id: 'pinnacle-opt-wrap', hidden: state.edition !== 'legendary' },
      el('label', { class: 'switch-row', for: 'opt-pinnacle' },
        el('span', { class: 'switch-label' },
          'Include Pinnacle Station',
          el('span', { class: 'switch-support' }, 'PC restoration mod for Legendary Edition')
        ),
        el('input', {
          id: 'opt-pinnacle',
          type: 'checkbox',
          role: 'switch',
          class: 'switch',
          checked: Boolean(state.includePinnacleMod),
          onchange: e => commit(
            { ...state, includePinnacleMod: e.target.checked },
            { toast: e.target.checked ? 'Pinnacle Station shown' : 'Pinnacle Station hidden' }
          )
        })
      )
    );

    const squadTipsToggle = el('label', { class: 'switch-row', for: 'opt-squad-tips' },
      el('span', { class: 'switch-label' },
        'Squadmate recommendations',
        el('span', { class: 'switch-support' }, 'Dialogue matchup tips on missions & planets')
      ),
      el('input', {
        id: 'opt-squad-tips',
        type: 'checkbox',
        role: 'switch',
        class: 'switch',
        checked: state.showSquadTips !== false,
        onchange: e => commit(
          { ...state, showSquadTips: e.target.checked },
          { toast: e.target.checked ? 'Squadmate recommendations shown' : 'Squadmate recommendations hidden' }
        )
      })
    );

    const wakeLockSupported = 'wakeLock' in navigator;
    const wakeLockToggle = el('label', { class: 'switch-row', for: 'opt-wakelock' },
      el('span', { class: 'switch-label' },
        'Keep screen on while open',
        el('span', { class: 'switch-support' }, wakeLockSupported ? 'Prevents phone sleep beside a controller' : 'Not supported in this browser')
      ),
      el('input', {
        id: 'opt-wakelock',
        type: 'checkbox',
        role: 'switch',
        class: 'switch',
        disabled: !wakeLockSupported,
        checked: wakeLockSupported && keepScreenOn,
        onchange: e => {
          keepScreenOn = e.target.checked;
          saveUiPrefs();
          syncWakeLock();
          showToast(keepScreenOn ? 'Keeping screen awake' : 'Screen sleep restored');
        }
      })
    );

    const bgSelect = el('select', {
      id: 'opt-bg',
      onchange: e => commit(
        { ...state, background: e.target.value },
        { toast: 'Background filter updated', undoable: true }
      )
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
        }, cap(t))
      )
    );

    const edSeg = el('div', { class: 'segmented', role: 'group', 'aria-label': 'Game edition' },
      D.EDITIONS.map(ed =>
        el('button', {
          type: 'button',
          'aria-pressed': state.edition === ed.id ? 'true' : 'false',
          onclick: () => {
            if (state.edition === ed.id) return;
            commit(
              { ...state, edition: ed.id },
              { toast: `Switched to ${ed.label}`, undoable: true }
            );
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
        el('h1', { id: 'dialog-title' }, 'Settings & save'),
        el('button', {
          type: 'button',
          class: 'icon-button dialog-close',
          'aria-label': 'Close settings',
          onclick: () => dialogEl.close()
        }, icon('close'))
      ),
      el('section', { class: 'dialog-section' },
        el('h2', null, 'Game'),
        el('fieldset', { class: 'field', style: 'border:0;padding:0;margin:0;' },
          el('legend', { class: 'visually-hidden' }, 'Game edition'),
          edSeg
        ),
        pinnacleWrap,
        el('div', { class: 'field' },
          el('label', { for: 'opt-bg' }, 'Shepard background assignment'),
          bgSelect
        )
      ),
      el('hr', { class: 'divider' }),
      el('section', { class: 'dialog-section' },
        el('h2', null, 'Display'),
        el('fieldset', { class: 'field', style: 'border:0;padding:0;margin:0;' },
          el('legend', { class: 'visually-hidden' }, 'Theme'),
          themeSeg
        ),
        squadTipsToggle,
        wakeLockToggle
      ),
      el('hr', { class: 'divider' }),
      el('section', { class: 'dialog-section' },
        el('h2', null, 'Notes'),
        el('div', { class: 'field' },
          el('label', { for: 'opt-notes' }, 'Saved in JSON export'),
          notesArea
        )
      ),
      el('hr', { class: 'divider' }),
      el('section', { class: 'dialog-section' },
        el('h2', null, 'Save data'),
        el('p', { class: 'small muted' }, 'Autosaves on this device. Export before clearing browser data or switching devices.'),
        el('div', { class: 'dialog-actions spread' },
          el('button', { type: 'button', class: 'btn primary', onclick: exportJson }, 'Export JSON'),
          el('button', {
            type: 'button',
            class: 'btn secondary',
            onclick: () => importFileEl.click()
          }, 'Import JSON')
        ),
        el('button', {
          type: 'button',
          class: 'btn text danger-text full',
          onclick: openResetConfirmDialog
        }, 'Reset progress')
      )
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
        }, icon('close'))
      ),
      el('p', { class: 'muted' }, 'This clears all checked missions, surveyed planets, Mako surface items, Keepers, and notes. Export JSON first if you want a backup.'),
      el('div', { class: 'dialog-actions' },
        el('button', {
          type: 'button',
          class: 'btn text',
          autofocus: true,
          onclick: () => dialogEl.close()
        }, 'Cancel'),
        el('button', {
          type: 'button',
          class: 'btn danger',
          onclick: () => {
            storageCorrupt = false;
            corruptRaw = null;
            commit(S.createDefaultState(), { toast: 'Progress reset', undoable: true });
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
        }, icon('close'))
      ),
      el('p', null, `Replace current checklist with this ${edLabel} save?`),
      el('div', { class: 'callout neutral' },
        `${p.missions.done}/${p.missions.total} missions · ${p.bodies.done}/${p.bodies.total} worlds · ${p.keepers.done}/${p.keepers.needed} Keepers`
      ),
      el('div', { class: 'dialog-actions' },
        el('button', {
          type: 'button',
          class: 'btn text',
          autofocus: true,
          onclick: () => dialogEl.close()
        }, 'Cancel'),
        el('button', {
          type: 'button',
          class: 'btn primary',
          onclick: () => {
            storageCorrupt = false;
            corruptRaw = null;
            commit(importedState, { toast: 'Save file imported', undoable: true });
            dialogEl.close();
          }
        }, 'Import & replace')
      )
    );
    if (!dialogEl.open) dialogEl.showModal();
  }

  /* === Event Listeners === */
  mainEl.addEventListener('scroll', () => {
    if (headerEl) {
      headerEl.dataset.scrolled = mainEl.scrollTop > 4 ? 'true' : 'false';
    }
  }, { passive: true });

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
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
  }

  cutoffMeterBtn.addEventListener('click', () => {
    const doneSet = new Set(state.missionsDone);
    const sp = getStoryProgress(doneSet);
    missionGroupBy = 'cutoff';
    if (sp.plotDoneCount < 4) openGroups.add('m:cutoff:before_lockdown');
    else if (!sp.lockdownDone) openGroups.add('m:cutoff:before_steal_normandy');
    else openGroups.add('m:cutoff:before_ilos');
    saveUiPrefs();
    setActiveTab('missions');
  });

  undoBtn.addEventListener('click', doUndo);
  menuBtn.addEventListener('click', openSettingsDialog);

  importFileEl.addEventListener('change', async () => {
    const file = importFileEl.files?.[0];
    importFileEl.value = '';
    if (!file) return;
    if (file.size > S.MAX_IMPORT_BYTES) {
      showToast('File is too large (1 MB max)');
      return;
    }
    try {
      const text = await file.text();
      const imported = S.parseImportJson(text, D);
      openImportPreviewDialog(imported);
    } catch (err) {
      showToast(err?.message || 'Invalid save file');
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
  if (keepScreenOn) syncWakeLock();
})();
