// Pure helpers for showing the user's GPS position on the map.
import { nearestPiste } from './food.js';

const NEAR_PISTE_MAX_M = 300;

/**
 * Places a GPS fix in the local frame and finds the nearest named piste.
 * @param {{lon: number, lat: number, accuracy?: number}} fix
 * @param {{frame: object, heightmap: object, pistes: object[]}} map
 */
export function describeLocation(fix, { frame, heightmap, pistes }) {
  const [x, z] = frame.fromLonLat(fix.lon, fix.lat);
  const inside = heightmap.contains(x, z);
  const named = pistes.filter((piste) => piste.name);
  const { piste, distance } = inside ? nearestPiste(x, z, named) : { piste: null, distance: Infinity };
  return {
    x,
    z,
    inside,
    ele: inside ? Math.round(heightmap.sample(x, z)) : null,
    accuracy: Number.isFinite(fix.accuracy) ? Math.round(fix.accuracy) : null,
    nearest: piste && distance <= NEAR_PISTE_MAX_M ? { name: piste.name, distance: Math.round(distance) } : null,
  };
}

/** One-line summary: "Estás a 2310 m · junto a Plein Sud (40 m) · ±8 m". */
export function locationText(location) {
  const parts = [`Estás a ${location.ele} m`];
  if (location.nearest) parts.push(`junto a ${location.nearest.name} (${location.nearest.distance} m)`);
  if (location.accuracy !== null) parts.push(`±${location.accuracy} m`);
  return parts.join(' · ');
}

// GeolocationPositionError codes
const PERMISSION_DENIED = 1;
const TIMEOUT = 3;

/** User-facing message for a geolocation failure. */
export function locationErrorText(code) {
  if (code === PERMISSION_DENIED) return 'Sin permiso de ubicación. Actívalo en los ajustes del navegador.';
  if (code === TIMEOUT) return 'El GPS tarda demasiado en responder. Prueba al aire libre.';
  return 'No se pudo obtener tu ubicación.';
}
