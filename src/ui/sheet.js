// Bottom sheets on phones: drag the grip to full height, half height or closed.

/** Share of the viewport a half-open sheet shows. Keep in sync with --sheet-half in tokens.css. */
const HALF_RATIO = 0.46;
const TAP_SLOP_PX = 6;
const FLING_MS = 180;

const offsetOf = (sheet) => new DOMMatrixReadOnly(getComputedStyle(sheet).transform).m42;

/** The stop ('full' | 'half' | 'closed') nearest to where the sheet was let go. */
export function nearestStop(offset, height, halfVisible) {
  const stops = [
    ['full', 0],
    ['half', Math.max(height - halfVisible, 0)],
    ['closed', height],
  ];
  return stops.reduce((best, stop) => (Math.abs(stop[1] - offset) < Math.abs(best[1] - offset) ? stop : best))[0];
}

/**
 * @param {HTMLElement} sheet
 * @param {HTMLElement} grip area that can be dragged
 * @param {{isEnabled: () => boolean, onSnap: (stop: string) => void, onTap: () => void}} handlers
 */
export function bindSheetDrag(sheet, grip, { isEnabled, onSnap, onTap }) {
  let drag = null;

  grip.addEventListener('pointerdown', (event) => {
    if (!isEnabled() || event.target.closest('button, a, input')) return;
    const base = offsetOf(sheet);
    drag = { id: event.pointerId, startY: event.clientY, base, offset: base, lastY: event.clientY, lastTime: event.timeStamp, velocity: 0 };
    grip.setPointerCapture(event.pointerId);
    sheet.dataset.dragging = 'true';
  });

  grip.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const elapsed = Math.max(event.timeStamp - drag.lastTime, 1);
    const offset = Math.min(Math.max(drag.base + event.clientY - drag.startY, 0), sheet.offsetHeight);
    drag = { ...drag, offset, velocity: (event.clientY - drag.lastY) / elapsed, lastY: event.clientY, lastTime: event.timeStamp };
    sheet.style.transform = `translateY(${offset}px)`;
  });

  function finish(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const { offset, velocity, base } = drag;
    drag = null;
    delete sheet.dataset.dragging;
    sheet.style.transform = '';
    if (Math.abs(offset - base) < TAP_SLOP_PX) onTap();
    else onSnap(nearestStop(offset + velocity * FLING_MS, sheet.offsetHeight, window.innerHeight * HALF_RATIO));
  }
  grip.addEventListener('pointerup', finish);
  grip.addEventListener('pointercancel', finish);
  grip.addEventListener('lostpointercapture', finish);
}
