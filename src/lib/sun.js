// Sun position and terrain shadows. Local frame: x east, y up, z south.

const DEG = Math.PI / 180;

// Representative days for each season, and the clock offset from UTC in France.
export const SUN_SEASONS = {
  winter: { dayOfYear: 32, utcOffset: 1, label: '1 de febrero' },
  summer: { dayOfYear: 196, utcOffset: 2, label: '15 de julio' },
};

/**
 * Unit vector pointing at the sun and its elevation in degrees.
 * Ignores the equation of time (up to ±16 min) and refraction.
 * @param {{dayOfYear: number, utcOffset: number, clockMinutes: number, lon: number, lat: number}} when
 */
export function sunDirection({ dayOfYear, utcOffset, clockMinutes, lon, lat }) {
  const declination = -23.44 * DEG * Math.cos(((2 * Math.PI) / 365) * (dayOfYear + 10));
  const solarHours = clockMinutes / 60 - utcOffset + lon / 15;
  const hourAngle = (solarHours - 12) * 15 * DEG;
  const phi = lat * DEG;
  const sinElevation =
    Math.sin(phi) * Math.sin(declination) + Math.cos(phi) * Math.cos(declination) * Math.cos(hourAngle);
  const elevation = Math.asin(sinElevation);
  // Azimuth measured clockwise from north.
  const azimuth =
    Math.atan2(Math.sin(hourAngle), Math.cos(hourAngle) * Math.sin(phi) - Math.tan(declination) * Math.cos(phi)) +
    Math.PI;
  const flat = Math.cos(elevation);
  return {
    elevationDeg: elevation / DEG,
    direction: [flat * Math.sin(azimuth), Math.sin(elevation), -flat * Math.cos(azimuth)],
  };
}

/**
 * Cast-shadow mask of the terrain: 255 where the sun reaches the ground, 0 in
 * shadow. One value every `stride` grid nodes, rows from north to south.
 * @param {{cols: number, rows: number, cellX: number, cellZ: number, node: Function}} heightmap
 * @param {number[]} direction unit vector towards the sun
 * @param {{stride?: number, maxHeight: number}} options maxHeight: highest point of the terrain
 * @returns {{width: number, height: number, data: Uint8Array}}
 */
export function computeShadowMask(heightmap, direction, { stride = 3, maxHeight }) {
  const width = Math.ceil(heightmap.cols / stride);
  const height = Math.ceil(heightmap.rows / stride);
  const data = new Uint8Array(width * height);
  const [dx, dy, dz] = direction;
  const flat = Math.hypot(dx, dz);
  if (dy <= 0) return { width, height, data };
  if (flat < 1e-6) return { width, height, data: data.fill(255) };

  // One step moves `stride` cells along the dominant axis.
  const scale = stride / Math.max(Math.abs(dx / heightmap.cellX), Math.abs(dz / heightmap.cellZ));
  const stepC = (dx / heightmap.cellX) * scale;
  const stepR = (dz / heightmap.cellZ) * scale;
  const stepH = dy * scale;
  const BIAS_M = 3;

  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      let c = Math.min(i * stride, heightmap.cols - 1);
      let r = Math.min(j * stride, heightmap.rows - 1);
      let h = heightmap.node(c, r) + BIAS_M;
      let lit = 255;
      for (;;) {
        c += stepC;
        r += stepR;
        h += stepH;
        if (h > maxHeight || c < 0 || r < 0 || c > heightmap.cols - 1 || r > heightmap.rows - 1) break;
        if (heightmap.node(Math.round(c), Math.round(r)) > h) {
          lit = 0;
          break;
        }
      }
      data[j * width + i] = lit;
    }
  }
  return { width, height, data };
}

/** Highest elevation of the grid, in metres. */
export function maxElevation(heightmap) {
  let max = -Infinity;
  for (let r = 0; r < heightmap.rows; r++) {
    for (let c = 0; c < heightmap.cols; c++) max = Math.max(max, heightmap.node(c, r));
  }
  return max;
}

/** 690 -> "11:30" */
export function formatClock(minutes) {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return `${h}:${String(m).padStart(2, '0')}`;
}
