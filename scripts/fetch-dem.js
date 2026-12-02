// Downloads the elevation grid (IGN France RGE ALTI via Géoplateforme WMS)
// and stores it as Uint16 decimetres, one sample per terrain node.
import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR, chunkGrid, fetchWithRetry } from './config.js';
import { DEM_UNITS_PER_METRE } from '../src/lib/heightmap.js';

const WMS = 'https://data.geopf.fr/wms-r';
const LAYER = 'ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES';
const STRIP_ROWS = 256;
const MIN_VALID_M = -100;

async function fetchStrip(grid, rowStart, rowCount) {
  const { extent, cols, rows } = grid;
  const cellX = (extent.maxX - extent.minX) / (cols - 1);
  const cellY = (extent.maxY - extent.minY) / (rows - 1);
  // WMS pixels are areas: pad half a cell so pixel centres land on grid nodes.
  const minX = extent.minX - cellX / 2;
  const maxX = extent.maxX + cellX / 2;
  const maxY = extent.maxY - rowStart * cellY + cellY / 2;
  const minY = maxY - rowCount * cellY;
  const params = new URLSearchParams({
    SERVICE: 'WMS',
    VERSION: '1.3.0',
    REQUEST: 'GetMap',
    LAYERS: LAYER,
    STYLES: '',
    FORMAT: 'image/x-bil;bits=32',
    CRS: 'EPSG:3857',
    BBOX: [minX, minY, maxX, maxY].join(','),
    WIDTH: String(cols),
    HEIGHT: String(rowCount),
  });
  const buffer = Buffer.from(await fetchWithRetry(`${WMS}?${params}`, (res) => res.arrayBuffer()));
  if (buffer.length !== cols * rowCount * 4) {
    throw new Error(`DEM strip at row ${rowStart}: unexpected size ${buffer.length}`);
  }
  return new Float32Array(buffer.buffer, buffer.byteOffset, cols * rowCount);
}

async function main() {
  const grid = chunkGrid();
  const out = new Uint16Array(grid.cols * grid.rows);
  let min = Infinity;
  let max = -Infinity;
  let invalid = 0;
  for (let row = 0; row < grid.rows; row += STRIP_ROWS) {
    const count = Math.min(STRIP_ROWS, grid.rows - row);
    const strip = await fetchStrip(grid, row, count);
    for (let i = 0; i < strip.length; i++) {
      let h = strip[i];
      if (!Number.isFinite(h) || h < MIN_VALID_M) {
        invalid++;
        h = 0;
      }
      min = Math.min(min, h);
      max = Math.max(max, h);
      out[row * grid.cols + i] = Math.round(Math.max(0, h) * DEM_UNITS_PER_METRE);
    }
    console.log(`DEM rows ${row}-${row + count - 1} of ${grid.rows}`);
  }
  if (invalid > 0) console.warn(`DEM: ${invalid} samples without data were set to 0 m`);
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(path.join(DATA_DIR, 'dem.bin'), Buffer.from(out.buffer));
  console.log(`DEM ${grid.cols}x${grid.rows}, ${min.toFixed(0)}-${max.toFixed(0)} m`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
