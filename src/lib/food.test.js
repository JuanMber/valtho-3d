import { describe, expect, test } from 'vitest';
import { elementCentre, foodKindOf, formatCuisine, nearestPiste, safeWebsite } from './food.js';

describe('food', () => {
  test('classifies OSM tags', () => {
    expect(foodKindOf({ amenity: 'restaurant' })).toBe('restaurant');
    expect(foodKindOf({ amenity: 'fast_food' })).toBe('snack');
    expect(foodKindOf({ amenity: 'restaurant', tourism: 'alpine_hut' })).toBe('hut');
    expect(foodKindOf({ amenity: 'constructor' })).toBeNull();
    expect(foodKindOf({})).toBeNull();
  });

  test('keeps only http(s) websites', () => {
    expect(safeWebsite('https://example.com/menu')).toBe('https://example.com/menu');
    expect(safeWebsite(' http://example.com ')).toBe('http://example.com/');
    expect(safeWebsite('javascript:alert(1)')).toBeNull();
    expect(safeWebsite('www.example.com')).toBeNull();
    expect(safeWebsite(undefined)).toBeNull();
  });

  test('finds the centre of nodes and of ways with bounds', () => {
    expect(elementCentre({ lon: 6.5, lat: 45.3 })).toEqual([6.5, 45.3]);
    expect(elementCentre({ bounds: { minlon: 6, maxlon: 7, minlat: 45, maxlat: 46 } })).toEqual([6.5, 45.5]);
    expect(elementCentre({})).toBeNull();
  });

  test('finds the nearest piste and its distance', () => {
    const pistes = [
      { name: 'Far', lines: [[1000, 0, 1100, 0]] },
      { name: 'Near', lines: [[0, 0, 100, 0], [30, 40, 60, 80]] },
    ];
    const { piste, distance } = nearestPiste(0, 30, pistes);
    expect(piste.name).toBe('Near');
    expect(distance).toBeCloseTo(30);
    expect(nearestPiste(0, 0, [])).toEqual({ piste: null, distance: Infinity });
  });

  test('formats cuisine lists', () => {
    expect(formatCuisine('french;ice_cream; pizza')).toBe('french, ice cream, pizza');
    expect(formatCuisine(undefined)).toBeNull();
  });
});
