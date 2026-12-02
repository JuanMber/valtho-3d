// Live-data settings of this resort. Station-specific: never copy values to the sister app.

/**
 * Resort bulletins (open-piste slugs) and the map zones each one covers.
 * `counted: false` keeps a bulletin out of the totals when another one already includes it.
 */
export const LIVE_RESORTS = [
  { slug: 'val-thorens', zones: ['Val Thorens', 'Orelle'], counted: true },
  { slug: 'orelle', zones: ['Orelle', 'Val Thorens'], counted: false },
  { slug: 'les-menuires', zones: ['Les Menuires', 'Saint-Martin'], counted: true },
  { slug: 'meribel-alpina', zones: ['Méribel'], counted: true },
  { slug: 'meribel-mottaret', zones: ['Méribel'], counted: true },
  { slug: 'courchevel', zones: ['Courchevel'], counted: true },
];

/** Points with a weather forecast. The first one feeds the summary pill. */
export const WEATHER_SITES = [
  { id: 'val-thorens', name: 'Val Thorens', lon: 6.58, lat: 45.298, ele: 2300 },
  { id: 'cime-caron', name: 'Cime Caron', lon: 6.566, lat: 45.264, ele: 3200 },
  { id: 'les-menuires', name: 'Les Menuires', lon: 6.538, lat: 45.324, ele: 1850 },
  { id: 'meribel', name: 'Méribel', lon: 6.566, lat: 45.397, ele: 1450 },
  { id: 'courchevel', name: 'Courchevel 1850', lon: 6.634, lat: 45.415, ele: 1850 },
];
