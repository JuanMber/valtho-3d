// HTML labels for resorts, peaks and piste names, projected over the 3D view.
import * as THREE from 'three';
import { hasLineOfSight } from '../lib/drape.js';
import { PISTE_COLORS } from './features.js';

const LABEL_HEIGHT_PX = 34;
const LABEL_CHAR_PX = 7;
const PEAK_MAX_DISTANCE_M = 26000;
const PISTE_MAX_DISTANCE_M = 8000;
const PISTE_LABEL_HEIGHT_PX = 16;
const PISTE_LIFT_M = 22;
const UPSIDE_DOWN = Math.PI / 2;

function createLabel(container, { name, detail, className, color }) {
  const element = document.createElement('div');
  element.className = `map-label ${className}`;
  element.hidden = true;
  if (color) element.style.setProperty('--label-color', color);
  const title = document.createElement('span');
  title.className = 'map-label__name';
  title.textContent = name;
  element.append(title);
  if (detail) {
    const sub = document.createElement('span');
    sub.className = 'map-label__detail';
    sub.textContent = detail;
    element.append(sub);
  }
  container.append(element);
  return element;
}

/** Middle vertex of the longest polyline of a piste, and the next one along it. */
function pisteAnchor(piste, heightmap) {
  const line = piste.lines.reduce((longest, flat) => (flat.length > longest.length ? flat : longest), []);
  if (line.length < 4) return null;
  const middle = Math.min(Math.floor(line.length / 4) * 2, line.length - 4);
  const at = (offset) => {
    const [x, z] = [line[offset], line[offset + 1]];
    return [x, heightmap.sample(x, z) + PISTE_LIFT_M, z];
  };
  return { position: at(middle), along: at(middle + 2) };
}

/** One label per piste name and zone: sections of the same piste share it. */
function pisteItems(container, data) {
  const seen = new Set();
  const items = [];
  for (const piste of data.pistes) {
    const id = `${piste.zone}|${piste.name}`;
    if (!piste.name || seen.has(id)) continue;
    const anchor = pisteAnchor(piste, data.heightmap);
    if (!anchor) continue;
    seen.add(id);
    items.push({
      ...anchor,
      layer: piste.diff,
      maxDistance: PISTE_MAX_DISTANCE_M,
      halfWidth: (piste.name.length * LABEL_CHAR_PX * 0.95) / 2,
      height: PISTE_LABEL_HEIGHT_PX,
      centred: true,
      element: createLabel(container, {
        name: piste.name,
        className: 'map-label--piste',
        color: PISTE_COLORS[piste.diff],
      }),
    });
  }
  return items;
}

/**
 * @param {HTMLElement} container
 * @param {{peaks: object[], places: object[], pistes: object[], heightmap: object}} data
 */
export function createLabels(container, data) {
  const { heightmap } = data;
  // Resorts first, then peaks, then pistes: earlier labels win when two collide.
  const items = [
    ...data.places.map((place) => ({
      position: [place.x, heightmap.sample(place.x, place.z) + 120, place.z],
      maxDistance: Infinity,
      halfWidth: (place.name.length * LABEL_CHAR_PX * 1.25) / 2,
      height: LABEL_HEIGHT_PX,
      element: createLabel(container, { name: place.name, className: 'map-label--resort' }),
    })),
    ...data.peaks.map((peak) => ({
      position: [peak.x, Math.max(peak.ele, heightmap.sample(peak.x, peak.z)) + 60, peak.z],
      maxDistance: PEAK_MAX_DISTANCE_M,
      halfWidth: (peak.name.length * LABEL_CHAR_PX) / 2,
      height: LABEL_HEIGHT_PX,
      element: createLabel(container, {
        name: peak.name,
        detail: `${peak.ele} m`,
        className: 'map-label--peak',
      }),
    })),
    ...pisteItems(container, data),
  ];
  const projected = new THREE.Vector3();
  const hiddenLayers = new Set();

  const toScreen = (position, camera, width, height) => {
    projected.fromArray(position).project(camera);
    return { x: (projected.x * 0.5 + 0.5) * width, y: (-projected.y * 0.5 + 0.5) * height, depth: projected.z };
  };

  /** Screen angle of a piste label, flipped when needed so the text is never upside down. */
  function angleOf(item, point, camera, width, height) {
    const next = toScreen(item.along, camera, width, height);
    const angle = Math.atan2(next.y - point.y, next.x - point.x);
    if (angle > UPSIDE_DOWN) return angle - Math.PI;
    return angle < -UPSIDE_DOWN ? angle + Math.PI : angle;
  }

  function place(item, camera, width, height, eye, taken) {
    if (item.layer && hiddenLayers.has(item.layer)) return null;
    const distance = Math.hypot(item.position[0] - eye[0], item.position[1] - eye[1], item.position[2] - eye[2]);
    if (distance >= item.maxDistance) return null;
    const point = toScreen(item.position, camera, width, height);
    const onScreen = point.depth > -1 && point.depth < 1 && point.x > 0 && point.x < width && point.y > 0 && point.y < height;
    if (!onScreen) return null;
    const top = item.centred ? point.y - item.height / 2 : point.y - item.height;
    const box = { left: point.x - item.halfWidth, right: point.x + item.halfWidth, top, bottom: top + item.height };
    const collides = taken.some(
      (other) => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top,
    );
    if (collides || !hasLineOfSight(heightmap, eye, item.position, { step: 90, margin: 200 })) return null;
    const angle = item.along ? angleOf(item, point, camera, width, height) : 0;
    return { box, transform: `translate(${Math.round(point.x)}px, ${Math.round(point.y)}px) rotate(${angle.toFixed(3)}rad)` };
  }

  function update(camera, width, height) {
    const eye = camera.position.toArray();
    const taken = [];
    for (const item of items) {
      const placed = place(item, camera, width, height, eye, taken);
      item.element.hidden = !placed;
      if (!placed) continue;
      taken.push(placed.box);
      item.element.style.transform = placed.transform;
    }
  }

  return {
    update,
    /** Piste names follow the visibility of their difficulty layer. */
    setLayerVisibility(isVisible) {
      hiddenLayers.clear();
      for (const layer of Object.keys(PISTE_COLORS)) if (!isVisible(layer)) hiddenLayers.add(layer);
    },
  };
}
