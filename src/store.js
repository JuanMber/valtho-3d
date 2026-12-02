// Minimal immutable store: state is replaced, never mutated.

/**
 * @template T
 * @param {T} initial
 */
export function createStore(initial) {
  let state = Object.freeze({ ...initial });
  const listeners = new Set();
  return {
    get: () => state,
    /** @param {Partial<T>} patch */
    set(patch) {
      const previous = state;
      state = Object.freeze({ ...state, ...patch });
      for (const listener of listeners) listener(state, previous);
    },
    /** @param {(state: T, previous: T) => void} listener */
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const SEASONS = ['winter', 'summer'];
export const SUN_MIN_MINUTES = 6 * 60;
export const SUN_MAX_MINUTES = 21 * 60;
export const SUN_DEFAULT_MINUTES = 11 * 60;

const URL_KINDS = { pista: 'piste', remonte: 'lift', comer: 'food', webcam: 'cam' };
const urlWordOf = (kind) => Object.keys(URL_KINDS).find((word) => URL_KINDS[word] === kind);

function parseSunTime(value) {
  const match = /^(\d{1,2})(\d{2})$/.exec(value ?? '');
  if (!match) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  const isValid = Number(match[2]) < 60 && minutes >= SUN_MIN_MINUTES && minutes <= SUN_MAX_MINUTES;
  return isValid ? minutes : null;
}

/** Reads shareable state (season, selection, sun time) from the URL. */
export function readUrlState(search) {
  const params = new URLSearchParams(search);
  const season = SEASONS.includes(params.get('vista')) ? params.get('vista') : 'winter';
  const match = /^(pista|remonte|comer|webcam)-(\d+)$/.exec(params.get('sel') ?? '');
  const selected = match ? { kind: URL_KINDS[match[1]], id: Number(match[2]) } : null;
  const sunMinutes = parseSunTime(params.get('sol'));
  return { season, selected, sunOn: sunMinutes !== null, sunMinutes: sunMinutes ?? SUN_DEFAULT_MINUTES };
}

/** Serialises shareable state back into a query string. */
export function writeUrlState({ season, selected, sunOn, sunMinutes }) {
  const params = new URLSearchParams();
  if (season !== 'winter') params.set('vista', season);
  if (selected) params.set('sel', `${urlWordOf(selected.kind)}-${selected.id}`);
  if (sunOn) {
    params.set('sol', `${Math.floor(sunMinutes / 60)}${String(sunMinutes % 60).padStart(2, '0')}`);
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}
