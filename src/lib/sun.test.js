import { describe, expect, test } from 'vitest';
import { createHeightmap } from './heightmap.js';
import { SUN_SEASONS, computeShadowMask, formatClock, maxElevation, sunDirection } from './sun.js';

const VAL_THORENS = { lon: 6.58, lat: 45.298 };
const at = (season, clockMinutes) => sunDirection({ ...SUN_SEASONS[season], ...VAL_THORENS, clockMinutes });

describe('sunDirection', () => {
  test('at solar noon the sun is due south', () => {
    // Solar noon in winter clock time: 12:00 + 1 h - 6.58/15 h = 12:34
    const { direction, elevationDeg } = at('winter', 12 * 60 + 34);
    expect(direction[0]).toBeCloseTo(0, 2);
    expect(direction[2]).toBeGreaterThan(0); // +z is south
    expect(elevationDeg).toBeGreaterThan(25);
    expect(elevationDeg).toBeLessThan(31);
    expect(Math.hypot(...direction)).toBeCloseTo(1, 6);
  });

  test('the summer sun is much higher than the winter sun', () => {
    expect(at('summer', 13 * 60 + 34).elevationDeg).toBeGreaterThan(62);
  });

  test('rises in the east, sets in the west, and is down at night', () => {
    expect(at('winter', 9 * 60).direction[0]).toBeGreaterThan(0.5);
    expect(at('winter', 16 * 60 + 30).direction[0]).toBeLessThan(-0.5);
    expect(at('winter', 3 * 60).elevationDeg).toBeLessThan(0);
  });
});

describe('computeShadowMask', () => {
  // 9x3 grid, 100 m cells, with a 300 m wall on column 4
  const cols = 9;
  const rows = 3;
  const heights = Array.from({ length: cols * rows }, (_, i) => (i % cols === 4 ? 3000 : 0));
  const wall = createHeightmap({ cols, rows, width: 800, depth: 200, data: Uint16Array.from(heights) });
  const maxHeight = maxElevation(wall);
  const row = (mask, j) => [...mask.data.slice(j * mask.width, (j + 1) * mask.width)];

  test('finds the highest point', () => {
    expect(maxHeight).toBe(300);
  });

  test('a low sun in the east shades the ground west of the wall', () => {
    const sun = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6), 0]; // 30 degrees, from +x
    const mask = computeShadowMask(wall, sun, { stride: 1, maxHeight });
    // shadow length = 300 / tan(30) = 520 m, so all four western columns
    expect(row(mask, 1)).toEqual([0, 0, 0, 0, 255, 255, 255, 255, 255]);
  });

  test('a high sun shortens the shadow', () => {
    const angle = (70 * Math.PI) / 180;
    const mask = computeShadowMask(wall, [Math.cos(angle), Math.sin(angle), 0], { stride: 1, maxHeight });
    expect(row(mask, 1)).toEqual([255, 255, 255, 0, 255, 255, 255, 255, 255]);
  });

  test('everything is dark when the sun is below the horizon', () => {
    const mask = computeShadowMask(wall, [0.9, -0.1, 0], { stride: 1, maxHeight });
    expect(mask.data.every((value) => value === 0)).toBe(true);
  });

  test('stride reduces the mask size', () => {
    const mask = computeShadowMask(wall, [0, 1, 0], { stride: 2, maxHeight });
    expect([mask.width, mask.height]).toEqual([5, 2]);
    expect(mask.data.every((value) => value === 255)).toBe(true);
  });
});

describe('formatClock', () => {
  test('formats minutes as h:mm', () => {
    expect(formatClock(690)).toBe('11:30');
    expect(formatClock(7 * 60)).toBe('7:00');
  });
});
