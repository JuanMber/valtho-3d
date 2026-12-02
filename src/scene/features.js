// Pistes and lifts drawn as screen-space lines, plus picking and highlight.
import * as THREE from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { cableLine, drapeLine, hasLineOfSight, toSegments } from '../lib/drape.js';
import { DIFFICULTIES } from '../lib/pistes.js';

export const PISTE_COLORS = {
  green: '#1c9a4e',
  blue: '#1668d6',
  red: '#d62828',
  black: '#14171b',
  freeride: '#e58a00',
};
export const LIFT_COLOR = '#2a2f37';
export const FOOD_COLOR = '#f2b705';
export const CAM_COLOR = '#17b0c4';
const CASING_COLOR = '#ffffff';
const HIGHLIGHT_COLOR = '#ff2f7d';
const PISTE_WIDTH = 3;
const LIFT_WIDTH = 1.8;
const CASING_EXTRA = 2.4;
const PICK_RADIUS_PX = 14;
const MARKER_PX = 17;
const MARKER_LIFT_M = 14;
const PICK_DEPTH_WEIGHT = 0.0005; // 2 km further away costs one pixel
const CLOSED_OPACITY = 0.5;
const CLOSED_DASH_M = 38;

function makeLines(segments, { color, width, order, dashed = false, opacity = 1, dash = 60, gap = 45 }) {
  const geometry = new LineSegmentsGeometry();
  geometry.setPositions(segments);
  const material = new LineMaterial({
    color,
    linewidth: width,
    dashed,
    dashSize: dash,
    gapSize: gap,
    depthWrite: false,
    // Always in the transparent pass so renderOrder alone decides stacking.
    transparent: true,
    opacity,
  });
  const lines = new LineSegments2(geometry, material);
  if (dashed) lines.computeLineDistances();
  lines.renderOrder = order;
  return lines;
}

/** Round marker texture: coloured disc with an ink ring. */
export function markerTexture(fill) {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 7, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#15191e';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 7, 0, Math.PI * 2);
  ctx.fillStyle = '#15191e';
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Screen-sized point markers at [x, y, z, ...] positions. */
export function makeMarkers(positions, { texture, size, order }) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    map: texture,
    size,
    sizeAttenuation: false,
    transparent: true,
    alphaTest: 0.4,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.renderOrder = order;
  return points;
}

function disposeChildren(parent) {
  for (const child of [...parent.children]) {
    child.geometry.dispose();
    child.material.dispose(); // textures are shared and kept
    parent.remove(child);
  }
}

function boundsOf(polylines) {
  const box = new THREE.Box3();
  const point = new THREE.Vector3();
  for (const line of polylines) {
    for (let i = 0; i < line.length; i += 3) box.expandByPoint(point.fromArray(line, i));
  }
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  return { center: sphere.center, radius: sphere.radius };
}

/**
 * @param {{pistes: object[], lifts: object[], food?: object[], cams?: object[], heightmap: object}} data
 */
export function createFeatures(data) {
  const { heightmap } = data;
  const group = new THREE.Group();
  const highlight = new THREE.Group();
  group.add(highlight);

  // Draped geometry per feature, keyed "piste:12" / "lift:3".
  const shapes = new Map();
  for (const piste of data.pistes) {
    const lines = piste.lines.map((flat) => drapeLine(flat, heightmap));
    shapes.set(`piste:${piste.id}`, { kind: 'piste', id: piste.id, group: piste.diff, lines });
  }
  for (const lift of data.lifts) {
    const lines = [cableLine(lift.line, heightmap)];
    shapes.set(`lift:${lift.id}`, { kind: 'lift', id: lift.id, group: 'lift', lines });
  }

  // Point features: places to eat and webcams.
  const pointKinds = [
    { kind: 'food', items: data.food ?? [], texture: markerTexture(FOOD_COLOR) },
    { kind: 'cam', items: data.cams ?? [], texture: markerTexture(CAM_COLOR) },
  ];
  for (const { kind, items } of pointKinds) {
    for (const item of items) {
      const point = [item.x, heightmap.sample(item.x, item.z) + MARKER_LIFT_M, item.z];
      shapes.set(`${kind}:${item.id}`, { kind, id: item.id, group: kind, lines: [point] });
    }
  }

  const layers = new Map();
  for (const layer of [...DIFFICULTIES, 'lift']) {
    if (![...shapes.values()].some((shape) => shape.group === layer)) continue;
    const layerGroup = new THREE.Group();
    layers.set(layer, layerGroup);
    group.add(layerGroup);
  }

  /** Redraws one line layer: open features solid with a casing, closed ones faint and dashed. */
  function drawLayer(layer, closed) {
    const layerGroup = layers.get(layer);
    disposeChildren(layerGroup);
    const ofLayer = [...shapes].filter(([, shape]) => shape.group === layer);
    const segmentsOf = (wantClosed) =>
      ofLayer.filter(([key]) => closed.has(key) === wantClosed).flatMap(([, shape]) => shape.lines.flatMap(toSegments));
    const isLift = layer === 'lift';
    const width = isLift ? LIFT_WIDTH : PISTE_WIDTH;
    const color = isLift ? LIFT_COLOR : PISTE_COLORS[layer];
    const order = isLift ? 3 : 2;
    const open = segmentsOf(false);
    if (open.length > 0) {
      layerGroup.add(
        makeLines(open, { color: CASING_COLOR, width: width + CASING_EXTRA, order: 1, opacity: 0.9 }),
        makeLines(open, { color, width, order, dashed: layer === 'freeride' }),
      );
    }
    const shut = segmentsOf(true);
    if (shut.length > 0) {
      layerGroup.add(
        makeLines(shut, { color, width, order, dashed: true, opacity: CLOSED_OPACITY, dash: CLOSED_DASH_M, gap: CLOSED_DASH_M }),
      );
    }
  }

  /** @param {Set<string>} closed keys such as "piste:12" drawn as closed */
  function setClosed(closed) {
    for (const layer of [...DIFFICULTIES, 'lift']) if (layers.has(layer)) drawLayer(layer, closed);
  }
  setClosed(new Set());

  const highlightTexture = markerTexture(HIGHLIGHT_COLOR);
  for (const { kind, texture } of pointKinds) {
    const points = [...shapes.values()].filter((shape) => shape.kind === kind).flatMap((shape) => shape.lines[0]);
    if (points.length === 0) continue;
    const markers = makeMarkers(points, { texture, size: MARKER_PX, order: 4 });
    layers.set(kind, markers);
    group.add(markers);
  }

  // Flat list of sample points for screen-space picking.
  const samples = [];
  for (const [key, shape] of shapes) {
    for (const line of shape.lines) {
      for (let i = 0; i < line.length; i += 3) samples.push({ key, x: line[i], y: line[i + 1], z: line[i + 2] });
    }
  }

  const projected = new THREE.Vector3();

  /**
   * Nearest visible feature to a pointer position, or null.
   * @param {number} px pointer x in CSS pixels
   * @param {number} py pointer y in CSS pixels
   */
  function pick(px, py, camera, width, height) {
    const eye = camera.position.toArray();
    let best = null;
    let bestScore = Infinity;
    for (const sample of samples) {
      const shape = shapes.get(sample.key);
      if (!layers.get(shape.group)?.visible) continue;
      projected.set(sample.x, sample.y, sample.z).project(camera);
      if (projected.z < -1 || projected.z > 1) continue;
      const dx = (projected.x * 0.5 + 0.5) * width - px;
      const dy = (-projected.y * 0.5 + 0.5) * height - py;
      const pixels = Math.hypot(dx, dy);
      if (pixels > PICK_RADIUS_PX) continue;
      // Prefer what is under the pointer; among equals, what is nearer the camera.
      const metres = Math.hypot(sample.x - eye[0], sample.y - eye[1], sample.z - eye[2]);
      const score = pixels + metres * PICK_DEPTH_WEIGHT;
      if (score >= bestScore) continue;
      if (!hasLineOfSight(heightmap, eye, [sample.x, sample.y, sample.z])) continue;
      bestScore = score;
      best = sample;
    }
    if (!best) return null;
    const shape = shapes.get(best.key);
    return { kind: shape.kind, id: shape.id };
  }

  const clearHighlight = () => disposeChildren(highlight);

  /** @param {{kind: string, id: number}|null} selected */
  function setHighlight(selected) {
    clearHighlight();
    const shape = selected && shapes.get(`${selected.kind}:${selected.id}`);
    if (!shape) return;
    const pointKind = pointKinds.find((entry) => entry.kind === shape.kind);
    if (pointKind) {
      highlight.add(
        makeMarkers(shape.lines[0], { texture: highlightTexture, size: MARKER_PX * 2.1, order: 5 }),
        makeMarkers(shape.lines[0], { texture: pointKind.texture, size: MARKER_PX * 1.4, order: 6 }),
      );
      return;
    }
    const segments = shape.lines.flatMap(toSegments);
    const color = shape.kind === 'lift' ? LIFT_COLOR : PISTE_COLORS[shape.group];
    highlight.add(
      makeLines(segments, { color: HIGHLIGHT_COLOR, width: 11, order: 5, opacity: 0.85 }),
      makeLines(segments, { color: CASING_COLOR, width: 6.5, order: 6 }),
      makeLines(segments, { color, width: 4, order: 7 }),
    );
  }

  return {
    object: group,
    pick,
    setHighlight,
    setClosed,
    /** @param {(layer: string) => boolean} isVisible */
    setLayerVisibility(isVisible) {
      for (const [layer, layerGroup] of layers) layerGroup.visible = isVisible(layer);
    },
    /** Bounding sphere of one feature, or of a list of features. */
    boundsOf(keys) {
      const lines = keys.flatMap((key) => shapes.get(key)?.lines ?? []);
      return lines.length > 0 ? boundsOf(lines) : null;
    },
  };
}
