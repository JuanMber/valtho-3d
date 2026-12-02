// Downloads the resort bulletins (open-piste) into public/data/live.json.
// The service only answers browsers on localhost, so the published site cannot call it directly:
// the Pages workflow runs this on a schedule and ships the result with the site.
import fs from 'node:fs/promises';
import path from 'node:path';
import { LIVE_RESORTS } from '../src/site.js';

const BULLETIN_URL = 'https://open-piste.raed.dev/resorts/';
const OUT_FILE = path.join('public', 'data', 'live.json');
const TIMEOUT_MS = 20000;

const pick = (entry, fields) => Object.fromEntries(fields.map((field) => [field, entry?.[field] ?? null]));
const ENTRY_FIELDS = ['name', 'status', 'opening_time', 'closing_time'];

/** Keeps only what the app reads, so the file stays small. */
function trim(detail) {
  return {
    lifts_updated_at: detail.lifts_updated_at ?? null,
    weather: detail.weather ?? null,
    lifts: (Array.isArray(detail.lifts) ? detail.lifts : []).map((lift) => pick(lift, ENTRY_FIELDS)),
    pistes: (Array.isArray(detail.pistes) ? detail.pistes : []).map((piste) =>
      pick(piste, [...ENTRY_FIELDS, 'activity_type']),
    ),
  };
}

async function fetchBulletin(slug) {
  const response = await fetch(BULLETIN_URL + slug, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${slug}: HTTP ${response.status}`);
  return trim(await response.json());
}

const results = await Promise.allSettled(LIVE_RESORTS.map((resort) => fetchBulletin(resort.slug)));
const loaded = LIVE_RESORTS.map((resort, index) => [resort.slug, results[index]]).filter(
  ([, result]) => result.status === 'fulfilled',
);
for (const result of results) if (result.status === 'rejected') console.warn(`Aviso: ${result.reason.message}`);

if (LIVE_RESORTS.length > 0 && loaded.length === 0) {
  console.error('No se pudo descargar ningún parte.');
  process.exit(1);
}

const resorts = Object.fromEntries(loaded.map(([slug, result]) => [slug, result.value]));
await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
await fs.writeFile(OUT_FILE, JSON.stringify({ fetchedAt: new Date().toISOString(), resorts }));
console.info(`Partes guardados: ${loaded.length} de ${LIVE_RESORTS.length} → ${OUT_FILE}`);
