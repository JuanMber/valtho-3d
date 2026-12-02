// Pure helpers for places to eat taken from OpenStreetMap.

const FOOD_KINDS = {
  restaurant: 'restaurant',
  fast_food: 'snack',
  cafe: 'cafe',
  bar: 'bar',
};

/** @returns {string|null} 'hut' | 'restaurant' | 'snack' | 'cafe' | 'bar', or null. */
export function foodKindOf(tags) {
  if (tags.tourism === 'alpine_hut') return 'hut';
  return Object.hasOwn(FOOD_KINDS, tags.amenity ?? '') ? FOOD_KINDS[tags.amenity] : null;
}

/** Only plain http(s) links are kept; anything else from OSM is dropped. */
export function safeWebsite(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

/** Centre of an OSM element: the node itself, or the middle of its bounds. */
export function elementCentre(element) {
  if (Number.isFinite(element.lon) && Number.isFinite(element.lat)) return [element.lon, element.lat];
  const b = element.bounds;
  if (!b) return null;
  return [(b.minlon + b.maxlon) / 2, (b.minlat + b.maxlat) / 2];
}

/**
 * Nearest piste to a point, measured to the piste vertices.
 * @param {number} x
 * @param {number} z
 * @param {Array<{name: string|null, lines: number[][]}>} pistes lines are flat [x, z, ...]
 * @returns {{piste: object|null, distance: number}}
 */
export function nearestPiste(x, z, pistes) {
  let best = null;
  let bestDistance = Infinity;
  for (const piste of pistes) {
    for (const line of piste.lines) {
      for (let i = 0; i + 1 < line.length; i += 2) {
        const distance = Math.hypot(line[i] - x, line[i + 1] - z);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = piste;
        }
      }
    }
  }
  return { piste: best, distance: bestDistance };
}

/** "french;pizza" -> "french, pizza" with underscores removed. */
export function formatCuisine(value) {
  if (!value) return null;
  return value
    .split(';')
    .map((part) => part.trim().replaceAll('_', ' '))
    .filter(Boolean)
    .join(', ');
}
