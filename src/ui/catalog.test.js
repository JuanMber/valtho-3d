import { describe, expect, test } from 'vitest';
import { collectionOf, kindOfTab, listItems, pisteSummary, tabOfKind } from './catalog.js';
import { readUrlState, writeUrlState } from '../store.js';

const data = {
  pistes: [
    { id: 0, name: 'Plein Sud', diff: 'blue', zone: 'Val Thorens', len: 1500 },
    { id: 1, name: 'Combe de Caron', diff: 'black', zone: 'Val Thorens', len: 1600 },
    { id: 2, name: 'Jérusalem', diff: 'red', zone: 'Saint-Martin', len: 2900 },
    { id: 3, name: null, diff: 'blue', zone: 'Méribel', len: 400 },
  ],
  lifts: [{ id: 0, name: 'Péclet', zone: 'Val Thorens' }],
  food: [{ id: 0, name: 'Chalet de la Marine', zone: 'Val Thorens' }],
};
const filters = { tab: 'pistes', query: '', zone: null, hiddenDiffs: [] };

describe('catalog', () => {
  test('maps tabs and kinds both ways', () => {
    expect(kindOfTab('food')).toBe('food');
    expect(tabOfKind('lift')).toBe('lifts');
    expect(collectionOf(data, 'food')).toHaveLength(1);
    expect(collectionOf({ pistes: [], lifts: [] }, 'food')).toEqual([]);
  });

  test('groups by zone with Val Thorens first and skips unnamed features', () => {
    const sections = listItems(data, filters);
    expect(sections.map((section) => section.zone)).toEqual(['Val Thorens', 'Saint-Martin']);
    expect(sections[0].items).toHaveLength(2);
  });

  test('search ignores accents and case', () => {
    const sections = listItems(data, { ...filters, query: ' jerusalem' });
    expect(sections).toHaveLength(1);
    expect(sections[0].items[0].name).toBe('Jérusalem');
  });

  test('keeps only what the bulletin confirms open', () => {
    const live = { statuses: { 'piste:0': { status: 'open' }, 'piste:1': { status: 'closed' }, 'piste:2': { status: 'scheduled' } } };
    const sections = listItems(data, { ...filters, onlyOpen: true, live });
    expect(sections.flatMap((section) => section.items).map((item) => item.name)).toEqual(['Plein Sud', 'Jérusalem']);
    expect(listItems(data, { ...filters, onlyOpen: true, live: null })).toHaveLength(2);
    expect(listItems(data, { ...filters, tab: 'food', onlyOpen: true, live })).toHaveLength(1);
  });

  test('filters by zone and hidden difficulties', () => {
    const sections = listItems(data, { ...filters, zone: 'Val Thorens', hiddenDiffs: ['black'] });
    expect(sections[0].items.map((item) => item.name)).toEqual(['Plein Sud']);
  });

  test('difficulty filters do not apply to other tabs', () => {
    expect(listItems(data, { ...filters, tab: 'food', hiddenDiffs: ['blue'] })[0].items).toHaveLength(1);
  });

  test('summarises named pistes', () => {
    expect(pisteSummary(data.pistes)).toEqual({ counts: { blue: 1, black: 1, red: 1 }, total: 3, km: 6 });
  });
});

describe('url state', () => {
  test('round-trips season, selection and sun time', () => {
    const state = { season: 'summer', selected: { kind: 'food', id: 12 }, sunOn: true, sunMinutes: 690 };
    const query = writeUrlState(state);
    expect(query).toBe('?vista=summer&sel=comer-12&sol=1130');
    expect(readUrlState(query)).toEqual(state);
  });

  test('defaults are left out of the URL', () => {
    expect(writeUrlState({ season: 'winter', selected: null, sunOn: false, sunMinutes: 660 })).toBe('');
  });

  test('ignores malformed values', () => {
    expect(readUrlState('?vista=spring&sel=pista-x&sol=9999')).toEqual({
      season: 'winter',
      selected: null,
      sunOn: false,
      sunMinutes: 660,
    });
  });
});
