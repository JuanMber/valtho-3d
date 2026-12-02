// Labels and pure list logic for the side panel.
import { ZONES } from '../lib/pistes.js';
import { normalizeText } from './dom.js';

export const DIFFICULTY_LABELS = {
  green: 'Verde',
  blue: 'Azul',
  red: 'Roja',
  black: 'Negra',
  freeride: 'Freeride',
};

export const DIFFICULTY_PLURALS = {
  green: 'Verdes',
  blue: 'Azules',
  red: 'Rojas',
  black: 'Negras',
  freeride: 'Freeride',
};

export const LIFT_LABELS = {
  cable_car: 'Teleférico',
  gondola: 'Telecabina',
  chair_lift: 'Telesilla',
  drag_lift: 'Telesquí',
  magic_carpet: 'Cinta',
};

export const FOOD_LABELS = {
  restaurant: 'Restaurante',
  snack: 'Comida rápida',
  cafe: 'Cafetería',
  bar: 'Bar',
  hut: 'Refugio',
};

/** Panel tabs and the kind of feature each one lists. */
export const TABS = [
  { id: 'pistes', kind: 'piste', label: 'Pistas', noun: 'pistas' },
  { id: 'lifts', kind: 'lift', label: 'Remontes', noun: 'remontes' },
  { id: 'food', kind: 'food', label: 'Comer', noun: 'sitios' },
  { id: 'cams', kind: 'cam', label: 'Webcams', noun: 'webcams' },
];

export const tabOfKind = (kind) => TABS.find((tab) => tab.kind === kind)?.id ?? 'pistes';
export const kindOfTab = (tabId) => TABS.find((tab) => tab.id === tabId)?.kind ?? 'piste';

/** All features of a kind: 'piste' | 'lift' | 'food' | 'cam'. */
export function collectionOf(data, kind) {
  if (kind === 'piste') return data.pistes;
  if (kind === 'lift') return data.lifts;
  if (kind === 'food') return data.food ?? [];
  return kind === 'cam' ? (data.cams ?? []) : [];
}

// Val Thorens first: it is the home resort of this map.
export const ZONE_ORDER = ['Val Thorens', 'Orelle', 'Les Menuires', 'Saint-Martin', 'Méribel', 'Courchevel'];

if (ZONE_ORDER.length !== ZONES.length) throw new Error('ZONE_ORDER is out of sync with ZONES');

// At night the bulletin already lists tomorrow's openings as scheduled.
const OPEN_TODAY = ['open', 'scheduled'];

/**
 * Items of the active tab that match search, zone and difficulty filters,
 * grouped by zone in display order. Unnamed features are left out.
 * With `onlyOpen` and live data, pistes and lifts not open or due to open today are left out too.
 * @returns {Array<{zone: string, items: object[]}>}
 */
export function listItems(data, { tab, query, zone, hiddenDiffs, onlyOpen = false, live = null }) {
  const needle = normalizeText(query.trim());
  const kind = kindOfTab(tab);
  const mustBeOpen = onlyOpen && live && (kind === 'piste' || kind === 'lift');
  const matches = collectionOf(data, kind).filter((item) => {
    if (!item.name) return false;
    if (zone && item.zone !== zone) return false;
    if (kind === 'piste' && hiddenDiffs.includes(item.diff)) return false;
    if (mustBeOpen && !OPEN_TODAY.includes(live.statuses[`${kind}:${item.id}`]?.status)) return false;
    return !needle || normalizeText(item.name).includes(needle);
  });
  return ZONE_ORDER.map((name) => ({
    zone: name,
    items: matches.filter((item) => item.zone === name),
  })).filter((section) => section.items.length > 0);
}

/** Named pistes per difficulty, and their total length in km. */
export function pisteSummary(pistes) {
  const named = pistes.filter((piste) => piste.name);
  const counts = {};
  for (const piste of named) counts[piste.diff] = (counts[piste.diff] ?? 0) + 1;
  const km = Math.round(named.reduce((sum, piste) => sum + piste.len, 0) / 1000);
  return { counts, total: named.length, km };
}
