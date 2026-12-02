// Weather and snow panel, plus the summary pill that floats over the map.
import { formatUpdated } from '../lib/live.js';
import { dayLabel, formatTemp, weatherLabel } from '../lib/weather.js';
import { el, formatMetres } from './dom.js';

const AVALANCHE_LABELS = ['', 'Débil', 'Limitado', 'Notable', 'Fuerte', 'Muy fuerte'];
const kmh = (value) => (Number.isFinite(value) ? `${Math.round(value)} km/h` : '–');
const cm = (value) => (Number.isFinite(value) ? `${Math.round(value)} cm` : '–');

function tile(label, value, note, ratio = null) {
  return el('div', { className: 'tile' }, [
    el('p', { className: 'tile__label', text: label }),
    el('p', { className: 'tile__value', text: value }),
    ratio !== null &&
      el('span', { className: 'tile__bar' }, [el('span', { style: { '--ratio': String(Math.min(Math.max(ratio, 0), 1)) } })]),
    note && el('p', { className: 'tile__note', text: note }),
  ]);
}

function liveTiles(live) {
  const { summary } = live;
  const share = (open, total) => (total > 0 ? open / total : 0);
  return el('div', { className: 'tiles' }, [
    tile('Pistas abiertas', `${summary.pistesOpen} / ${summary.pistesTotal}`, null, share(summary.pistesOpen, summary.pistesTotal)),
    tile('Remontes abiertos', `${summary.liftsOpen} / ${summary.liftsTotal}`, null, share(summary.liftsOpen, summary.liftsTotal)),
    tile('Nieve en cima', cm(summary.snowTop), `Base ${cm(summary.snowBase)}`),
    tile('Nieve reciente', cm(summary.freshSnow), 'Última nevada'),
    summary.avalanche !== null &&
      tile('Riesgo de aludes', `${summary.avalanche} / 5`, AVALANCHE_LABELS[summary.avalanche] ?? '', summary.avalanche / 5),
  ]);
}

function dayCell(day, index) {
  const { icon, text } = weatherLabel(day.code);
  return el('li', { className: 'day', title: text }, [
    el('span', { className: 'day__name', text: dayLabel(day.date, index) }),
    el('span', { className: 'day__icon', text: icon, 'aria-hidden': 'true' }),
    el('span', { className: 'day__temps', text: `${formatTemp(day.max)} / ${formatTemp(day.min)}` }),
    el('span', { className: 'day__snow', text: day.snow >= 0.5 ? `+${Math.round(day.snow)} cm` : 'Sin nieve' }),
  ]);
}

function siteCard(site) {
  const { icon, text } = weatherLabel(site.now.code);
  return el('article', { className: 'site' }, [
    el('header', { className: 'site__head' }, [
      el('div', {}, [
        el('h3', { className: 'site__name', text: site.name }),
        el('p', { className: 'site__detail', text: `${formatMetres(site.ele)} · ${text}` }),
      ]),
      el('p', { className: 'site__now' }, [
        el('span', { className: 'site__icon', text: icon, 'aria-hidden': 'true' }),
        el('span', { text: formatTemp(site.now.temp) }),
      ]),
    ]),
    el('p', {
      className: 'site__wind',
      text: `Sensación ${formatTemp(site.now.feels)} · viento ${kmh(site.now.wind)} · rachas ${kmh(site.now.gusts)}`,
    }),
    el('ul', { className: 'site__days' }, site.days.map(dayCell)),
  ]);
}

const note = (text) => el('p', { className: 'weather__note', text });

/**
 * @param {HTMLElement} root
 * @param {ReturnType<import('../store.js').createStore>} store
 * @param {{onClose: () => void, hasBulletins: boolean}} options
 */
export function createWeatherPanel(root, store, { onClose, hasBulletins }) {
  const updated = el('p', { className: 'sheet__sub' });
  const body = el('div', { className: 'sheet__scroll weather__body' });
  root.append(
    el('header', { className: 'sheet__head', dataset: { grip: '' } }, [
      el('span', { className: 'sheet__grip', 'aria-hidden': 'true' }),
      el('div', {}, [el('h2', { className: 'sheet__title', text: 'Tiempo y nieve' }), updated]),
      el('button', { className: 'icon-button', type: 'button', 'aria-label': 'Cerrar', text: '×', onClick: onClose }),
    ]),
    body,
  );

  function render({ live, weather, feedLoaded }) {
    const waiting = feedLoaded ? null : 'Cargando datos en vivo…';
    const noBulletin = hasBulletins ? (waiting ?? 'Sin parte de pistas') : '';
    updated.textContent = live ? `Parte de pistas: ${formatUpdated(live.updatedAt, Date.now())}` : noBulletin;
    body.replaceChildren(
      ...[
        live && liveTiles(live),
        !live && hasBulletins && note(waiting ?? 'El parte de pistas no está disponible ahora mismo.'),
        weather && weather.length > 0 && el('div', { className: 'sites' }, weather.map(siteCard)),
        !weather && note(waiting ?? 'La previsión del tiempo no está disponible ahora mismo.'),
        el('p', {
          className: 'weather__sources',
          text: hasBulletins
            ? 'Tiempo: Open-Meteo. Estado de pistas: open-piste (CC BY 4.0), a partir de los partes de Lumiplan; se actualiza unas 4 veces al día. Orientativo: confirma siempre en la estación.'
            : 'Tiempo: Open-Meteo. Orientativo: confirma siempre en la estación.',
        }),
      ].filter(Boolean),
    );
  }

  store.subscribe((state, previous) => {
    if (['live', 'weather', 'feedLoaded'].some((key) => state[key] !== previous[key])) render(state);
  });
  render(store.get());
}

/** Summary pill: current weather at the main site and how much of the area is open. */
export function renderPulse(button, { live, weather }) {
  const site = weather?.[0];
  button.hidden = !site && !live;
  if (button.hidden) return;
  const parts = [];
  if (site) {
    parts.push(
      el('span', { className: 'pulse__icon', text: weatherLabel(site.now.code).icon, 'aria-hidden': 'true' }),
      el('span', { className: 'pulse__temp', text: formatTemp(site.now.temp) }),
      el('span', { className: 'pulse__detail', text: kmh(site.now.wind) }),
    );
  }
  if (live) {
    parts.push(
      el('span', { className: 'pulse__open' }, [
        el('span', { className: 'status-dot status-dot--open', 'aria-hidden': 'true' }),
        el('span', { text: `${live.summary.pistesOpen}/${live.summary.pistesTotal} pistas` }),
      ]),
    );
  }
  button.replaceChildren(...parts);
}
