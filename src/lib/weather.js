// Pure helpers for the Open-Meteo forecast: request URL, response parsing and labels.

const ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
const CURRENT = 'temperature_2m,apparent_temperature,wind_speed_10m,wind_gusts_10m,weather_code';
const DAILY = 'weather_code,temperature_2m_max,temperature_2m_min,snowfall_sum';
const FORECAST_DAYS = 3;

// WMO weather codes, grouped. Each entry: [highest code of the group, text, icon].
const WMO = [
  [0, 'Despejado', '☀️'],
  [1, 'Poco nuboso', '🌤️'],
  [2, 'Intervalos nubosos', '⛅'],
  [3, 'Cubierto', '☁️'],
  [48, 'Niebla', '🌫️'],
  [57, 'Llovizna', '🌦️'],
  [67, 'Lluvia', '🌧️'],
  [77, 'Nieve', '❄️'],
  [82, 'Chubascos', '🌧️'],
  [86, 'Chubascos de nieve', '🌨️'],
  [99, 'Tormenta', '⛈️'],
];

/** @param {number} code WMO weather code */
export function weatherLabel(code) {
  const group = Number.isFinite(code) ? WMO.find(([max]) => code <= max) : null;
  return group ? { text: group[1], icon: group[2] } : { text: 'Sin dato', icon: '·' };
}

/** @param {Array<{lon: number, lat: number, ele: number}>} sites */
export function weatherUrl(sites) {
  const params = new URLSearchParams({
    latitude: sites.map((site) => site.lat).join(','),
    longitude: sites.map((site) => site.lon).join(','),
    elevation: sites.map((site) => site.ele).join(','),
    current: CURRENT,
    daily: DAILY,
    forecast_days: String(FORECAST_DAYS),
    timezone: 'auto',
  });
  return `${ENDPOINT}?${params}`;
}

const numberOr = (value, fallback = null) => (Number.isFinite(value) ? value : fallback);

function parseDays(daily) {
  const dates = Array.isArray(daily?.time) ? daily.time : [];
  return dates.map((date, index) => ({
    date: String(date),
    code: numberOr(daily.weather_code?.[index]),
    max: numberOr(daily.temperature_2m_max?.[index]),
    min: numberOr(daily.temperature_2m_min?.[index]),
    snow: numberOr(daily.snowfall_sum?.[index], 0),
  }));
}

/**
 * One forecast per site, in the order of `sites`. Sites without usable data are dropped.
 * @param {unknown} json Open-Meteo response: an object for one site, an array for several
 */
export function parseWeather(json, sites) {
  const blocks = Array.isArray(json) ? json : [json];
  return sites
    .map((site, index) => {
      const current = blocks[index]?.current;
      if (!current || !Number.isFinite(current.temperature_2m)) return null;
      return {
        id: site.id,
        name: site.name,
        ele: site.ele,
        now: {
          temp: current.temperature_2m,
          feels: numberOr(current.apparent_temperature),
          wind: numberOr(current.wind_speed_10m),
          gusts: numberOr(current.wind_gusts_10m),
          code: numberOr(current.weather_code),
        },
        days: parseDays(blocks[index].daily),
      };
    })
    .filter(Boolean);
}

/** "−3°" with a real minus sign. */
export const formatTemp = (value) => (Number.isFinite(value) ? `${Math.round(value)}°`.replace('-', '−') : '–');

/** "hoy", "mañana" or the short weekday of an ISO date, by position in the forecast. */
export function dayLabel(isoDate, index) {
  if (index === 0) return 'Hoy';
  if (index === 1) return 'Mañana';
  const date = new Date(`${isoDate}T12:00:00`);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('es-ES', { weekday: 'short' });
}
