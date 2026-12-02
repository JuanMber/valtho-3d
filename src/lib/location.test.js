import { describe, expect, test } from 'vitest';
import { createHeightmap } from './heightmap.js';
import { describeLocation, locationErrorText, locationText } from './location.js';

// Frame where 1 degree = 1000 m, centred on (6, 45); flat terrain at 2300 m.
const frame = { fromLonLat: (lon, lat) => [(lon - 6) * 1000, (45 - lat) * 1000] };
const heightmap = createHeightmap({
  cols: 2,
  rows: 2,
  width: 2000,
  depth: 2000,
  data: Uint16Array.from([23000, 23000, 23000, 23000]),
});
const pistes = [
  { name: 'Plein Sud', lines: [[0, 0, 100, 0]] },
  { name: null, lines: [[40, 30, 60, 30]] },
];
const map = { frame, heightmap, pistes };

describe('describeLocation', () => {
  test('places the fix and finds the nearest named piste', () => {
    const location = describeLocation({ lon: 6.04, lat: 44.97, accuracy: 7.6 }, map);
    expect(location).toMatchObject({ inside: true, ele: 2300, accuracy: 8 });
    expect(location.x).toBeCloseTo(40);
    expect(location.z).toBeCloseTo(30);
    expect(location.nearest).toEqual({ name: 'Plein Sud', distance: 50 });
  });

  test('reports no piste when the nearest one is far away', () => {
    expect(describeLocation({ lon: 6.9, lat: 45 }, map)).toMatchObject({ inside: true, nearest: null, accuracy: null });
  });

  test('flags positions outside the map', () => {
    expect(describeLocation({ lon: -3.7, lat: 40.4, accuracy: 20 }, map)).toMatchObject({
      inside: false,
      ele: null,
      nearest: null,
    });
  });
});

describe('location texts', () => {
  test('summarises altitude, piste and accuracy', () => {
    const text = locationText({ ele: 2310, accuracy: 8, nearest: { name: 'Plein Sud', distance: 40 } });
    expect(text).toBe('Estás a 2310 m · junto a Plein Sud (40 m) · ±8 m');
    expect(locationText({ ele: 1800, accuracy: null, nearest: null })).toBe('Estás a 1800 m');
  });

  test('explains geolocation errors', () => {
    expect(locationErrorText(1)).toMatch(/permiso/);
    expect(locationErrorText(3)).toMatch(/GPS/);
    expect(locationErrorText(2)).toMatch(/No se pudo/);
  });
});
