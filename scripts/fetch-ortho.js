// Downloads IGN France orthophoto tiles and stitches one JPEG per terrain chunk.
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {
  BASE_ORTHO_ZOOM,
  CHUNK_ZOOM,
  DETAIL_ORTHO_ZOOM,
  ORTHO_DIR,
  chunkGrid,
  fetchWithRetry,
} from './config.js';

const WMTS = 'https://data.geopf.fr/wmts';
const TILE_SIZE = 256;
const CONCURRENCY = 6;
const JPEG_QUALITY = 82;

function tileUrl(z, x, y) {
  const params = new URLSearchParams({
    SERVICE: 'WMTS',
    REQUEST: 'GetTile',
    VERSION: '1.0.0',
    LAYER: 'ORTHOIMAGERY.ORTHOPHOTOS',
    STYLE: 'normal',
    FORMAT: 'image/jpeg',
    TILEMATRIXSET: 'PM',
    TILEMATRIX: String(z),
    TILEROW: String(y),
    TILECOL: String(x),
  });
  return `${WMTS}?${params}`;
}

async function buildChunk(chunk) {
  const zoom = chunk.detail ? DETAIL_ORTHO_ZOOM : BASE_ORTHO_ZOOM;
  const file = path.join(ORTHO_DIR, `${chunk.cx}_${chunk.cy}.jpg`);
  try {
    await fs.access(file);
    return 'cached';
  } catch {
    // not downloaded yet
  }
  const partial = `${file}.part`;
  const span = 2 ** (zoom - CHUNK_ZOOM);
  const composites = [];
  for (let dy = 0; dy < span; dy++) {
    for (let dx = 0; dx < span; dx++) {
      const url = tileUrl(zoom, chunk.tx * span + dx, chunk.ty * span + dy);
      composites.push({
        input: Buffer.from(await fetchWithRetry(url, (res) => res.arrayBuffer())),
        left: dx * TILE_SIZE,
        top: dy * TILE_SIZE,
      });
    }
  }
  const size = span * TILE_SIZE;
  await sharp({ create: { width: size, height: size, channels: 3, background: '#808080' } })
    .composite(composites)
    .jpeg({ quality: JPEG_QUALITY, mozjpeg: true })
    .toFile(partial);
  // Rename only when complete, so an interrupted run never leaves a broken tile cached.
  await fs.rename(partial, file);
  return 'downloaded';
}

async function main() {
  await fs.mkdir(ORTHO_DIR, { recursive: true });
  const queue = [...chunkGrid().chunks];
  const total = queue.length;
  let done = 0;
  async function worker() {
    for (let chunk = queue.shift(); chunk; chunk = queue.shift()) {
      const status = await buildChunk(chunk);
      done++;
      console.log(`ortho ${done}/${total} chunk ${chunk.cx}_${chunk.cy} ${status}`);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
