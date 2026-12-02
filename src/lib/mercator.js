// Web Mercator (EPSG:3857) helpers shared by the data scripts and the viewer.

const EARTH_RADIUS_M = 6378137;
const ORIGIN_SHIFT = Math.PI * EARTH_RADIUS_M;
const DEG = Math.PI / 180;

export function lonLatToMercator(lon, lat) {
  const x = lon * DEG * EARTH_RADIUS_M;
  const y = Math.log(Math.tan(Math.PI / 4 + (lat * DEG) / 2)) * EARTH_RADIUS_M;
  return [x, y];
}

export function mercatorToLonLat(x, y) {
  const lon = x / EARTH_RADIUS_M / DEG;
  const lat = (2 * Math.atan(Math.exp(y / EARTH_RADIUS_M)) - Math.PI / 2) / DEG;
  return [lon, lat];
}

/** Mercator bounds of an XYZ tile: { minX, minY, maxX, maxY }. */
export function tileBounds(x, y, z) {
  const size = (2 * ORIGIN_SHIFT) / 2 ** z;
  return {
    minX: -ORIGIN_SHIFT + x * size,
    maxX: -ORIGIN_SHIFT + (x + 1) * size,
    maxY: ORIGIN_SHIFT - y * size,
    minY: ORIGIN_SHIFT - (y + 1) * size,
  };
}

/** XYZ tile containing a lon/lat at zoom z. */
export function lonLatToTile(lon, lat, z) {
  const [mx, my] = lonLatToMercator(lon, lat);
  const size = (2 * ORIGIN_SHIFT) / 2 ** z;
  return [Math.floor((mx + ORIGIN_SHIFT) / size), Math.floor((ORIGIN_SHIFT - my) / size)];
}

/**
 * Local metric frame over a mercator extent: x east, z south, origin at the
 * extent centre. Mercator units are scaled by cos(lat) at the centre so that
 * distances are ground metres (error < 0.5 % across the 3 Vallées).
 */
export function createLocalFrame(extent) {
  const cx = (extent.minX + extent.maxX) / 2;
  const cy = (extent.minY + extent.maxY) / 2;
  const [, lat0] = mercatorToLonLat(cx, cy);
  const scale = Math.cos(lat0 * DEG);
  return {
    scale,
    width: (extent.maxX - extent.minX) * scale,
    depth: (extent.maxY - extent.minY) * scale,
    fromMercator: (mx, my) => [(mx - cx) * scale, (cy - my) * scale],
    fromLonLat(lon, lat) {
      const [mx, my] = lonLatToMercator(lon, lat);
      return [(mx - cx) * scale, (cy - my) * scale];
    },
    toLonLat: (x, z) => mercatorToLonLat(cx + x / scale, cy - z / scale),
  };
}
