// Downloads pistes, lifts, peaks, places and restaurants from OpenStreetMap.
import fs from 'node:fs/promises';
import path from 'node:path';
import { AREA, RAW_DIR, fetchWithRetry } from './config.js';

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

const bbox = `${AREA.south},${AREA.west},${AREA.north},${AREA.east}`;
const QUERY = `
[out:json][timeout:180];
(
  way["piste:type"="downhill"](${bbox});
  way["aerialway"](${bbox});
  node["natural"="peak"]["name"](${bbox});
  node["place"~"^(town|village|hamlet)$"]["name"](${bbox});
  nwr["amenity"~"^(restaurant|cafe|bar|fast_food)$"]["name"](${bbox});
  nwr["tourism"="alpine_hut"]["name"](${bbox});
);
out tags geom;
`;

async function main() {
  let lastError;
  for (const endpoint of ENDPOINTS) {
    try {
      const json = await fetchWithRetry(
        endpoint,
        (res) => res.json(),
        { method: 'POST', body: new URLSearchParams({ data: QUERY }) },
        2,
      );
      // Overpass answers 200 with a "remark" when the query timed out or ran out of memory.
      if (json.remark) throw new Error(`Overpass: ${json.remark}`);
      if (!Array.isArray(json.elements) || json.elements.length === 0) {
        throw new Error(`Empty Overpass response from ${endpoint}`);
      }
      await fs.mkdir(RAW_DIR, { recursive: true });
      await fs.writeFile(path.join(RAW_DIR, 'osm.json'), JSON.stringify(json));
      console.log(`OSM: ${json.elements.length} elements from ${endpoint}`);
      return;
    } catch (error) {
      lastError = error;
      console.warn(`Overpass endpoint failed: ${endpoint}: ${error.message}`);
    }
  }
  throw lastError;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
