import { describe, expect, test } from 'vitest';
import {
  createLocalFrame,
  lonLatToMercator,
  lonLatToTile,
  mercatorToLonLat,
  tileBounds,
} from './mercator.js';
import { createHeightmap } from './heightmap.js';
import {
  buildPistes,
  clusterLines,
  difficultyOf,
  isClosed,
  isInDomain,
  lineLength,
  lineStats,
  zoneOf,
} from './pistes.js';

describe('mercator', () => {
  test('round-trips lon/lat through mercator', () => {
    const [x, y] = lonLatToMercator(6.58, 45.298);
    const [lon, lat] = mercatorToLonLat(x, y);
    expect(lon).toBeCloseTo(6.58, 9);
    expect(lat).toBeCloseTo(45.298, 9);
  });

  test('tile bounds contain the point used to find the tile', () => {
    const [tx, ty] = lonLatToTile(6.58, 45.298, 13);
    const bounds = tileBounds(tx, ty, 13);
    const [x, y] = lonLatToMercator(6.58, 45.298);
    expect(x).toBeGreaterThanOrEqual(bounds.minX);
    expect(x).toBeLessThan(bounds.maxX);
    expect(y).toBeGreaterThan(bounds.minY);
    expect(y).toBeLessThanOrEqual(bounds.maxY);
  });

  test('local frame measures ground metres with north towards -z', () => {
    const [minX, minY] = lonLatToMercator(6.5, 45.2);
    const [maxX, maxY] = lonLatToMercator(6.7, 45.4);
    const frame = createLocalFrame({ minX, minY, maxX, maxY });
    const [x0, z0] = frame.fromLonLat(6.6, 45.3);
    const [x1, z1] = frame.fromLonLat(6.6, 45.31);
    expect(x1).toBeCloseTo(x0, 6);
    // 0.01 degrees of latitude is about 1111 m
    expect(z0 - z1).toBeGreaterThan(1100);
    expect(z0 - z1).toBeLessThan(1125);
    const [lon, lat] = frame.toLonLat(x1, z1);
    expect(lon).toBeCloseTo(6.6, 9);
    expect(lat).toBeCloseTo(45.31, 9);
  });
});

describe('heightmap', () => {
  // 3x3 grid over 200 m x 200 m, a plane rising 1 m per metre towards +x
  const data = Uint16Array.from([0, 1000, 2000, 0, 1000, 2000, 0, 1000, 2000]);
  const map = createHeightmap({ cols: 3, rows: 3, width: 200, depth: 200, data });

  test('interpolates between nodes', () => {
    expect(map.sample(-100, 0)).toBeCloseTo(0);
    expect(map.sample(-50, 30)).toBeCloseTo(50);
    expect(map.sample(100, -100)).toBeCloseTo(200);
  });

  test('clamps outside the grid', () => {
    expect(map.sample(900, 900)).toBeCloseTo(200);
    expect(map.contains(900, 0)).toBe(false);
    expect(map.contains(0, 0)).toBe(true);
  });

  test('normal of a 45 degree slope leans away from the rise', () => {
    const [nx, ny, nz] = map.normalAt(1, 1);
    expect(nx).toBeCloseTo(-Math.SQRT1_2);
    expect(ny).toBeCloseTo(Math.SQRT1_2);
    expect(nz).toBeCloseTo(0);
  });

  test('rejects data of the wrong size', () => {
    expect(() => createHeightmap({ cols: 2, rows: 2, width: 1, depth: 1, data: [1] })).toThrow();
  });
});

describe('pistes', () => {
  test('maps OSM difficulties to piste colours', () => {
    expect(difficultyOf({ 'piste:difficulty': 'novice' })).toBe('green');
    expect(difficultyOf({ 'piste:difficulty': 'easy' })).toBe('blue');
    expect(difficultyOf({ 'piste:difficulty': 'intermediate' })).toBe('red');
    expect(difficultyOf({ 'piste:difficulty': 'expert' })).toBe('black');
    expect(difficultyOf({})).toBeNull();
  });

  test('assigns well-known places to their sector', () => {
    expect(zoneOf(6.58, 45.298)).toBe('Val Thorens');
    expect(zoneOf(6.634, 45.415)).toBe('Courchevel');
    expect(zoneOf(6.594, 45.432)).toBe('Courchevel'); // La Tania
    expect(zoneOf(6.566, 45.397)).toBe('Méribel');
    expect(zoneOf(6.583, 45.37)).toBe('Méribel'); // Mottaret
    expect(zoneOf(6.537, 45.325)).toBe('Les Menuires');
    expect(zoneOf(6.505, 45.38)).toBe('Saint-Martin');
    expect(zoneOf(6.575, 45.25)).toBe('Orelle');
    expect(zoneOf(6.515, 45.3)).toBe('Les Menuires'); // La Masse
  });

  test('leaves out neighbouring Maurienne resorts', () => {
    expect(isInDomain(6.575, 45.25)).toBe(true); // Orelle
    expect(isInDomain(6.7, 45.2)).toBe(false); // La Norma
    expect(isInDomain(6.47, 45.22)).toBe(false); // Valmeinier side
    expect(isInDomain(6.69, 45.42)).toBe(true); // Courchevel east
  });

  test('detects closed ways (piste areas)', () => {
    expect(isClosed([[0, 0], [1, 0], [1, 1], [0, 0]])).toBe(true);
    expect(isClosed([[0, 0], [1, 0], [1, 1]])).toBe(false);
  });

  test('measures length along the slope', () => {
    const slope = (x) => x * (3 / 4);
    expect(lineLength([[0, 0], [4, 0]])).toBeCloseTo(4);
    expect(lineLength([[0, 0], [4, 0]], slope)).toBeCloseTo(5);
  });

  test('clusters lines that touch and keeps distant ones apart', () => {
    const a = [[0, 0], [100, 0]];
    const b = [[105, 0], [200, 0]]; // continues a
    const c = [[40, 80], [100, 4]]; // joins a at one of its vertices
    const d = [[5000, 0], [5100, 0]];
    const clusters = clusterLines([a, b, c, d], 10).map((cluster) => cluster.sort());
    expect(clusters).toHaveLength(2);
    expect(clusters).toContainEqual([0, 1, 2]);
    expect(clusters).toContainEqual([3]);
  });

  test('computes top, bottom, drop and length', () => {
    const stats = lineStats([[[0, 0], [300, 0]], [[300, 0], [300, 400]]], (x) => 2000 - x);
    expect(stats).toEqual({ len: 824, top: 2000, bottom: 1700, drop: 300 });
  });

  test('merges ways with the same name and difficulty into one piste', () => {
    const ways = [
      { name: 'Plein Sud', diff: 'blue', ref: null, points: [[0, 0], [100, 0]] },
      { name: 'Plein Sud', diff: 'blue', ref: '7', points: [[100, 0], [200, 0]] },
      { name: 'Plein Sud', diff: 'red', ref: null, points: [[0, 50], [100, 50]] },
      { name: 'Plein Sud', diff: 'blue', ref: null, points: [[9000, 0], [9100, 0]] },
    ];
    const pistes = buildPistes(ways, { elevationAt: () => 0, zoneAt: () => 'Val Thorens' });
    expect(pistes).toHaveLength(3);
    const merged = pistes.find((piste) => piste.lines.length === 2);
    expect(merged).toMatchObject({ name: 'Plein Sud', diff: 'blue', ref: '7', len: 200 });
  });
});
