// Geometry helpers that lay 2D map lines over the elevation grid.

/**
 * Lays a flat [x, z, x, z, ...] polyline on the terrain, adding intermediate
 * points every `step` metres so it follows the relief.
 * @returns {number[]} [x, y, z, ...]
 */
export function drapeLine(flat, heightmap, { step = 20, lift = 4 } = {}) {
  const out = [];
  const push = (x, z) => out.push(x, heightmap.sample(x, z) + lift, z);
  for (let i = 0; i + 3 < flat.length; i += 2) {
    const x0 = flat[i];
    const z0 = flat[i + 1];
    const x1 = flat[i + 2];
    const z1 = flat[i + 3];
    const parts = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / step));
    for (let k = i === 0 ? 0 : 1; k <= parts; k++) {
      const t = k / parts;
      push(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t);
    }
  }
  return out;
}

/**
 * A lift cable: straight between its two stations, but never closer than
 * `clearance` metres to the ground.
 * @returns {number[]} [x, y, z, ...]
 */
export function cableLine(flat, heightmap, { step = 40, clearance = 9 } = {}) {
  const ground = drapeLine(flat, heightmap, { step, lift: clearance });
  const count = ground.length / 3;
  if (count < 2) return ground;
  const yStart = ground[1];
  const yEnd = ground[ground.length - 2];
  let total = 0;
  const along = [0];
  for (let i = 1; i < count; i++) {
    total += Math.hypot(ground[i * 3] - ground[i * 3 - 3], ground[i * 3 + 2] - ground[i * 3 - 1]);
    along.push(total);
  }
  return ground.map((value, index) => {
    if (index % 3 !== 1) return value;
    const t = total === 0 ? 0 : along[(index - 1) / 3] / total;
    return Math.max(value, yStart + (yEnd - yStart) * t);
  });
}

/** Turns a polyline [x, y, z, ...] into segment pairs for LineSegments. */
export function toSegments(points) {
  const out = [];
  for (let i = 0; i + 5 < points.length; i += 3) {
    out.push(...points.slice(i, i + 6));
  }
  return out;
}

/**
 * True when the straight line between two 3D points clears the terrain.
 * The last `margin` metres before the target are ignored so points lying
 * on the ground count as visible.
 */
export function hasLineOfSight(heightmap, from, to, { step = 60, margin = 120 } = {}) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dz = to[2] - from[2];
  const distance = Math.hypot(dx, dy, dz);
  const reach = distance - margin;
  for (let d = step; d < reach; d += step) {
    const t = d / distance;
    const x = from[0] + dx * t;
    const z = from[2] + dz * t;
    if (heightmap.contains(x, z) && from[1] + dy * t < heightmap.sample(x, z)) return false;
  }
  return true;
}
