import { mountFilterDisclosure } from './ui/filter-disclosure.js';
import { mountFeedback } from './ui/feedback.js';
import { mountFilterSummary } from './ui/filter-summary.js';
import { theme } from './theme/init.js';
import { mountResults } from './ui/results-view.js';
import { t, getLocale, setLocale, onLocaleChange, localizeDocument, errorText } from './i18n/index.js';
import { config, products } from './config.js';
import { loadSales } from './data/csv-source.js';
import { addProjectNote, applyLocalEdits, countLocalChanges, deleteProjectNote, emptyEdits, loadLocalEdits, loadManagerNotes, saveLocalEdits, saveManagerNotes, serializeSalesToCsv } from './data/sales-store.js';
import { filterOptions, initialFilters, selectVisibleSales } from './domain/filters.js';
import { createAppState } from './state/app-state.js';
import { createYandexMap } from './map/yandex-map.js';
import { mountPanorama } from './map/panorama.js';
import { mountFilters } from './ui/filters-view.js';
import { mountDetails } from './ui/details-view.js';
import { mountEditor } from './ui/editor-view.js';
import { animateCount, mountSpotlightAndMagnet, mountLiquidSegmented, mountLiquidHover, mountLiquidRipple, mountTilt3D, mountSpatialDepth } from './ui/motion.js';
import { mountHologramShader } from './ui/hologram-shader.js';
import { createTourController } from './ui/tour.js';

localizeDocument();
const stopFeedback = mountFeedback();
const stopSpotlight = mountSpotlightAndMagnet(document);
const stopLiquidRipple = mountLiquidRipple(document);
const actions = new AbortController();
const listen = (element, type, fn) => element?.addEventListener(type, fn, { signal: actions.signal });
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Segmented language control (Liquid Glass)
const languageControl = document.querySelector('#language');
const liquidLanguage = mountLiquidSegmented(languageControl);
function syncLanguageButtons(animate = false) {
  const current = getLocale();
  for (const btn of languageControl.querySelectorAll('[data-locale-value]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.localeValue === current));
  }
  liquidLanguage.sync(animate);
}
syncLanguageButtons(false);
listen(languageControl, 'click', event => {
  const btn = event.target.closest('[data-locale-value]');
  if (btn) setLocale(btn.dataset.localeValue);
});

// Segmented theme control (Liquid Glass)
const themeControl = document.querySelector('#theme');
const liquidTheme = mountLiquidSegmented(themeControl);
function syncThemeButtons(animate = false) {
  const pref = theme.getPreference();
  for (const btn of themeControl.querySelectorAll('[data-theme-value]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.themeValue === pref));
  }
  liquidTheme.sync(animate);
}
syncThemeButtons(false);
listen(themeControl, 'click', event => {
  const btn = event.target.closest('[data-theme-value]');
  if (btn) theme.setPreference(btn.dataset.themeValue);
});
const mastheadShader = mountHologramShader(document.querySelector('#masthead_shader'), { theme: theme.getTheme() });
const heroShader = mountHologramShader(document.querySelector('#hero_shader'), { theme: theme.getTheme() });
const detailShader = mountHologramShader(document.querySelector('#detail_shader'), { theme: theme.getTheme() });
const tourShader = mountHologramShader(document.querySelector('#tour_shader'), { theme: theme.getTheme() });
const stopHeroTilt = mountTilt3D(document.querySelector('#hero_overlay'), { maxDeg: 4.5 });
const stopSpatialDepth = mountSpatialDepth([
  { element: document.querySelector('#map_legend'), depth: 3.5 },
  { element: document.querySelector('#fit_results'), depth: 4 },
  { element: document.querySelector('#hero_overlay'), depth: 5.5 },
]);

let themeTransitionTimer = null;
const stopTheme = theme.subscribe(value => {
  if (document.documentElement.dataset.theme && document.documentElement.dataset.theme !== value && !reducedMotion()) {
    document.documentElement.classList.add('theme-transitioning');
    clearTimeout(themeTransitionTimer);
    themeTransitionTimer = setTimeout(() => document.documentElement.classList.remove('theme-transitioning'), 360);
  }
  document.documentElement.dataset.theme = value;
  mastheadShader.setTheme(value);
  heroShader.setTheme(value);
  detailShader.setTheme(value);
  tourShader.setTheme(value);
  syncThemeButtons(true);
});

const state = createAppState({
  records: [], issues: [], filters: null, selectedId: null, group: null,
  mode: new URL(window.location.href).searchParams.get('mode') === 'manager' ? 'manager' : 'client',
  dataStatus: 'idle', mapStatus: 'idle', dataError: '', mapError: '',
});

// Segmented mode control (Client / Manager)
const modeSwitch = document.querySelector('#mode_switch');
const liquidMode = mountLiquidSegmented(modeSwitch);
function syncModeUI(mode, animate = false) {
  document.documentElement.dataset.mode = mode;
  for (const btn of modeSwitch.querySelectorAll('[data-mode-value]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.modeValue === mode));
  }
  liquidMode.sync(animate);
}
syncModeUI(state.getState().mode, false);
listen(modeSwitch, 'click', event => {
  const btn = event.target.closest('[data-mode-value]');
  if (!btn) return;
  const nextMode = btn.dataset.modeValue;
  if (nextMode === state.getState().mode) return;
  if (nextMode === 'client') cancelPickMode();
  if (tour.isRunning() && nextMode === 'manager') tour.stop();
  const url = new URL(window.location.href);
  if (nextMode === 'manager') url.searchParams.set('mode', 'manager');
  else url.searchParams.delete('mode');
  history.replaceState(null, '', url.href);
  syncModeUI(nextMode, true);
  const current = state.getState();
  const keepSelected = current.selectedId && (nextMode === 'manager' || current.records.some(r => r.id === current.selectedId && r.coordinates && r.usage !== 'negative'));
  state.dispatch({ mode: nextMode, selectedId: keepSelected ? current.selectedId : null, group: null });
});

let baseRecords = [];
let localEdits = loadLocalEdits();
let managerNotes = loadManagerNotes();
let pickContext = null; // 'new' | 'editor' | null
const managerBar = document.querySelector('#manager_bar');
const localEditsBadge = document.querySelector('#local_edits_badge');
const resetEditsBtn = document.querySelector('#reset_edits_btn');
const pickBanner = document.querySelector('#pick_banner');

function cancelPickMode() {
  if (!pickContext) return;
  pickContext = null;
  if (pickBanner) pickBanner.hidden = true;
  map?.setPickMode?.(false);
}

function enterPickMode(context) {
  dismissHero();
  if (tour.isRunning()) tour.stop();
  pickContext = context;
  if (pickBanner) pickBanner.hidden = false;
  map?.setPickMode?.(true, coords => {
    const mode = pickContext;
    pickContext = null;
    if (pickBanner) pickBanner.hidden = true;
    const segments = filterOptions(state.getState().records).segments;
    if (mode === 'editor') editor.openWithPickedCoords(coords);
    else editor.open(null, { coords, segments });
  });
}

function syncMergedRecords({ focusId = null } = {}) {
  const merged = applyLocalEdits(baseRecords, localEdits);
  const current = state.getState();
  const options = getCachedOptions(merged);
  const prevOptions = getCachedOptions(current.records);
  const prevYearSet = new Set(prevOptions.years);
  const prevSegSet = new Set(prevOptions.segments);
  const nextFilters = current.filters ? {
    ...current.filters,
    years: options.years.filter(y => current.filters.years.includes(y) || !prevYearSet.has(y)),
    segments: options.segments.filter(s => current.filters.segments.includes(s) || !prevSegSet.has(s)),
  } : initialFilters(options);
  mountFilterView(options);
  const nextSelected = focusId ?? (merged.some(r => r.id === current.selectedId) ? current.selectedId : null);
  state.dispatch({ records: merged, filters: nextFilters, selectedId: nextSelected, group: null });
  if (focusId) map?.focusRecord(focusId, 15);
}

const editor = mountEditor(document.querySelector('#point_editor_dialog'), {
  onRequestPick: () => enterPickMode('editor'),
  onSave(record, isNew) {
    if (isNew) {
      localEdits = { ...localEdits, added: [record, ...localEdits.added] };
    } else if (localEdits.added.some(r => r.id === record.id)) {
      localEdits = { ...localEdits, added: localEdits.added.map(r => r.id === record.id ? record : r) };
    } else {
      localEdits = { ...localEdits, updated: { ...localEdits.updated, [record.id]: record } };
    }
    saveLocalEdits(localEdits);
    syncMergedRecords({ focusId: record.id });
  },
});

listen(document.querySelector('#add_point_btn'), 'click', () => {
  if (state.getState().mapStatus === 'ready' && map?.setPickMode) {
    enterPickMode('new');
  } else {
    editor.open(null, { segments: filterOptions(state.getState().records).segments });
  }
});
listen(document.querySelector('#cancel_pick_btn'), 'click', cancelPickMode);
function downloadCsv(content, filename) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
listen(document.querySelector('#export_csv_btn'), 'click', () => {
  downloadCsv(serializeSalesToCsv(state.getState().records, managerNotes), 'data.csv');
});
listen(resetEditsBtn, 'click', () => {
  const count = countLocalChanges(localEdits);
  if (!count) return;
  if (!window.confirm(t('resetEditsConfirm', { count }))) return;
  localEdits = emptyEdits();
  saveLocalEdits(localEdits);
  syncMergedRecords();
});

const status = document.querySelector('#status');
const retry = document.querySelector('#retry');
const mapMode = document.querySelector('#map_mode');
const modeUrl = new URL(window.location.href);
const initialProjectParam = modeUrl.searchParams.get('project');
const vectorRequested = modeUrl.searchParams.get('map') === 'vector';
if (vectorRequested) modeUrl.searchParams.delete('map');
else modeUrl.searchParams.set('map', 'vector');
mapMode.href = modeUrl.href;
mapMode.hidden = !config.vectorMapKey.trim() && !vectorRequested;
mapMode.dataset.i18n = vectorRequested ? 'classicMap' : 'vectorMap';
mapMode.textContent = t(mapMode.dataset.i18n);

let map, filtersView, visible = [], lastRecords, lastFilters, lastMode;
let cachedOptionsRecords = null, cachedOptions = null, cachedDefaultsJson = '';
function getCachedOptions(records) {
  if (records === cachedOptionsRecords && cachedOptions) return cachedOptions;
  cachedOptionsRecords = records;
  cachedOptions = filterOptions(records);
  cachedDefaultsJson = JSON.stringify(initialFilters(cachedOptions));
  return cachedOptions;
}
let pendingDeepLinkId = initialProjectParam;
let heroDismissed = false;
let heroPopulated = false;

const heroOverlay = document.querySelector('#hero_overlay');
const tourToggle = document.querySelector('#tour_toggle');
const tourHud = document.querySelector('#tour_hud');
const tourProgressFill = document.querySelector('#tour_progress_fill');
const tourStepLabel = document.querySelector('#tour_step_label');
const tourCounter = document.querySelector('#tour_counter');
const tourPauseBtn = document.querySelector('#tour_pause');
let progressAnimation = null;

function dismissHero() {
  if (heroDismissed) return;
  heroDismissed = true;
  if (heroOverlay) heroOverlay.hidden = true;
}

function updateTourProgress(dwellMs, paused) {
  progressAnimation?.cancel();
  progressAnimation = null;
  if (!tourProgressFill) return;
  if (paused || reducedMotion()) {
    tourProgressFill.style.transform = paused ? 'scaleX(0.35)' : 'scaleX(1)';
    return;
  }
  progressAnimation = tourProgressFill.animate(
    [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }],
    { duration: dwellMs, easing: 'linear', fill: 'forwards' },
  );
}

function syncTourToggle(running = tour.isRunning()) {
  if (!tourToggle) return;
  const label = t(running ? 'stopTour' : 'startTour');
  tourToggle.setAttribute('aria-pressed', String(running));
  tourToggle.setAttribute('aria-label', label);
  tourToggle.dataset.tooltip = label;
  const path = tourToggle.querySelector('svg path');
  if (path) path.setAttribute('d', running ? 'M7 7h10v10H7z' : 'M8 5.5v13l11-6.5z');
}

const tour = createTourController({
  dwellMs: 6500,
  onStep(record) {
    dismissHero();
    closeFiltersForSelection();
    const nb = record.products?.nb || 0;
    const nd = record.products?.nd || 0;
    tourShader.setProductMix(nb + nd > 0 ? nb / (nb + nd) : 0.5);
    state.dispatch({ selectedId: record.id, group: null });
    map?.focusRecord(record.id, 13);
  },
  onStateChange({ running, paused, index, total, current, dwellMs }) {
    syncTourToggle(running);
    if (tourHud) tourHud.hidden = !running;
    if (!running) {
      progressAnimation?.cancel();
      progressAnimation = null;
      return;
    }
    if (tourStepLabel) {
      const nextText = [current?.city, current?.customerName].filter(Boolean).join(' — ');
      if (tourStepLabel.textContent !== nextText) {
        tourStepLabel.textContent = nextText;
        if (!reducedMotion()) {
          tourStepLabel.animate(
            [{ opacity: 0, translate: '0 8px' }, { opacity: 1, translate: '0 0' }],
            { duration: 280, easing: 'cubic-bezier(.16, 1, .3, 1)' },
          );
        }
      }
    }
    if (tourCounter) tourCounter.textContent = `${index + 1} / ${total}`;
    if (tourPauseBtn) {
      tourPauseBtn.textContent = paused ? '▶' : '⏸';
      tourPauseBtn.setAttribute('aria-label', t(paused ? 'resumeTour' : 'pauseTour'));
    }
    updateTourProgress(dwellMs, paused);
  },
});
syncTourToggle(false);

listen(tourToggle, 'click', () => {
  if (tour.isRunning()) tour.stop();
  else tour.start(visible.length ? visible : state.getState().records);
});
listen(document.querySelector('#dismiss_hero'), 'click', dismissHero);
listen(document.querySelector('#tour_prev'), 'click', () => tour.prev());
listen(document.querySelector('#tour_next'), 'click', () => tour.next());
listen(tourPauseBtn, 'click', () => tour.togglePause());
listen(document.querySelector('#tour_stop'), 'click', () => tour.stop());

function closeFiltersForSelection() {
  filtersView?.closeDropdowns();
  if (window.innerWidth <= 650) filterDisclosure.setOpen(false, { immediate: true });
}
function selectRecord(selectedId, minimumZoom = 15, group = null) {
  dismissHero();
  if (tour.isRunning()) tour.pause();
  closeFiltersForSelection();
  state.dispatch({ selectedId, group });
  map?.focusRecord(selectedId, minimumZoom);
}
function selectGroup(group) {
  dismissHero();
  if (tour.isRunning()) tour.pause();
  closeFiltersForSelection();
  state.dispatch({ selectedId: null, group });
  map?.focusGroup(group);
}

const resetAllFilters = () => {
  const current = state.getState();
  if (!current.records.length) return;
  state.dispatch({ filters: initialFilters(filterOptions(current.records)), selectedId: null, group: null });
};

const results = mountResults(document.querySelector('#project_list'), {
  onSelect: selectRecord,
  onHover: id => map?.setHover(id),
  onResetFilters: resetAllFilters,
  t,
});

const toggleResults = document.querySelector('#toggle_results');
const projectList = document.querySelector('#project_list');
const workspace = document.querySelector('.workspace');

// Smooth catalog collapse / expand
let resultsExpanded = false;
let resultsAnimation = null;
let resultsGen = 0;

function setResultsExpanded(expanded, { immediate = false } = {}) {
  if (resultsExpanded === expanded && !resultsAnimation) {
    projectList.hidden = !expanded;
    workspace.classList.toggle('results-collapsed', !expanded);
    toggleResults.setAttribute('aria-expanded', String(expanded));
    return;
  }
  resultsExpanded = expanded;
  const token = ++resultsGen;
  resultsAnimation?.cancel();
  resultsAnimation = null;
  toggleResults.setAttribute('aria-expanded', String(expanded));

  if (immediate || reducedMotion() || window.innerWidth <= 650) {
    projectList.hidden = !expanded;
    projectList.style.removeProperty('height');
    projectList.style.removeProperty('overflow');
    workspace.classList.toggle('results-collapsed', !expanded);
    return;
  }

  if (expanded) {
    workspace.classList.remove('results-collapsed');
    projectList.hidden = false;
    const target = projectList.getBoundingClientRect().height;
    projectList.style.overflow = 'hidden';
    resultsAnimation = projectList.animate(
      [{ height: '0px', opacity: 0.4 }, { height: `${target}px`, opacity: 1 }],
      { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
    const rows = projectList.querySelectorAll('.project-row');
    for (let i = 0; i < Math.min(rows.length, 8); i++) {
      rows[i].animate(
        [{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }],
        { duration: 300, delay: 40 + i * 24, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'backwards' },
      );
    }
    resultsAnimation.finished.then(() => {
      if (token !== resultsGen) return;
      projectList.style.removeProperty('height');
      projectList.style.removeProperty('overflow');
      resultsAnimation = null;
    }, () => {});
  } else {
    const start = projectList.getBoundingClientRect().height;
    projectList.style.overflow = 'hidden';
    resultsAnimation = projectList.animate(
      [{ height: `${start}px`, opacity: 1 }, { height: '0px', opacity: 0.25 }],
      { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
    resultsAnimation.finished.then(() => {
      if (token !== resultsGen) return;
      projectList.hidden = true;
      projectList.style.removeProperty('height');
      projectList.style.removeProperty('overflow');
      workspace.classList.add('results-collapsed');
      resultsAnimation = null;
    }, () => {});
  }
}
setResultsExpanded(matchMedia('(max-width: 650px)').matches, { immediate: true });

const reset = document.querySelector('#reset_filters');
const filterSummary = mountFilterSummary(document.querySelector('#active_filters'), {
  badge: document.querySelector('#filter_badge'),
  t,
  onResetGroup: group => {
    const current = state.getState();
    const defaults = initialFilters(filterOptions(current.records));
    applyFilterPatch({ [group]: defaults[group], ...(group === 'years' ? { unknownPeriod: true } : {}) });
  },
});

const filterToggle = document.querySelector('#toggle_filters');
const filterDisclosure = mountFilterDisclosure({
  button: filterToggle,
  group: document.querySelector('#filter_groups'),
  toolbar: document.querySelector('.toolbar'),
  list: document.querySelector('#project_list'),
  onClose: () => filtersView?.closeDropdowns(),
});

// Interactive map legend
const mapLegend = document.querySelector('#map_legend');
const liquidLegendHover = mountLiquidHover(mapLegend, '.legend-item');
listen(mapLegend, 'click', event => {
  const btn = event.target.closest('[data-product]');
  if (!btn) return;
  const current = state.getState();
  if (!current.filters) return;
  const productId = btn.dataset.product;
  const allProducts = [...products.map(p => p.id), 'content'];
  const selected = current.filters.products;
  const onlyThis = selected.length === 1 && selected[0] === productId;
  const hasThis = selected.includes(productId);
  let next;
  if (onlyThis) next = allProducts;
  else if (selected.length === allProducts.length || !hasThis) next = hasThis ? [productId] : [...selected, productId];
  else next = selected.filter(id => id !== productId);
  if (!next.length) next = allProducts;
  applyFilterPatch({ products: next });
});

let lastLegendVisible = null, lastLegendFilters = null, lastLegendLocale = '';
function updateLegend(records, filters) {
  if (!mapLegend) return;
  const locale = getLocale();
  if (records === lastLegendVisible && filters === lastLegendFilters && locale === lastLegendLocale) return;
  lastLegendVisible = records;
  lastLegendFilters = filters;
  lastLegendLocale = locale;
  const totals = { nd: 0, nb: 0 };
  for (const record of records) {
    totals.nd += record.products.nd || 0;
    totals.nb += record.products.nb || 0;
  }
  for (const btn of mapLegend.querySelectorAll('[data-product]')) {
    const id = btn.dataset.product;
    const active = !filters || filters.products.includes(id);
    btn.setAttribute('aria-pressed', String(active));
    btn.setAttribute('aria-label', t('toggleProductFilter', { product: id === 'nb' ? 'NettleBox' : 'NettleDesk' }));
    const counter = btn.querySelector('[data-product-count]');
    if (counter) animateCount(counter, totals[id] ?? 0, { duration: 360 });
  }
}

listen(reset, 'click', resetAllFilters);
listen(toggleResults, 'click', () => setResultsExpanded(!resultsExpanded));
listen(document.querySelector('#fit_results'), 'click', () => map?.fitRecords());
const closeDetails = () => state.dispatch({ selectedId: null, group: null });

function navigateGroup(offset) {
  const { selectedId, group } = state.getState();
  const index = group?.records.findIndex(record => record.id === selectedId) ?? -1;
  const next = index >= 0 ? group.records[index + offset] : null;
  if (next) selectRecord(next.id, 15, group);
}

// Keyboard shortcuts: Escape, / or Ctrl+K for search, Up/Down in catalog, Left/Right in group
const searchInput = document.querySelector('#point_search');
listen(document, 'keydown', event => {
  if (event.defaultPrevented) return;
  const lightbox = document.querySelector('#photo_lightbox');
  if (lightbox?.open || editor.isOpen()) return;
  if (event.key === 'Escape' && pickContext) {
    event.preventDefault();
    cancelPickMode();
    return;
  }

  const target = event.target;
  const typing = target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

  if ((event.key === 'k' || event.key === 'K') && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    setResultsExpanded(true);
    searchInput.focus();
    searchInput.select();
    return;
  }

  if (event.key === '/' && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault();
    setResultsExpanded(true);
    searchInput.focus();
    return;
  }

  if (event.key === 'ArrowDown' && (target === searchInput || projectList.contains(target))) {
    const rows = [...projectList.querySelectorAll('[data-record]')];
    if (!rows.length) return;
    event.preventDefault();
    if (!resultsExpanded) setResultsExpanded(true);
    const currentIndex = rows.indexOf(target);
    const nextRow = rows[Math.min(rows.length - 1, currentIndex + 1)] ?? rows[0];
    nextRow.focus();
    return;
  }

  if (event.key === 'ArrowUp' && projectList.contains(target)) {
    const rows = [...projectList.querySelectorAll('[data-record]')];
    const currentIndex = rows.indexOf(target);
    if (currentIndex >= 0) {
      event.preventDefault();
      if (currentIndex === 0) searchInput.focus();
      else rows[currentIndex - 1].focus();
    }
    return;
  }

  const { selectedId, group } = state.getState();
  if (!typing && selectedId && group && group.records.length > 1) {
    if (event.key === 'ArrowLeft') { event.preventDefault(); navigateGroup(-1); return; }
    if (event.key === 'ArrowRight') { event.preventDefault(); navigateGroup(1); return; }
  }

  if (event.key === 'Escape' && (selectedId || group) && !document.querySelector('[data-menu][aria-expanded="true"]')) {
    event.preventDefault();
    closeDetails();
  }
});

const panorama = mountPanorama(document.querySelector('#project_panorama'));
const details = mountDetails(document.querySelector('#point_info_panel'), {
  onClose: closeDetails,
  onBack() {
    const { group } = state.getState();
    state.dispatch({ selectedId: null });
    if (group) map?.focusGroup(group, true);
  },
  onSelect: id => selectRecord(id, 15, state.getState().group),
  onNavigate: navigateGroup,
  onEdit(record) {
    editor.open(record, { segments: filterOptions(state.getState().records).segments });
  },
  onDelete(record) {
    if (!window.confirm(t('deleteConfirm', { name: record.customerName || t('unknown') }))) return;
    if (localEdits.added.some(r => r.id === record.id)) {
      localEdits = { ...localEdits, added: localEdits.added.filter(r => r.id !== record.id) };
    } else {
      const updated = { ...localEdits.updated };
      delete updated[record.id];
      localEdits = { ...localEdits, updated, deleted: [...new Set([...localEdits.deleted, record.id])] };
    }
    saveLocalEdits(localEdits);
    syncMergedRecords();
  },
  onAddNote(recordId, text) {
    managerNotes = addProjectNote(managerNotes, recordId, text);
    saveManagerNotes(managerNotes);
    state.dispatch({});
  },
  onDeleteNote(recordId, noteId) {
    managerNotes = deleteProjectNote(managerNotes, recordId, noteId);
    saveManagerNotes(managerNotes);
    state.dispatch({});
  },
  panorama,
  shader: detailShader,
});

const unsubscribe = state.subscribe(current => {
  if (current.filters && (current.records !== lastRecords || current.filters !== lastFilters || current.mode !== lastMode)) {
    lastRecords = current.records;
    lastFilters = current.filters;
    lastMode = current.mode;
    const filtered = selectVisibleSales(current.records, current.filters);
    visible = current.mode === 'client'
      ? filtered.filter(record => record.coordinates && record.usage !== 'negative')
      : filtered;
    filtersView?.update(current.filters);
    map?.setRecords(visible);
  }

  if (managerBar) managerBar.hidden = current.mode !== 'manager';
  const editsCount = countLocalChanges(localEdits);
  if (localEditsBadge) {
    localEditsBadge.textContent = String(editsCount);
    localEditsBadge.hidden = editsCount === 0;
  }
  if (resetEditsBtn) resetEditsBtn.hidden = editsCount === 0;

  const options = getCachedOptions(current.records);
  const hasActiveFilters = Boolean(current.filters) && JSON.stringify(current.filters) !== cachedDefaultsJson;
  if (current.filters) filterSummary.update(current.filters, options);
  if (current.filters) reset.hidden = !hasActiveFilters;

  document.querySelector('#fit_results').disabled = current.mapStatus !== 'ready' || !visible.some(record => record.coordinates);
  results.update(visible, current.selectedId, {
    query: current.filters?.query ?? '',
    loading: current.dataStatus === 'loading',
    hasActiveFilters,
    mode: current.mode,
    notesByRecord: current.mode === 'manager' ? managerNotes : null,
  });
  updateLegend(visible, current.filters);

  const count = document.querySelector('#result_count');
  if (count.textContent !== String(visible.length)) {
    animateCount(count, visible.length, { duration: 340 });
  }

  if (tourToggle) {
    tourToggle.disabled = current.mapStatus !== 'ready' || !visible.some(r => r.coordinates);
  }

  if (heroOverlay && current.dataStatus === 'ready' && current.mapStatus === 'ready') {
    const showHero = current.mode === 'client' && !heroDismissed && !current.selectedId && !current.group && !hasActiveFilters && !tour.isRunning();
    heroOverlay.hidden = !showHero;
    if (showHero && !heroPopulated) {
      heroPopulated = true;
      const source = visible.length ? visible : current.records;
      const cities = new Set(source.map(r => r.city).filter(Boolean)).size;
      const systems = source.reduce((sum, r) => sum + (r.products.nb || 0) + (r.products.nd || 0), 0);
      animateCount(document.querySelector('#kpi_projects'), source.length, { duration: 760 });
      animateCount(document.querySelector('#kpi_cities'), cities, { duration: 860, suffix: '+' });
      animateCount(document.querySelector('#kpi_systems'), systems, { duration: 960 });
    }
  }

  map?.setSelection(current.selectedId, current.group);
  const activeRecord = visible.find(record => record.id === current.selectedId);
  const recordNotes = activeRecord
    ? (Object.prototype.hasOwnProperty.call(managerNotes, activeRecord.id) ? managerNotes[activeRecord.id] : (activeRecord.notes ?? []))
    : [];
  details.update(activeRecord, current.group, {
    mode: current.mode,
    notes: current.mode === 'manager' ? recordNotes : [],
  });

  // Toast status: only visible while loading, on error, or when mapNotice is set
  const notice = current.mapNotice ? t(current.mapNotice) : '';
  const loadingText = [
    current.dataStatus === 'loading' ? t('loadingData') : '',
    current.mapStatus === 'loading' ? t('loadingMap') : '',
  ].filter(Boolean).join(' ');
  const errText = [
    errorText(current.dataError, 'dataFailure'),
    errorText(current.mapError, 'mapFailure'),
  ].filter(Boolean).join(' ');
  const toastMessage = [errText, notice, loadingText].filter(Boolean).join(' · ');

  status.textContent = toastMessage;
  status.classList.toggle('is-error', Boolean(errText));
  status.hidden = !toastMessage;
  retry.hidden = current.dataStatus !== 'error' && current.mapStatus !== 'error';

  // Deep-link ?project=<id> once both data and map are ready
  if (pendingDeepLinkId && current.dataStatus === 'ready' && current.mapStatus === 'ready') {
    const targetId = pendingDeepLinkId;
    pendingDeepLinkId = null;
    if (visible.some(r => r.id === targetId)) {
      selectRecord(targetId);
    }
  }
});

function applyFilterPatch(patch) {
  dismissHero();
  if (tour.isRunning()) tour.stop();
  const current = state.getState();
  const filters = { ...current.filters, ...patch };
  if (patch.query?.trim()) setResultsExpanded(true);
  const nextVisible = selectVisibleSales(current.records, filters);
  const visibleInMode = current.mode === 'client' ? nextVisible.filter(r => r.coordinates && r.usage !== 'negative') : nextVisible;
  const selectedId = visibleInMode.some(record => record.id === current.selectedId) ? current.selectedId : null;
  state.dispatch({ filters, selectedId, group: null });
}

function mountFilterView(options) {
  filtersView?.destroy();
  filtersView = mountFilters(document.querySelector('#filters_menu'), options, applyFilterPatch);
}

const stopLocale = onLocaleChange(() => {
  localizeDocument();
  syncLanguageButtons(true);
  syncTourToggle();
  const current = state.getState();
  if (current.filters) {
    mountFilterView(filterOptions(current.records));
    filtersView.update(current.filters);
  }
  state.dispatch({});
});

async function startData() {
  state.dispatch({ dataStatus: 'loading', dataError: '' });
  try {
    const result = await loadSales({ url: config.dataUrl, signal: AbortSignal.timeout(20000) });
    baseRecords = result.records;
    const merged = applyLocalEdits(baseRecords, localEdits);
    // Merge any notes present in CSV with localStorage overrides
    const csvNotes = {};
    for (const r of merged) {
      if (r.notes?.length) csvNotes[r.id] = r.notes;
    }
    managerNotes = { ...csvNotes, ...managerNotes };
    const options = filterOptions(merged);
    mountFilterView(options);
    state.dispatch({ ...result, records: merged, filters: initialFilters(options), selectedId: null, group: null, dataStatus: 'ready' });
  } catch (error) {
    state.dispatch({ dataStatus: 'error', dataError: { code: error.code ?? 'dataFailure', params: error.params } });
  }
}

async function startMap() {
  state.dispatch({ mapStatus: 'loading', mapError: '', mapNotice: '' });
  const element = document.querySelector('#map');
  const options = {
    theme,
    getInsets: () => {
      const mobile = window.innerWidth <= 650;
      const card = document.querySelector('#point_info_panel');
      const open = !card.inert && !card.classList.contains('hidden');
      return mobile
        ? { left: 20, right: 20, top: document.querySelector('.toolbar').getBoundingClientRect().bottom - element.getBoundingClientRect().top + 16, bottom: open ? card.getBoundingClientRect().height + 16 : 80 }
        : { left: document.querySelector('.results-panel').getBoundingClientRect().right + 20, right: open ? card.getBoundingClientRect().width + 40 : 30, top: 100, bottom: 60 };
    },
    onSelect: selectRecord,
    onGroup: selectGroup,
    onBackgroundClick: () => filtersView?.closeDropdowns(),
  };
  let mapNotice = '';
  try {
    if (vectorRequested && config.vectorMapKey.trim()) {
      try {
        const { createYandexVectorMap } = await import('./map/yandex-vector-map.js');
        map = await createYandexVectorMap(element, options);
        map.setRecords(visible);
      } catch {
        map?.destroy();
        map = undefined;
        mapNotice = 'vectorMapUnavailable';
      }
    } else if (vectorRequested) {
      mapNotice = 'vectorMapNeedsKey';
    }
    if (!map) {
      map = await createYandexMap(element, options);
      map.setRecords(visible);
    }
    state.dispatch({ mapStatus: 'ready', mapNotice });
  } catch {
    map?.destroy();
    map = undefined;
    state.dispatch({ mapStatus: 'error', mapError: { code: 'mapFailure' }, mapNotice });
  }
}

function retryFailed() {
  const current = state.getState();
  if (current.dataStatus === 'error') void startData();
  if (current.mapStatus === 'error') void startMap();
}
listen(retry, 'click', retryFailed);
void startData();
void startMap();

window.addEventListener('pagehide', event => {
  if (event.persisted) return;
  clearTimeout(themeTransitionTimer);
  tour.destroy();
  editor.destroy();
  progressAnimation?.cancel();
  mastheadShader.destroy();
  heroShader.destroy();
  detailShader.destroy();
  tourShader.destroy();
  stopHeroTilt();
  stopSpatialDepth();
  liquidMode.destroy();
  liquidTheme.destroy();
  liquidLanguage.destroy();
  liquidLegendHover.destroy();
  stopLiquidRipple();
  stopSpotlight();
  resultsAnimation?.cancel();
  filterDisclosure.destroy();
  stopFeedback();
  filterSummary.destroy();
  actions.abort();
  stopTheme();
  theme.destroy();
  results.destroy();
  stopLocale();
  unsubscribe();
  filtersView?.destroy();
  details.destroy();
  map?.destroy();
}, { once: true });

if ('serviceWorker' in navigator) navigator.serviceWorker.register(new URL('../sw.js', import.meta.url)).catch(() => {});
