// Pure helpers that turn resort bulletins (open-piste) into a status per piste and lift.

const MAX_AGE_MS = 30 * 60 * 60 * 1000;
const NEAR_CAM_MAX_M = 1200;

// Bulletin status → the four states the app shows.
const RAW_STATUS = {
  open: 'open',
  scheduled: 'scheduled',
  delayed: 'scheduled',
  on_hold: 'hold',
  closed: 'closed',
  out_of_period: 'closed',
};
const RANK = ['closed', 'hold', 'scheduled', 'open'];
const LABELS = {
  open: ['Abierta', 'Abierto'],
  scheduled: ['Prevista', 'Previsto'],
  hold: ['En espera', 'En espera'],
  closed: ['Cerrada', 'Cerrado'],
};
const LIFT_WORDS = /^(funitel|telecabine|telepherique|telesiege|teleski|tapis|tc|tsd|ts|tk|tph)( (de la|des|du|de|d))? /;

/** Comparable form of a piste or lift name: "Tapis des Marmottons." → "marmottons". */
export function liveName(name) {
  const plain = String(name)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return plain.replace(/\bboulevard\b/g, 'bd').replace(LIFT_WORDS, '');
}

/** @param {string} status @param {string} kind 'piste' | 'lift' */
export const statusLabel = (status, kind) => LABELS[status]?.[kind === 'piste' ? 0 : 1] ?? 'Sin dato';

const clockOf = (value) => (typeof value === 'string' && /^\d{2}:\d{2}$/.test(value) ? value : null);

/** Bulletin entries by comparable name. Repeated names keep the most open state. */
function indexEntries(entries) {
  const index = new Map();
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (typeof entry?.name !== 'string' || !Object.hasOwn(RAW_STATUS, entry.status)) continue;
    const status = RAW_STATUS[entry.status];
    const name = liveName(entry.name);
    if (!name) continue;
    const known = index.get(name);
    if (known && RANK.indexOf(known.status) >= RANK.indexOf(status)) continue;
    index.set(name, { status, opens: clockOf(entry.opening_time), closes: clockOf(entry.closing_time) });
  }
  return index;
}

/**
 * Status of every piste and lift whose name appears in the bulletin of its zone.
 * Features with no match are simply absent: unknown is never shown as closed.
 * @param {Array<{zones: string[], detail: object}>} bulletins
 * @param {{pistes: object[], lifts: object[]}} data
 * @returns {Record<string, {status: string, opens: string|null, closes: string|null}>}
 */
export function matchStatuses(bulletins, { pistes, lifts }) {
  const found = [];
  const taken = new Set();
  for (const { zones, detail } of bulletins) {
    const downhill = (Array.isArray(detail?.pistes) ? detail.pistes : []).filter(
      (piste) => piste?.activity_type === 'downhill',
    );
    const sources = [
      ['piste', pistes, indexEntries(downhill)],
      ['lift', lifts, indexEntries(detail?.lifts)],
    ];
    for (const [kind, items, index] of sources) {
      for (const item of items) {
        const key = `${kind}:${item.id}`;
        if (!item.name || !zones.includes(item.zone) || taken.has(key)) continue;
        const entry = index.get(liveName(item.name));
        if (!entry) continue;
        taken.add(key);
        found.push([key, entry]);
      }
    }
  }
  return Object.fromEntries(found);
}

/** Totals and snow figures across bulletins. */
export function summarize(bulletins) {
  const blocks = bulletins.map((bulletin) => bulletin.detail?.weather).filter(Boolean);
  const sum = (field) => blocks.reduce((total, block) => total + (Number.isFinite(block[field]) ? block[field] : 0), 0);
  const first = (field) => blocks.map((block) => block[field]).find(Number.isFinite) ?? null;
  const risks = blocks.map((block) => block.avalanche_risk).filter(Number.isFinite);
  return {
    pistesOpen: sum('pistes_open'),
    pistesTotal: sum('pistes_total'),
    liftsOpen: sum('lifts_open'),
    liftsTotal: sum('lifts_total'),
    snowBase: first('base_snow_depth_cm'),
    snowTop: first('summit_snow_depth_cm'),
    freshSnow: first('summit_fresh_snow_cm'),
    avalanche: risks.length > 0 ? Math.max(...risks) : null,
  };
}

/**
 * Live state for the app, or null when no bulletin is recent enough to trust.
 * Each bulletin is judged on its own age: a stale resort never rides on a fresh one.
 * @param {Array<{zones: string[], counted: boolean, detail: object}>} bulletins
 * @param {number} now epoch ms
 */
export function buildLive(bulletins, data, now) {
  const stampOf = (bulletin) => Date.parse(bulletin.detail?.lifts_updated_at);
  const fresh = bulletins.filter((bulletin) => now - stampOf(bulletin) <= MAX_AGE_MS);
  if (fresh.length === 0) return null;
  return {
    statuses: matchStatuses(fresh, data),
    summary: summarize(fresh.filter((bulletin) => bulletin.counted)),
    updatedAt: Math.max(...fresh.map(stampOf)),
  };
}

/** Keys ("piste:12") of everything the bulletin gives as closed. */
export function closedKeys(live) {
  const entries = Object.entries(live?.statuses ?? {});
  return new Set(entries.filter(([, entry]) => entry.status === 'closed').map(([key]) => key));
}

/** "hoy 15:01", "ayer 15:01" or "30 nov 15:01", in the device's time zone. */
export function formatUpdated(timestamp, now) {
  const date = new Date(timestamp);
  const time = date.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const dayOf = (value) => new Date(value).setHours(0, 0, 0, 0);
  const days = Math.round((dayOf(now) - dayOf(timestamp)) / 86400000);
  if (days === 0) return `hoy ${time}`;
  if (days === 1) return `ayer ${time}`;
  return `${date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} ${time}`;
}

/** Webcam closest to either end of a lift, to look at the queue. Null if none is near. */
export function nearestCam(lift, cams) {
  const line = lift.line ?? [];
  if (line.length < 4) return null;
  const ends = [
    [line[0], line[1]],
    [line[line.length - 2], line[line.length - 1]],
  ];
  const distanceTo = (cam) => Math.min(...ends.map(([x, z]) => Math.hypot(cam.x - x, cam.z - z)));
  const ranked = cams.map((cam) => ({ cam, distance: distanceTo(cam) })).sort((a, b) => a.distance - b.distance);
  return ranked.length > 0 && ranked[0].distance <= NEAR_CAM_MAX_M ? ranked[0].cam : null;
}
