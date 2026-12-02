import '@fontsource-variable/figtree';
import './styles/tokens.css';
import './styles/layout.css';
import './styles/panel.css';

import { loadMapData } from './data.js';
import { createLiveFeed } from './live.js';
import { createStore, readUrlState, writeUrlState } from './store.js';
import { buildLive, closedKeys } from './lib/live.js';
import { SUN_SEASONS, formatClock, sunDirection } from './lib/sun.js';
import { describeLocation, locationErrorText, locationText } from './lib/location.js';
import { LIVE_RESORTS, WEATHER_SITES } from './site.js';
import { tabOfKind } from './ui/catalog.js';
import { createLocator } from './ui/locator.js';
import { createView } from './scene/view.js';
import { createPanel } from './ui/panel.js';
import { createCard, createTooltip, findFeature } from './ui/card.js';
import { el } from './ui/dom.js';
import { bindSheetDrag } from './ui/sheet.js';
import { createWeatherPanel, renderPulse } from './ui/weather.js';

const $ = (id) => document.getElementById(id);
const MOBILE_QUERY = '(max-width: 760px)';
const SUN_SITE = { lon: 6.58, lat: 45.298 }; // Val Thorens
const SHEETS = { list: 'panel', weather: 'weather', layers: 'layers' };
const isMobile = () => window.matchMedia(MOBILE_QUERY).matches;

function showStatus(message, isError = false) {
  const status = $('status');
  status.hidden = false;
  status.dataset.error = String(isError);
  status.textContent = message;
}

let toastTimer = 0;
function showToast(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 6000);
}

/** Opens a sheet at half height, or closes it when it is already the open one. */
const toggleSheet = (store, sheet) =>
  store.set({ sheet: store.get().sheet === sheet ? 'none' : sheet, sheetSize: 'half' });

function bindDock(view, store) {
  // On phones the layer controls live in a sheet: get it out of the way to show the result.
  const closeLayers = () => isMobile() && store.set({ sheet: 'none' });
  const actions = {
    'zoom-in': () => view.zoomBy(0.6),
    'zoom-out': () => view.zoomBy(1.6),
    'rotate-left': () => view.rotateBy(-Math.PI / 4),
    'rotate-right': () => view.rotateBy(Math.PI / 4),
    north: () => view.faceNorth(),
    home: () => (closeLayers(), view.flyHome()),
    overview: () => (closeLayers(), view.flyOverview()),
    winter: () => store.set({ season: 'winter' }),
    summer: () => store.set({ season: 'summer' }),
    lifts: () => store.set({ liftsVisible: !store.get().liftsVisible }),
    names: () => store.set({ namesVisible: !store.get().namesVisible }),
    sun: () => (store.set({ sunOn: !store.get().sunOn }), closeLayers()),
    locate: () => store.set({ locating: !store.get().locating, me: null }),
    weather: () => toggleSheet(store, 'weather'),
  };
  for (const button of document.querySelectorAll('[data-action]')) {
    button.addEventListener('click', actions[button.dataset.action]);
  }
  for (const button of document.querySelectorAll('.tabbar [data-sheet]')) {
    button.addEventListener('click', () => store.set({ sheet: button.dataset.sheet, sheetSize: 'half' }));
  }
  $('sun-time').addEventListener('input', (event) => store.set({ sunMinutes: Number(event.target.value) }));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && store.get().sheet !== 'none') store.set({ sheet: 'none' });
  });
}

function bindSheets(store) {
  for (const [sheet, id] of Object.entries(SHEETS)) {
    const root = $(id);
    bindSheetDrag(root, root.querySelector('[data-grip]'), {
      isEnabled: isMobile,
      onSnap: (stop) => store.set(stop === 'closed' ? { sheet: 'none' } : { sheet, sheetSize: stop }),
      onTap: () => store.set({ sheetSize: store.get().sheetSize === 'full' ? 'half' : 'full' }),
    });
  }
}

const press = (action, isPressed) =>
  document.querySelector(`[data-action="${action}"]`).setAttribute('aria-pressed', String(isPressed));

function renderChrome(state) {
  press('winter', state.season === 'winter');
  press('summer', state.season === 'summer');
  press('lifts', state.liftsVisible);
  press('names', state.namesVisible);
  press('sun', state.sunOn);
  press('locate', state.locating);
  $('sun').hidden = !state.sunOn;
  Object.assign(document.body.dataset, { season: state.season, sheet: state.sheet, names: String(state.namesVisible) });
  for (const [sheet, id] of Object.entries(SHEETS)) {
    Object.assign($(id).dataset, { open: String(state.sheet === sheet), size: state.sheetSize });
  }
  for (const button of document.querySelectorAll('.tabbar [data-sheet]')) {
    button.setAttribute('aria-current', button.dataset.sheet === state.sheet ? 'page' : 'false');
  }
}

/** Sun position for the current season and clock time, or null when sun mode is off. */
function sunOf(state) {
  if (!state.sunOn) return null;
  return sunDirection({ ...SUN_SEASONS[state.season], ...SUN_SITE, clockMinutes: state.sunMinutes });
}

function renderSun(state) {
  const sun = sunOf(state);
  if (!sun) return;
  const height = sun.elevationDeg > 0 ? `sol a ${Math.round(sun.elevationDeg)}°` : 'sol bajo el horizonte';
  $('sun-time').value = String(state.sunMinutes);
  $('sun-clock').textContent = formatClock(state.sunMinutes);
  $('sun-note').textContent = `${SUN_SEASONS[state.season].label} · ${height}`;
}

function renderCredits(meta) {
  $('credits').replaceChildren(
    el('span', { text: `Mapa no oficial · datos del ${meta.generated} · ` }),
    el('span', { text: 'Relieve y ortofoto © IGN France · Trazados © colaboradores de OpenStreetMap · ' }),
    el('span', { text: 'Tiempo: Open-Meteo · Estado: open-piste (CC BY 4.0)' }),
  );
}

function initialState() {
  const fromUrl = readUrlState(window.location.search);
  return {
    season: fromUrl.season,
    selected: fromUrl.selected,
    tab: tabOfKind(fromUrl.selected?.kind),
    sunOn: fromUrl.sunOn,
    sunMinutes: fromUrl.sunMinutes,
    query: '',
    zone: null,
    hiddenDiffs: [],
    onlyOpen: false,
    liftsVisible: true,
    namesVisible: true,
    locating: false,
    me: null,
    sheet: 'none',
    sheetSize: 'half',
    live: null,
    weather: null,
    feedLoaded: false,
  };
}

/** GPS: the position is read on this device and never sent anywhere. */
function bindLocation(store, data, view, panel) {
  const stopLocating = (message) => {
    store.set({ locating: false, me: null });
    if (message) showToast(message);
  };
  const locator = createLocator({
    onFix(fix) {
      const me = describeLocation(fix, data);
      if (me.inside) store.set({ me });
      else stopLocating('Estás fuera del mapa de Les 3 Vallées.');
    },
    onError: (code) => stopLocating(locationErrorText(code)),
  });
  return (state, previous) => {
    if (state.locating !== previous.locating) {
      if (state.locating) locator.start();
      else locator.stop();
    }
    if (state.me === previous.me) return;
    view.setUserPosition(state.me);
    panel.setLocationText(state.me ? locationText(state.me) : null);
    if (state.me && !previous.me) view.flyToPoint(state.me.x, state.me.z);
  };
}

function startLiveFeed(store, data) {
  // The two sources answer separately; "loaded" means both have had their say.
  const pending = new Set(['weather', ...(LIVE_RESORTS.length > 0 ? ['bulletins'] : [])]);
  const settle = (source, makePatch) => {
    let patch = {};
    try {
      patch = makePatch();
    } finally {
      pending.delete(source);
      store.set({ ...patch, feedLoaded: pending.size === 0 });
    }
  };
  // An unchanged bulletin keeps the same state object, so nothing is redrawn every ten minutes.
  const liveOf = (bulletins) => {
    const live = buildLive(bulletins, data, Date.now());
    return JSON.stringify(live) === JSON.stringify(store.get().live) ? {} : { live };
  };
  createLiveFeed({
    resorts: LIVE_RESORTS,
    sites: WEATHER_SITES,
    onBulletins: (bulletins) => settle('bulletins', () => liveOf(bulletins)),
    // A failed refresh keeps the forecast already on screen.
    onWeather: (weather) => settle('weather', () => (weather ? { weather } : {})),
  }).start();
}

async function start() {
  const data = await loadMapData();
  const first = initialState();
  const store = createStore({ ...first, selected: findFeature(data, first.selected) ? first.selected : null });

  const tooltip = createTooltip($('tooltip'), data);
  const keyOf = (selection) => `${selection.kind}:${selection.id}`;
  const select = (selection) => {
    store.set({ selected: selection, tab: tabOfKind(selection.kind) });
    view.flyToFeatures([keyOf(selection)]);
    if (isMobile()) store.set({ sheet: 'none' });
  };
  const view = createView({
    canvas: $('map'),
    labelLayer: $('labels'),
    data,
    onPick(selection) {
      store.set(selection ? { selected: selection, tab: tabOfKind(selection.kind) } : { selected: null });
      if (!selection) return;
      panel.revealSelected();
      if (isMobile()) store.set({ sheet: 'none' }); // the card would sit behind an open sheet
    },
    onHover: (selection, x, y) => tooltip.show(selection, x, y),
    onError: (error) => showToast(error.message),
    getInsetLeft: () => (isMobile() ? 0 : $('panel').getBoundingClientRect().right),
  });

  const panel = createPanel($('panel'), data, store, {
    onSelect: select,
    onZone(zone) {
      store.set({ zone });
      if (!zone) return view.flyOverview();
      const keys = data.pistes.filter((piste) => piste.zone === zone).map((piste) => `piste:${piste.id}`);
      return view.flyToFeatures(keys);
    },
  });
  const card = createCard($('card'), data, {
    onClose: () => store.set({ selected: null }),
    onFocus: () => view.flyToFeatures([keyOf(store.get().selected)]),
    onSelect: select,
  });
  createWeatherPanel($('weather'), store, {
    onClose: () => store.set({ sheet: 'none' }),
    hasBulletins: LIVE_RESORTS.length > 0,
  });

  const applyLayers = (state) =>
    view.setLayerVisibility((layer) => {
      if (layer === 'lift') return state.liftsVisible;
      if (layer === 'food') return state.tab === 'food';
      if (layer === 'cam') return state.tab === 'cams';
      return !state.hiddenDiffs.includes(layer);
    });
  const applySun = (state) => {
    view.setSun(sunOf(state)?.direction ?? null);
    renderSun(state);
  };
  const applyLocation = bindLocation(store, data, view, panel);
  const changed = (state, previous, keys) => keys.some((key) => state[key] !== previous[key]);

  store.subscribe((state, previous) => {
    if (state.season !== previous.season) view.setSeason(state.season);
    if (state.selected !== previous.selected) view.setSelected(state.selected);
    if (state.live !== previous.live) view.setClosed(closedKeys(state.live));
    if (changed(state, previous, ['selected', 'live'])) card.render(state.selected, state.live);
    if (changed(state, previous, ['hiddenDiffs', 'liftsVisible', 'tab'])) applyLayers(state);
    if (changed(state, previous, ['season', 'sunOn', 'sunMinutes'])) applySun(state);
    if (changed(state, previous, ['locating', 'me'])) applyLocation(state, previous);
    if (changed(state, previous, ['live', 'weather'])) renderPulse($('pulse'), state);
    if (changed(state, previous, ['season', 'selected', 'sunOn', 'sunMinutes'])) {
      window.history.replaceState(null, '', window.location.pathname + writeUrlState(state));
    }
    renderChrome(state);
  });

  bindDock(view, store);
  bindSheets(store);
  renderChrome(store.get());
  renderCredits(data.meta);
  const initial = store.get();
  if (initial.season !== 'winter') view.setSeason(initial.season);
  applyLayers(initial);
  applySun(initial);
  if (initial.selected) {
    view.setSelected(initial.selected);
    card.render(initial.selected);
    view.flyToFeatures([keyOf(initial.selected)]);
  }
  $('status').hidden = true;
  document.body.dataset.ready = 'true';
  startLiveFeed(store, data);
}

start().catch((error) => {
  showStatus(`No se pudo cargar el mapa. ${error instanceof Error ? error.message : ''}`, true);
  throw error;
});
