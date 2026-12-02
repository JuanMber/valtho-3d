// Regular elevation grid in the local frame. Node (0,0) is the north-west
// corner; columns grow east (+x), rows grow south (+z).

export const DEM_UNITS_PER_METRE = 10; // stored as Uint16 decimetres

export function createHeightmap({ cols, rows, width, depth, data }) {
  if (data.length !== cols * rows) {
    throw new Error(`Heightmap: expected ${cols * rows} samples, got ${data.length}`);
  }
  const cellX = width / (cols - 1);
  const cellZ = depth / (rows - 1);
  const halfW = width / 2;
  const halfD = depth / 2;

  const node = (c, r) => data[r * cols + c] / DEM_UNITS_PER_METRE;

  /** Bilinear elevation in metres; coordinates are clamped to the grid. */
  function sample(x, z) {
    const fx = Math.min(Math.max((x + halfW) / cellX, 0), cols - 1);
    const fz = Math.min(Math.max((z + halfD) / cellZ, 0), rows - 1);
    const c0 = Math.min(Math.floor(fx), cols - 2);
    const r0 = Math.min(Math.floor(fz), rows - 2);
    const tx = fx - c0;
    const tz = fz - r0;
    const top = node(c0, r0) * (1 - tx) + node(c0 + 1, r0) * tx;
    const bottom = node(c0, r0 + 1) * (1 - tx) + node(c0 + 1, r0 + 1) * tx;
    return top * (1 - tz) + bottom * tz;
  }

  /** Unit surface normal at a grid node (central differences). */
  function normalAt(c, r) {
    const cl = Math.max(c - 1, 0);
    const cr = Math.min(c + 1, cols - 1);
    const ru = Math.max(r - 1, 0);
    const rd = Math.min(r + 1, rows - 1);
    const dx = (node(cr, r) - node(cl, r)) / ((cr - cl) * cellX);
    const dz = (node(c, rd) - node(c, ru)) / ((rd - ru) * cellZ);
    const len = Math.hypot(dx, 1, dz);
    return [-dx / len, 1 / len, -dz / len];
  }

  const contains = (x, z) => Math.abs(x) <= halfW && Math.abs(z) <= halfD;

  return { cols, rows, width, depth, cellX, cellZ, node, sample, normalAt, contains };
}
