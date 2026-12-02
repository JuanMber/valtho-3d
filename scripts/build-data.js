// Turns the raw OSM download into the compact map.json used by the viewer.
import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR, RAW_DIR, RESORTS, WEBCAMS_FILE, chunkGrid } from './config.js';
import { createLocalFrame } from '../src/lib/mercator.js';
import { createHeightmap } from '../src/lib/heightmap.js';
import {
  liftTypeOf,
  buildPistes,
  difficultyOf,
  isClosed,
  isInDomain,
  lineStats,
  zoneOf,
} from '../src/lib/pistes.js';
import { elementCentre, foodKindOf, formatCuisine, nearestPiste, safeWebsite } from '../src/lib/food.js';

const MAX_PEAKS = 28;
const PEAK_MIN_SPACING_M = 1400;
const PEAK_MIN_ELEVATION_M = 2200;
const MIN_LIFT_LENGTH_M = 40;
const FOOD_MAX_DISTANCE_TO_PISTE_M = 120;

const round = (points) => points.map(([x, z]) => [Math.round(x), Math.round(z)]);
const flatten = (points) => points.flat();

function parseDuration(value) {
  if (!value) return null;
  // Lift rides here are tagged "mm" or "mm:ss" ("04:06" is four minutes).
  const parts = value.split(':').map(Number);
  if (parts.some(Number.isNaN) || parts.length > 2) return null;
  const [minutes, seconds = 0] = parts;
  return Math.max(1, Math.round(minutes + seconds / 60));
}

function pickPeaks(peaks) {
  const sorted = [...peaks].sort((a, b) => b.ele - a.ele);
  const picked = [];
  for (const peak of sorted) {
    if (picked.length >= MAX_PEAKS) break;
    const tooClose = picked.some((p) => Math.hypot(p.x - peak.x, p.z - peak.z) < PEAK_MIN_SPACING_M);
    if (!tooClose) picked.push(peak);
  }
  return picked;
}

/** Places to eat that sit next to a piste, with their nearest named piste. */
function buildFood(elements, pistes, { frame, elevationAt, zoneAt }) {
  const named = pistes.filter((piste) => piste.name);
  const seen = new Set();
  const food = [];
  for (const el of elements) {
    const tags = el.tags ?? {};
    const kind = foodKindOf(tags);
    const centre = elementCentre(el);
    const name = tags.name?.trim();
    if (!kind || !centre || !name) continue;
    const [x, z] = frame.fromLonLat(...centre).map(Math.round);
    const { piste, distance } = nearestPiste(x, z, named);
    const key = `${name}|${Math.round(x / 50)}|${Math.round(z / 50)}`;
    if (distance > FOOD_MAX_DISTANCE_TO_PISTE_M || seen.has(key)) continue;
    seen.add(key);
    food.push({
      name,
      kind,
      zone: zoneAt(x, z),
      ele: Math.round(elevationAt(x, z)),
      cuisine: formatCuisine(tags.cuisine),
      website: safeWebsite(tags.website ?? tags['contact:website']),
      piste: piste.name,
      x,
      z,
    });
  }
  return food;
}

/** Curated webcams (scripts/webcams.json), validated and placed in the local frame. */
function buildCams(entries, { frame, zoneAt }) {
  if (!Array.isArray(entries)) throw new Error('webcams.json must be an array');
  return entries.map((entry, id) => {
    const page = safeWebsite(entry.page);
    const hasPosition = Number.isFinite(entry.lon) && Number.isFinite(entry.lat);
    if (typeof entry.name !== 'string' || !page || !hasPosition) {
      throw new Error(`webcams.json: entry ${id} needs name, page (http/https) and lon/lat`);
    }
    const [x, z] = frame.fromLonLat(entry.lon, entry.lat).map(Math.round);
    const image = safeWebsite(entry.image);
    return {
      id,
      name: entry.name,
      zone: zoneAt(x, z),
      ele: Number.isFinite(entry.ele) ? entry.ele : null,
      website: page,
      // Only https stills can be shown inside an https page.
      image: image?.startsWith('https:') ? image : null,
      x,
      z,
    };
  });
}

async function main() {
  const grid = chunkGrid();
  const frame = createLocalFrame(grid.extent);
  const dem = await fs.readFile(path.join(DATA_DIR, 'dem.bin'));
  const heightmap = createHeightmap({
    cols: grid.cols,
    rows: grid.rows,
    width: frame.width,
    depth: frame.depth,
    data: new Uint16Array(dem.buffer.slice(dem.byteOffset, dem.byteOffset + dem.length)),
  });
  const osm = JSON.parse(await fs.readFile(path.join(RAW_DIR, 'osm.json'), 'utf8'));
  const elevationAt = heightmap.sample;
  const zoneAt = (x, z) => zoneOf(...frame.toLonLat(x, z));
  const keep = (x, z) => isInDomain(...frame.toLonLat(x, z));
  const toLocal = (geometry) => round(geometry.map(({ lon, lat }) => frame.fromLonLat(lon, lat)));

  const pisteWays = [];
  let skippedAreas = 0;
  const lifts = [];
  const peaks = [];

  for (const el of osm.elements) {
    const tags = el.tags ?? {};
    if (el.type === 'way' && tags['piste:type'] === 'downhill') {
      const points = toLocal(el.geometry);
      const diff = difficultyOf(tags);
      if (isClosed(points) || tags.area === 'yes') {
        skippedAreas++;
      } else if (diff && points.length >= 2) {
        pisteWays.push({
          name: (tags.name ?? tags['piste:name'] ?? '').trim() || null,
          diff,
          ref: tags.ref ?? tags['piste:ref'] ?? null,
          points,
        });
      }
    } else if (el.type === 'way' && liftTypeOf(tags.aerialway)) {
      const points = toLocal(el.geometry);
      const stats = lineStats([points], elevationAt);
      if (stats.len < MIN_LIFT_LENGTH_M) continue;
      const mid = points[Math.floor(points.length / 2)];
      if (!keep(mid[0], mid[1])) continue;
      lifts.push({
        name: tags.name?.trim() || null,
        type: liftTypeOf(tags.aerialway),
        ref: tags.ref ?? null,
        zone: zoneAt(mid[0], mid[1]),
        seats: Number(tags['aerialway:occupancy']) || null,
        perHour: Number(tags['aerialway:capacity']) || null,
        minutes: parseDuration(tags['aerialway:duration']),
        ...stats,
        line: flatten(points),
      });
    } else if (el.type === 'node' && tags.natural === 'peak') {
      const [x, z] = frame.fromLonLat(el.lon, el.lat);
      const ele = Math.round(Number.parseFloat(tags.ele) || elevationAt(x, z));
      if (ele >= PEAK_MIN_ELEVATION_M) peaks.push({ name: tags.name, ele, x: Math.round(x), z: Math.round(z) });
    }
  }
  const places = RESORTS.map(({ name, lon, lat }) => {
    const [x, z] = frame.fromLonLat(lon, lat);
    return { name, x: Math.round(x), z: Math.round(z) };
  });

  const byName = (a, b) => (a.name ?? '￿').localeCompare(b.name ?? '￿', 'fr');
  const pistes = buildPistes(pisteWays, { elevationAt, zoneAt, keep })
    .sort(byName)
    .map((piste, id) => ({ id, ...piste, lines: piste.lines.map(flatten) }));
  const sortedLifts = lifts.sort(byName).map((lift, id) => ({ id, ...lift }));
  const food = buildFood(osm.elements, pistes, { frame, elevationAt, zoneAt })
    .sort(byName)
    .map((item, id) => ({ id, ...item }));

  const cams = buildCams(JSON.parse(await fs.readFile(WEBCAMS_FILE, 'utf8')), { frame, zoneAt });

  const map = {
    meta: {
      generated: new Date().toISOString().slice(0, 10),
      extent: grid.extent,
      cols: grid.cols,
      rows: grid.rows,
      nx: grid.nx,
      ny: grid.ny,
      detailChunks: grid.chunks.filter((c) => c.detail).map((c) => `${c.cx}_${c.cy}`),
    },
    pistes,
    lifts: sortedLifts,
    food,
    cams,
    peaks: pickPeaks(peaks),
    places,
  };
  await fs.writeFile(path.join(DATA_DIR, 'map.json'), JSON.stringify(map));

  const named = pistes.filter((p) => p.name);
  const km = (list) => (list.reduce((sum, p) => sum + p.len, 0) / 1000).toFixed(0);
  console.log(`pistes: ${pistes.length} (${named.length} named, ${km(named)} km; all ${km(pistes)} km)`);
  console.log(`piste areas skipped: ${skippedAreas}`);
  console.log(`food: ${food.length}, webcams: ${cams.length}`);
  console.log(`lifts: ${sortedLifts.length}, peaks: ${map.peaks.length}, places: ${places.length}`);
  for (const zone of new Set(pistes.map((p) => p.zone))) {
    console.log(`  ${zone}: ${named.filter((p) => p.zone === zone).length} named pistes`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
