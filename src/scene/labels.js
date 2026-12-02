// HTML labels for peaks and resorts, projected over the 3D view.
import * as THREE from 'three';
import { hasLineOfSight } from '../lib/drape.js';

const LABEL_HEIGHT_PX = 34;
const LABEL_CHAR_PX = 7;
const PEAK_MAX_DISTANCE_M = 26000;

function createLabel(container, { name, detail, className }) {
  const element = document.createElement('div');
  element.className = `map-label ${className}`;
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

/**
 * @param {HTMLElement} container
 * @param {{peaks: object[], places: object[], heightmap: object}} data
 */
export function createLabels(container, data) {
  const { heightmap } = data;
  // Resorts first: they win when two labels collide.
  const items = [
    ...data.places.map((place) => ({
      position: [place.x, heightmap.sample(place.x, place.z) + 120, place.z],
      maxDistance: Infinity,
      halfWidth: (place.name.length * LABEL_CHAR_PX * 1.25) / 2,
      element: createLabel(container, { name: place.name, className: 'map-label--resort' }),
    })),
    ...data.peaks.map((peak) => ({
      position: [peak.x, Math.max(peak.ele, heightmap.sample(peak.x, peak.z)) + 60, peak.z],
      maxDistance: PEAK_MAX_DISTANCE_M,
      halfWidth: (peak.name.length * LABEL_CHAR_PX) / 2,
      element: createLabel(container, {
        name: peak.name,
        detail: `${peak.ele} m`,
        className: 'map-label--peak',
      }),
    })),
  ];
  const projected = new THREE.Vector3();

  function update(camera, width, height) {
    const eye = camera.position.toArray();
    const taken = [];
    for (const item of items) {
      projected.fromArray(item.position).project(camera);
      const x = (projected.x * 0.5 + 0.5) * width;
      const y = (-projected.y * 0.5 + 0.5) * height;
      const distance = Math.hypot(
        item.position[0] - eye[0],
        item.position[1] - eye[1],
        item.position[2] - eye[2],
      );
      const onScreen = projected.z > -1 && projected.z < 1 && x > 0 && x < width && y > 0 && y < height;
      const box = {
        left: x - item.halfWidth,
        right: x + item.halfWidth,
        top: y - LABEL_HEIGHT_PX,
        bottom: y,
      };
      const collides = taken.some(
        (other) =>
          box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top,
      );
      const visible =
        onScreen &&
        !collides &&
        distance < item.maxDistance &&
        hasLineOfSight(heightmap, eye, item.position, { step: 90, margin: 200 });
      item.element.hidden = !visible;
      if (!visible) continue;
      taken.push(box);
      item.element.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    }
  }

  return { update };
}
