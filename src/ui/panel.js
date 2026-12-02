// List panel (side panel on desktop, bottom sheet on phones): tabs, search, filters and rows.
import { statusLabel } from '../lib/live.js';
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

function row(item, kind, isSelected, onSelect, status) {
  const [detail, figure] = ROW_TEXT[kind](item);
  return el('li', {}, [
    el(
      'button',
      {
        className: status === 'closed' ? 'row row--closed' : 'row',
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
        el('span', { className: 'row__side' }, [
          el('span', { className: 'row__drop', text: figure }),
          status && el('span', { className: `row__status row__status--${status}`, text: statusLabel(status, kind) }),
        ]),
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
  const diffRow = el('div', { className: 'chips chips--diff', role: 'group', 'aria-label': 'Dificultad' }, diffChips);
  const count = el('p', { className: 'panel__count', 'aria-live': 'polite' });
  const list = el('div', { className: 'list' });
  const locationLine = el('p', { className: 'panel__me', 'aria-live': 'polite', hidden: true });
  const openChip = el('button', {
    className: 'chip chip--open',
    type: 'button',
    onClick: () => store.set({ onlyOpen: !store.get().onlyOpen }),
  }, [el('span', { className: 'status-dot status-dot--open', 'aria-hidden': 'true' }), el('span', { text: 'Abiertas hoy' })]);

  root.append(
    el('header', { className: 'panel__head', dataset: { grip: '' } }, [
      el('span', { className: 'sheet__grip', 'aria-hidden': 'true' }),
      el('p', { className: 'eyebrow', text: 'Mapa 3D · no oficial' }),
      el('h1', { className: 'panel__title', text: 'Les 3 Vallées' }),
      el('p', {
        className: 'panel__sub',
        text: `${summary.total} pistas · ${summary.km} km · ${namedLifts} remontes`,
      }),
      locationLine,
    ]),
    el('div', { className: 'panel__body sheet__scroll' }, [
      el('div', { className: 'tabs', role: 'tablist' }, tabButtons),
      search,
      diffRow,
      el('div', { className: 'chips chips--scroll', role: 'group', 'aria-label': 'Sector' }, zoneChips),
      el('div', { className: 'panel__meta' }, [count, openChip]),
      list,
    ]),
  );

  function renderList(state) {
    const sections = listItems(data, state);
    const statuses = state.live?.statuses ?? {};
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
            section.items.map((item) => {
              const key = `${kind}:${item.id}`;
              return row(item, kind, selectedKey === key, onSelect, statuses[key]?.status);
            }),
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
    openChip.hidden = !state.live || (state.tab !== 'pistes' && state.tab !== 'lifts');
    openChip.setAttribute('aria-pressed', String(state.onlyOpen));
  }

  const LIST_KEYS = ['tab', 'query', 'zone', 'hiddenDiffs', 'selected', 'onlyOpen', 'live'];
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
