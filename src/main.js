import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './styles/tokens.css';
import './styles/layout.css';
import './styles/panel.css';

import { loadMapData } from './data.js';
import { createStore, readUrlState, writeUrlState } from './store.js';
import { SUN_SEASONS, formatClock, sunDirection } from './lib/sun.js';
import { describeLocation, locationErrorText, locationText } from './lib/location.js';
import { tabOfKind } from './ui/catalog.js';
import { createLocator } from './ui/locator.js';
import { createView } from './scene/view.js';
import { createPanel } from './ui/panel.js';
import { createCard, createTooltip, findFeature } from './ui/card.js';
import { el } from './ui/dom.js';

const $ = (id) => document.getElementById(id);
const MOBILE_QUERY = '(max-width: 760px)';
const SUN_SITE = { lon: 6.58, lat: 45.298 }; // Val Thorens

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

function bindDock(view, store) {
  const actions = {
    'zoom-in': () => view.zoomBy(0.6),
    'zoom-out': () => view.zoomBy(1.6),
    'rotate-left': () => view.rotateBy(-Math.PI / 4),
    'rotate-right': () => view.rotateBy(Math.PI / 4),
    north: () => view.faceNorth(),
    home: () => view.flyHome(),
    overview: () => view.flyOverview(),
    winter: () => store.set({ season: 'winter' }),
    summer: () => store.set({ season: 'summer' }),
    lifts: () => store.set({ liftsVisible: !store.get().liftsVisible }),
    sun: () => store.set({ sunOn: !store.get().sunOn }),
    locate: () => store.set({ locating: !store.get().locating, me: null }),
  };
  for (const button of document.querySelectorAll('[data-action]')) {
    button.addEventListener('click', actions[button.dataset.action]);
  }
  $('sun-time').addEventListener('input', (event) => store.set({ sunMinutes: Number(event.target.value) }));
}

function renderDock(state) {
  for (const button of document.querySelectorAll('[data-action="winter"], [data-action="summer"]')) {
    button.setAttribute('aria-pressed', String(button.dataset.action === state.season));
  }
  document.querySelector('[data-action="lifts"]').setAttribute('aria-pressed', String(state.liftsVisible));
  document.body.dataset.season = state.season;
  document.querySelector('[data-action="sun"]').setAttribute('aria-pressed', String(state.sunOn));
  $('sun').hidden = !state.sunOn;
  document.querySelector('[data-action="locate"]').setAttribute('aria-pressed', String(state.locating));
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
    el('span', { text: 'Relieve y ortofoto © IGN France · Trazados © colaboradores de OpenStreetMap' }),
  );
}

async function start() {
  const data = await loadMapData();
  const fromUrl = readUrlState(window.location.search);
  const selected = findFeature(data, fromUrl.selected) ? fromUrl.selected : null;
  const store = createStore({
    season: fromUrl.season,
    selected,
    tab: tabOfKind(selected?.kind),
    sunOn: fromUrl.sunOn,
    sunMinutes: fromUrl.sunMinutes,
    query: '',
    zone: null,
    hiddenDiffs: [],
    liftsVisible: true,
    locating: false,
    me: null,
    panelOpen: !window.matchMedia(MOBILE_QUERY).matches,
  });

  const tooltip = createTooltip($('tooltip'), data);
  const keyOf = (selection) => `${selection.kind}:${selection.id}`;
  const view = createView({
    canvas: $('map'),
    labelLayer: $('labels'),
    data,
    onPick(selection) {
      store.set(selection ? { selected: selection, tab: tabOfKind(selection.kind) } : { selected: null });
      if (selection) panel.revealSelected();
    },
    onHover: (selection, x, y) => tooltip.show(selection, x, y),
    onError: (error) => showToast(error.message),
    getInsetLeft: () => (window.matchMedia(MOBILE_QUERY).matches ? 0 : $('panel').getBoundingClientRect().right),
  });

  const panel = createPanel($('panel'), data, store, {
    onSelect(selection) {
      store.set({ selected: selection });
      view.flyToFeatures([keyOf(selection)]);
      if (window.matchMedia(MOBILE_QUERY).matches) store.set({ panelOpen: false });
    },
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
  const changed = (state, previous, keys) => keys.some((key) => state[key] !== previous[key]);

  // GPS: the position is read on this device and never sent anywhere.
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
  const applyLocation = (state, previous) => {
    if (state.locating !== previous.locating) {
      if (state.locating) locator.start();
      else locator.stop();
    }
    if (state.me === previous.me) return;
    view.setUserPosition(state.me);
    panel.setLocationText(state.me ? locationText(state.me) : null);
    if (state.me && !previous.me) view.flyToPoint(state.me.x, state.me.z);
  };

  store.subscribe((state, previous) => {
    if (state.season !== previous.season) view.setSeason(state.season);
    if (state.selected !== previous.selected) {
      view.setSelected(state.selected);
      card.render(state.selected);
    }
    if (changed(state, previous, ['hiddenDiffs', 'liftsVisible', 'tab'])) applyLayers(state);
    if (changed(state, previous, ['season', 'sunOn', 'sunMinutes'])) applySun(state);
    if (changed(state, previous, ['locating', 'me'])) applyLocation(state, previous);
    if (changed(state, previous, ['season', 'selected', 'sunOn', 'sunMinutes'])) {
      window.history.replaceState(null, '', window.location.pathname + writeUrlState(state));
    }
    renderDock(state);
  });

  bindDock(view, store);
  renderDock(store.get());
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
}

start().catch((error) => {
  showStatus(`No se pudo cargar el mapa. ${error instanceof Error ? error.message : ''}`, true);
  throw error;
});
