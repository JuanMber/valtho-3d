// Detail card for the selected piste, lift or place to eat, and the hover tooltip.
import { CAM_COLOR, FOOD_COLOR, LIFT_COLOR, PISTE_COLORS } from '../scene/features.js';
import { DIFFICULTY_LABELS, FOOD_LABELS, LIFT_LABELS, collectionOf } from './catalog.js';
import { el, formatLength, formatMetres } from './dom.js';

const stat = (label, value) =>
  el('div', { className: 'stat' }, [
    el('dt', { className: 'stat__label', text: label }),
    el('dd', { className: 'stat__value', text: value }),
  ]);

function pisteStats(piste) {
  const gradient = piste.len > 0 ? Math.round((piste.drop / piste.len) * 100) : 0;
  return [
    stat('Longitud', formatLength(piste.len)),
    stat('Desnivel', formatMetres(piste.drop)),
    stat('Salida', formatMetres(piste.top)),
    stat('Llegada', formatMetres(piste.bottom)),
    stat('Pendiente media', `${gradient} %`),
  ];
}

function liftStats(lift) {
  return [
    stat('Longitud', formatLength(lift.len)),
    stat('Desnivel', formatMetres(lift.drop)),
    stat('Cota superior', formatMetres(lift.top)),
    lift.seats && stat('Plazas', String(lift.seats)),
    lift.perHour && stat('Personas / hora', lift.perHour.toLocaleString('es-ES')),
    lift.minutes && stat('Trayecto', `${lift.minutes} min`),
  ].filter(Boolean);
}

function foodStats(food) {
  return [
    stat('Altitud', formatMetres(food.ele)),
    stat('Junto a la pista', food.piste),
    food.cuisine && stat('Cocina', food.cuisine),
  ].filter(Boolean);
}

function camStats(cam) {
  return [cam.ele && stat('Altitud', formatMetres(cam.ele)), stat('Posición', 'Aproximada')].filter(Boolean);
}

/** Latest still of a webcam, when its provider publishes one. Removed if it fails to load. */
function camImage(cam) {
  if (!cam.image) return null;
  const image = el('img', {
    className: 'card__image',
    src: cam.image,
    alt: `Última imagen de la webcam ${cam.name}`,
    width: 640,
    height: 360,
    loading: 'lazy',
    referrerpolicy: 'no-referrer',
  });
  image.addEventListener('error', () => image.remove());
  return image;
}

// How each kind of feature is presented on the card.
const PRESENTERS = {
  piste: {
    badge: (item) => DIFFICULTY_LABELS[item.diff],
    color: (item) => PISTE_COLORS[item.diff],
    stats: pisteStats,
    fallbackTitle: 'Pista sin nombre',
  },
  lift: {
    badge: (item) => LIFT_LABELS[item.type],
    color: () => LIFT_COLOR,
    stats: liftStats,
    fallbackTitle: 'Remonte sin nombre',
  },
  food: {
    badge: (item) => FOOD_LABELS[item.kind],
    color: () => FOOD_COLOR,
    stats: foodStats,
    fallbackTitle: 'Sitio sin nombre',
  },
  cam: {
    badge: () => 'Webcam',
    color: () => CAM_COLOR,
    stats: camStats,
    fallbackTitle: 'Webcam',
    linkText: 'Ver en directo ↗',
  },
};

export function findFeature(data, selected) {
  if (!selected) return null;
  return collectionOf(data, selected.kind).find((item) => item.id === selected.id) ?? null;
}

export const featureTitle = (feature, kind) => feature.name ?? PRESENTERS[kind].fallbackTitle;

function websiteLink(feature, text = 'Abrir web ↗') {
  if (!feature.website) return null;
  return el('a', {
    className: 'card__link',
    href: feature.website,
    target: '_blank',
    rel: 'noopener noreferrer',
    text,
  });
}

/**
 * @param {HTMLElement} root
 * @param {object} data
 * @param {{onClose: () => void, onFocus: () => void}} handlers
 */
export function createCard(root, data, { onClose, onFocus }) {
  function render(selected) {
    const feature = findFeature(data, selected);
    root.hidden = !feature;
    if (!feature) {
      root.replaceChildren();
      return;
    }
    const presenter = PRESENTERS[selected.kind];
    root.style.setProperty('--card-color', presenter.color(feature));
    const parts = [
      el('div', { className: 'card__head' }, [
        el('div', {}, [
          el('p', { className: 'eyebrow', text: `${presenter.badge(feature)} · ${feature.zone}` }),
          el('h2', { className: 'card__title', text: featureTitle(feature, selected.kind) }),
        ]),
        el('button', { className: 'icon-button', type: 'button', 'aria-label': 'Cerrar ficha', text: '×', onClick: onClose }),
      ]),
      el('dl', { className: 'card__stats' }, presenter.stats(feature)),
      selected.kind === 'cam' && camImage(feature),
      websiteLink(feature, presenter.linkText),
      el('button', { className: 'card__focus', type: 'button', text: 'Centrar en el mapa', onClick: onFocus }),
    ];
    root.replaceChildren(...parts.filter(Boolean));
  }
  return { render };
}

/** @param {HTMLElement} root */
export function createTooltip(root, data) {
  return {
    show(selected, x, y) {
      const feature = findFeature(data, selected);
      root.hidden = !feature;
      if (!feature) return;
      root.textContent = featureTitle(feature, selected.kind);
      root.style.transform = `translate(${x + 14}px, ${y + 14}px)`;
    },
  };
}
