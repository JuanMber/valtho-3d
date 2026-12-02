// Side panel: tabs, search, filters and the list of pistes or lifts.
import { DIFFICULTIES } from '../lib/pistes.js';
import { PISTE_COLORS } from '../scene/features.js';
import {
  DIFFICULTY_LABELS,
  DIFFICULTY_PLURALS,
  FOOD_LABELS,
  LIFT_LABELS,
  TABS,
  ZONE_ORDER,
  kindOfTab,
  listItems,
  pisteSummary,
} from './catalog.js';
import { el, formatLength, formatMetres } from './dom.js';

function swatch(item, kind) {
  if (kind === 'lift') return el('span', { className: `swatch swatch--lift swatch--${item.type}` });
  if (kind === 'food' || kind === 'cam') return el('span', { className: `swatch swatch--${kind}` });
  return el('span', {
    className: `swatch swatch--${item.diff}`,
    style: { '--swatch': PISTE_COLORS[item.diff] },
    title: DIFFICULTY_LABELS[item.diff],
  });
}

// Secondary line and right-hand figure of a list row, per kind of feature.
const ROW_TEXT = {
  piste: (item) => [formatLength(item.len), `↓ ${formatMetres(item.drop)}`],
  lift: (item) => [`${LIFT_LABELS[item.type]} · ${formatLength(item.len)}`, `↑ ${formatMetres(item.drop)}`],
  food: (item) => [FOOD_LABELS[item.kind], formatMetres(item.ele)],
  cam: (item) => [item.image ? 'Con imagen' : 'Enlace oficial', item.ele ? formatMetres(item.ele) : ''],
};

function row(item, kind, isSelected, onSelect) {
  const [detail, figure] = ROW_TEXT[kind](item);
  return el('li', {}, [
    el(
      'button',
      {
        className: 'row',
        type: 'button',
        'aria-current': isSelected ? 'true' : null,
        dataset: { key: `${kind}:${item.id}` },
        onClick: () => onSelect({ kind, id: item.id }),
      },
      [
        swatch(item, kind),
        el('span', { className: 'row__text' }, [
          el('span', { className: 'row__name', text: item.name }),
          el('span', { className: 'row__detail', text: detail }),
        ]),
        el('span', { className: 'row__drop', text: figure }),
      ],
    ),
  ]);
}

/**
 * @param {HTMLElement} root
 * @param {object} data
 * @param {ReturnType<import('../store.js').createStore>} store
 * @param {{onSelect: Function, onZone: Function}} handlers
 */
export function createPanel(root, data, store, { onSelect, onZone }) {
  const summary = pisteSummary(data.pistes);
  const namedLifts = data.lifts.filter((lift) => lift.name).length;

  const tabButtons = TABS.map((tab) =>
    el('button', {
      className: 'tab',
      type: 'button',
      role: 'tab',
      text: tab.label,
      onClick: () => store.set({ tab: tab.id }),
      dataset: { tab: tab.id },
    }),
  );
  const search = el('input', {
    className: 'search',
    type: 'search',
    placeholder: 'Buscar por nombre',
    'aria-label': 'Buscar por nombre',
    autocomplete: 'off',
    onInput: (event) => store.set({ query: event.target.value }),
  });
  const diffChips = DIFFICULTIES.filter((diff) => summary.counts[diff]).map((diff) =>
    el(
      'button',
      {
        className: 'chip chip--diff',
        type: 'button',
        dataset: { diff },
        style: { '--swatch': PISTE_COLORS[diff] },
        onClick: () => {
          const hidden = store.get().hiddenDiffs;
          store.set({
            hiddenDiffs: hidden.includes(diff) ? hidden.filter((d) => d !== diff) : [...hidden, diff],
          });
        },
      },
      [
        el('span', { className: `swatch swatch--${diff}` }),
        el('span', { text: DIFFICULTY_PLURALS[diff] }),
        el('span', { className: 'chip__count', text: String(summary.counts[diff]) }),
      ],
    ),
  );
  const zoneChips = [null, ...ZONE_ORDER].map((zone) =>
    el('button', {
      className: 'chip chip--zone',
      type: 'button',
      text: zone ?? 'Todo',
      dataset: { zone: zone ?? '' },
      onClick: () => onZone(zone),
    }),
  );
  const diffRow = el('div', { className: 'chips', role: 'group', 'aria-label': 'Dificultad' }, diffChips);
  const count = el('p', { className: 'panel__count', 'aria-live': 'polite' });
  const list = el('div', { className: 'list' });
  const locationLine = el('p', { className: 'panel__me', 'aria-live': 'polite', hidden: true });
  const toggle = el('button', {
    className: 'panel__toggle',
    type: 'button',
    'aria-label': 'Mostrar u ocultar la lista',
    onClick: () => store.set({ panelOpen: !store.get().panelOpen }),
  });

  root.append(
    el('header', { className: 'panel__head' }, [
      toggle,
      el('p', { className: 'eyebrow', text: 'Mapa 3D · no oficial' }),
      el('h1', { className: 'panel__title', text: 'Les 3 Vallées' }),
      el('p', {
        className: 'panel__sub',
        text: `${summary.total} pistas · ${summary.km} km · ${namedLifts} remontes`,
      }),
      locationLine,
    ]),
    el('div', { className: 'panel__body' }, [
      el('div', { className: 'tabs', role: 'tablist' }, tabButtons),
      search,
      diffRow,
      el('div', { className: 'chips chips--scroll', role: 'group', 'aria-label': 'Sector' }, zoneChips),
      count,
      list,
    ]),
  );

  function renderList(state) {
    const sections = listItems(data, state);
    const total = sections.reduce((sum, section) => sum + section.items.length, 0);
    const { noun } = TABS.find((tab) => tab.id === state.tab);
    count.textContent = total === 0 ? `Sin ${noun} que coincidan` : `${total} ${noun}`;
    const selectedKey = state.selected ? `${state.selected.kind}:${state.selected.id}` : null;
    const kind = kindOfTab(state.tab);
    list.replaceChildren(
      ...sections.map((section) =>
        el('section', {}, [
          el('h2', { className: 'list__zone' }, [
            el('span', { text: section.zone }),
            el('span', { className: 'list__zone-count', text: String(section.items.length) }),
          ]),
          el(
            'ul',
            { className: 'list__rows' },
            section.items.map((item) => row(item, kind, selectedKey === `${kind}:${item.id}`, onSelect)),
          ),
        ]),
      ),
    );
  }

  function renderControls(state) {
    for (const button of tabButtons) {
      button.setAttribute('aria-selected', String(button.dataset.tab === state.tab));
    }
    for (const chip of diffChips) {
      chip.setAttribute('aria-pressed', String(!state.hiddenDiffs.includes(chip.dataset.diff)));
    }
    for (const chip of zoneChips) {
      chip.setAttribute('aria-pressed', String((state.zone ?? '') === chip.dataset.zone));
    }
    diffRow.hidden = state.tab !== 'pistes';
    root.dataset.open = String(state.panelOpen);
    toggle.setAttribute('aria-expanded', String(state.panelOpen));
  }

  const LIST_KEYS = ['tab', 'query', 'zone', 'hiddenDiffs', 'selected'];
  store.subscribe((state, previous) => {
    renderControls(state);
    if (LIST_KEYS.some((key) => state[key] !== previous[key])) renderList(state);
  });
  renderControls(store.get());
  renderList(store.get());

  return {
    /** Shows the user's position summary under the title, or hides it when null. */
    setLocationText(text) {
      locationLine.hidden = !text;
      locationLine.textContent = text ?? '';
      root.dataset.located = String(Boolean(text));
    },
    /** Scrolls the list so the selected row is in view. */
    revealSelected() {
      list.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
    },
  };
}
