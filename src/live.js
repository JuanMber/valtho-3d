// Fetches resort bulletins and weather, and keeps them fresh while the app is open.
import { parseWeather, weatherUrl } from './lib/weather.js';

const BULLETIN_URL = 'https://open-piste.raed.dev/resorts/';
const PUBLISHED_FILE = 'data/live.json';
const REFRESH_MS = 10 * 60 * 1000;
const RESUME_MIN_MS = 3 * 60 * 1000;
const TIMEOUT_MS = 15000;

async function fetchJson(url, cache = 'default') {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), referrerPolicy: 'no-referrer', cache });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/**
 * Bulletins shipped with the site (scripts/fetch-live.js, refreshed by the Pages workflow).
 * The service refuses browsers outside localhost, so this is the source on the published site;
 * in local development the file does not exist and the service is asked directly instead.
 */
async function loadPublished(resorts) {
  const file = await fetchJson(new URL(PUBLISHED_FILE, document.baseURI), 'no-cache');
  if (!file?.resorts || typeof file.resorts !== 'object') throw new Error('live.json sin partes');
  return resorts.map((resort) => ({ status: 'fulfilled', value: file.resorts[resort.slug] ?? null }));
}

/**
 * Latest bulletin of each resort. One that fails to load keeps its previous copy from `known`
 * (its age is judged later), so a network blip never turns closed pistes back to open.
 */
async function loadBulletins(resorts, known) {
  const results = await loadPublished(resorts).catch(() =>
    Promise.allSettled(resorts.map((resort) => fetchJson(BULLETIN_URL + resort.slug))),
  );
  return resorts
    .map((resort, index) => {
      const loaded = results[index].status === 'fulfilled' ? results[index].value : null;
      return { ...resort, detail: loaded && typeof loaded === 'object' ? loaded : (known.get(resort.slug) ?? null) };
    })
    .filter((bulletin) => bulletin.detail);
}

/**
 * @param {object} options
 * @param {Array<{slug: string, zones: string[], counted: boolean}>} options.resorts
 * @param {object[]} options.sites weather points
 * @param {(bulletins: object[]) => void} options.onBulletins latest known bulletins (may be empty)
 * @param {(weather: object[]|null) => void} options.onWeather null when this attempt gave no forecast
 */
export function createLiveFeed({ resorts, sites, onBulletins, onWeather }) {
  let lastRun = 0;
  let timer = 0;
  let known = new Map();

  async function refreshWeather() {
    if (sites.length === 0) return;
    // A failed or empty answer is reported as null: the app keeps the forecast it already had.
    const parsed = await fetchJson(weatherUrl(sites)).then(
      (json) => parseWeather(json, sites),
      () => [],
    );
    onWeather(parsed.length > 0 ? parsed : null);
  }

  async function refreshBulletins() {
    if (resorts.length === 0) return;
    const bulletins = await loadBulletins(resorts, known);
    known = new Map(bulletins.map((bulletin) => [bulletin.slug, bulletin.detail]));
    onBulletins(bulletins);
  }

  function refresh() {
    lastRun = Date.now();
    // Errors thrown by the callbacks are surfaced to the console, never swallowed.
    for (const task of [refreshBulletins(), refreshWeather()]) task.catch((error) => globalThis.reportError(error));
  }

  function onVisible() {
    if (document.visibilityState === 'visible' && Date.now() - lastRun > RESUME_MIN_MS) refresh();
  }

  return {
    start() {
      refresh();
      timer = setInterval(() => document.visibilityState === 'visible' && refresh(), REFRESH_MS);
      document.addEventListener('visibilitychange', onVisible);
    },
    stop() {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    },
  };
}
