// Shared configuration for the data pipeline.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lonLatToTile, tileBounds } from '../src/lib/mercator.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const RAW_DIR = path.join(ROOT, 'raw');
export const DATA_DIR = path.join(ROOT, 'public', 'data');
export const ORTHO_DIR = path.join(DATA_DIR, 'ortho');
export const WEBCAMS_FILE = path.join(ROOT, 'scripts', 'webcams.json');

// Les 3 Vallées, from Brides-les-Bains (north) to Orelle (south).
export const AREA = { west: 6.462, east: 6.7, south: 45.2, north: 45.47 };

// Val Thorens + Orelle get sharper imagery.
export const DETAIL_AREA = { west: 6.53, east: 6.635, south: 45.215, north: 45.335 };

// Resort labels shown on the map.
export const RESORTS = [
  { name: 'Val Thorens', lon: 6.58, lat: 45.298 },
  { name: 'Les Menuires', lon: 6.538, lat: 45.324 },
  { name: 'Saint-Martin-de-Belleville', lon: 6.505, lat: 45.381 },
  { name: 'Méribel', lon: 6.566, lat: 45.397 },
  { name: 'Méribel-Mottaret', lon: 6.583, lat: 45.37 },
  { name: 'Brides-les-Bains', lon: 6.567, lat: 45.453 },
  { name: 'La Tania', lon: 6.594, lat: 45.432 },
  { name: 'Courchevel 1850', lon: 6.634, lat: 45.415 },
  { name: 'Courchevel Moriond', lon: 6.651, lat: 45.411 },
  { name: 'Courchevel Le Praz', lon: 6.626, lat: 45.437 },
  { name: 'Orelle', lon: 6.557, lat: 45.212 },
];

// The terrain is cut in chunks that match XYZ tiles at this zoom.
export const CHUNK_ZOOM = 13;
export const CELLS_PER_CHUNK = 128;
export const BASE_ORTHO_ZOOM = 14; // 512 px per chunk, ~6.7 m/px
export const DETAIL_ORTHO_ZOOM = 15; // 1024 px per chunk, ~3.4 m/px

export const USER_AGENT = 'valtho-3d-map/0.1 (personal ski map project)';

function tileRange(area, zoom) {
  const [x0, y0] = lonLatToTile(area.west, area.north, zoom);
  const [x1, y1] = lonLatToTile(area.east, area.south, zoom);
  return { x0, y0, x1, y1 };
}

export function chunkGrid() {
  const range = tileRange(AREA, CHUNK_ZOOM);
  const detail = tileRange(DETAIL_AREA, CHUNK_ZOOM);
  const nx = range.x1 - range.x0 + 1;
  const ny = range.y1 - range.y0 + 1;
  const nw = tileBounds(range.x0, range.y0, CHUNK_ZOOM);
  const se = tileBounds(range.x1, range.y1, CHUNK_ZOOM);
  const chunks = [];
  for (let cy = 0; cy < ny; cy++) {
    for (let cx = 0; cx < nx; cx++) {
      const tx = range.x0 + cx;
      const ty = range.y0 + cy;
      const isDetail = tx >= detail.x0 && tx <= detail.x1 && ty >= detail.y0 && ty <= detail.y1;
      chunks.push({ cx, cy, tx, ty, detail: isDetail });
    }
  }
  return {
    zoom: CHUNK_ZOOM,
    nx,
    ny,
    cols: nx * CELLS_PER_CHUNK + 1,
    rows: ny * CELLS_PER_CHUNK + 1,
    extent: { minX: nw.minX, maxX: se.maxX, minY: se.minY, maxY: nw.maxY },
    chunks,
  };
}

const isRetryable = (status) => status === 429 || status >= 500;

/**
 * fetch with a timeout that retries network errors, 429 and 5xx. The body is
 * read by `read` inside the retry loop, so a dropped download is retried too.
 * @template T
 * @param {string} url
 * @param {(res: Response) => Promise<T>} read
 * @param {RequestInit} [options]
 * @returns {Promise<T>}
 */
export async function fetchWithRetry(url, read, options = {}, attempts = 4) {
  let lastError;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, {
        ...options,
        headers: { 'User-Agent': USER_AGENT, ...options.headers },
        signal: AbortSignal.timeout(180_000),
      });
      if (res.ok) return await read(res);
      lastError = new Error(`HTTP ${res.status} for ${url}`);
      if (!isRetryable(res.status)) break;
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 3000 * 2 ** i));
  }
  throw new Error(`Request failed: ${url}`, { cause: lastError });
}
