import { describe, expect, test } from 'vitest';
import { createHeightmap } from './heightmap.js';
import { cableLine, drapeLine, hasLineOfSight, toSegments } from './drape.js';

// 3x3 grid over 400 m x 400 m with a 100 m ridge along the middle column
const ridge = createHeightmap({
  cols: 3,
  rows: 3,
  width: 400,
  depth: 400,
  data: Uint16Array.from([0, 1000, 0, 0, 1000, 0, 0, 1000, 0]),
});

describe('drapeLine', () => {
  test('adds intermediate points that follow the terrain', () => {
    const points = drapeLine([-200, 0, 200, 0], ridge, { step: 100, lift: 2 });
    expect(points).toHaveLength(5 * 3);
    expect(points.slice(0, 3)).toEqual([-200, 2, 0]);
    expect(points.slice(6, 9)).toEqual([0, 102, 0]);
    expect(points.slice(12, 15)).toEqual([200, 2, 0]);
  });

  test('does not repeat shared vertices between segments', () => {
    const points = drapeLine([-200, 0, 0, 0, 200, 0], ridge, { step: 500, lift: 0 });
    expect(points).toHaveLength(3 * 3);
  });
});

describe('cableLine', () => {
  test('stays straight over a dip and rises over a ridge', () => {
    const cable = cableLine([-200, 0, 200, 0], ridge, { step: 100, clearance: 10 });
    const heights = cable.filter((_, i) => i % 3 === 1);
    expect(heights[0]).toBe(10);
    expect(heights[2]).toBe(110); // lifted over the ridge
    expect(heights[4]).toBe(10);
  });

  test('never dips below the straight line between stations', () => {
    // from the ridge top down to the valley and up the ridge again
    const cable = cableLine([0, -200, 0, 200], ridge, { step: 100, clearance: 10 });
    for (const y of cable.filter((_, i) => i % 3 === 1)) expect(y).toBeCloseTo(110);
  });
});

describe('toSegments', () => {
  test('pairs consecutive points', () => {
    expect(toSegments([0, 0, 0, 1, 1, 1, 2, 2, 2])).toEqual([0, 0, 0, 1, 1, 1, 1, 1, 1, 2, 2, 2]);
  });
});

describe('hasLineOfSight', () => {
  test('is blocked by a ridge in between', () => {
    expect(hasLineOfSight(ridge, [-190, 20, 0], [190, 20, 0], { step: 10, margin: 20 })).toBe(false);
  });

  test('sees over the ridge from above', () => {
    expect(hasLineOfSight(ridge, [-190, 300, 0], [190, 5, 0], { step: 10, margin: 20 })).toBe(true);
  });
});
