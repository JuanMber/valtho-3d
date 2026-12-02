// Tiny DOM helpers. Text always goes through textContent, never innerHTML.

/**
 * @param {string} tag
 * @param {Record<string, unknown>} [props] className, text, dataset, on*, or attributes
 * @param {Array<Node|string|null|false>} [children]
 * @returns {HTMLElement}
 */
export function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'className') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key === 'style') {
      for (const [name, styleValue] of Object.entries(value)) node.style.setProperty(name, styleValue);
    }
    else if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  node.append(...children.filter(Boolean));
  return node;
}

const numberFormat = new Intl.NumberFormat('es-ES');

export const formatMetres = (metres) => `${numberFormat.format(metres)} m`;

export function formatLength(metres) {
  if (metres < 1000) return `${Math.round(metres / 10) * 10} m`;
  return `${(metres / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} km`;
}

/** Lower-cases and strips accents so "telepherique" finds "Téléphérique". */
export function normalizeText(text) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}
