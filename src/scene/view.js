// The 3D view: renderer, camera, controls, render-on-demand loop and camera moves.
import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { createTerrain } from './terrain.js';
import { createFeatures, makeMarkers, markerTexture } from './features.js';
import { createLabels } from './labels.js';

const FOV = 38;
const MIN_DISTANCE = 500;
const MAX_DISTANCE = 52000;
const MAX_POLAR = THREE.MathUtils.degToRad(82);
const FLY_POLAR = THREE.MathUtils.degToRad(58);
const MIN_CAMERA_CLEARANCE_M = 80;
const FLY_MS = 1100;
const SEASON_MS = 700;
const CLICK_SLOP_PX = 5;
const USER_COLOR = '#2f7bff';
const USER_MARKER_PX = 26;
const USER_LIFT_M = 20;
const USER_VIEW_DISTANCE = 2600;
const TARGET_SETTLE_M = 0.5;
const OVERVIEW_DISTANCE = 33000;
const HOME_DISTANCE = 9500;

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * Click (primary button, no drag) selects; mouse hover previews.
 * @param {HTMLCanvasElement} canvas
 * @param {{pickAt: Function, onPick: Function, onHover: Function}} handlers
 */
function bindPointer(canvas, { pickAt, onPick, onHover }) {
  let down = null;
  let hovering = false;
  let hoverQueued = false;
  const localPoint = (event) => {
    const rect = canvas.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  };
  canvas.addEventListener('pointerdown', (event) => {
    // A second finger turns the gesture into a pinch, never a click.
    const isClickStart = !down && event.button === 0;
    down = isClickStart ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
  });
  canvas.addEventListener('pointercancel', () => {
    down = null;
  });
  canvas.addEventListener('pointerup', (event) => {
    if (!down || down.id !== event.pointerId) return;
    const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
    down = null;
    if (moved <= CLICK_SLOP_PX) onPick(pickAt(...localPoint(event)));
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse' || event.buttons !== 0) return;
    hovering = true;
    if (hoverQueued) return;
    hoverQueued = true;
    requestAnimationFrame(() => {
      hoverQueued = false;
      if (!hovering) return;
      const hit = pickAt(...localPoint(event));
      canvas.style.cursor = hit ? 'pointer' : '';
      onHover(hit, event.clientX, event.clientY);
    });
  });
  canvas.addEventListener('pointerleave', () => {
    hovering = false;
    canvas.style.cursor = '';
    onHover(null, 0, 0);
  });
}

/**
 * @param {object} options
 * @param {HTMLCanvasElement} options.canvas
 * @param {HTMLElement} options.labelLayer
 * @param {object} options.data
 * @param {(selection: object|null) => void} options.onPick
 * @param {(selection: object|null, x: number, y: number) => void} options.onHover
 * @param {(error: Error) => void} options.onError
 * @param {() => number} [options.getInsetLeft] width in px covered by UI on the left
 */
export function createView({ canvas, labelLayer, data, onPick, onHover, onError, getInsetLeft = () => 0 }) {
  const { heightmap } = data;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 30, 160000);
  const controls = new MapControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.minDistance = MIN_DISTANCE;
  controls.maxDistance = MAX_DISTANCE;
  controls.maxPolarAngle = MAX_POLAR;
  controls.zoomToCursor = true;

  let frame = 0;
  const invalidate = () => {
    if (!frame) frame = requestAnimationFrame(render);
  };

  const terrain = createTerrain(data, {
    maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
    onUpdate: invalidate,
    onError,
  });
  const features = createFeatures(data);
  const labels = createLabels(labelLayer, data);
  scene.add(terrain.object, features.object);

  const size = { width: 1, height: 1 };
  const tweens = new Set();

  /** Starts a tween; `channel` lets a new tween replace the previous one of its kind. */
  function tween(channel, duration, step) {
    for (const item of tweens) if (item.channel === channel) tweens.delete(item);
    if (reducedMotion || duration === 0) {
      step(1);
      invalidate();
      return;
    }
    tweens.add({ channel, start: performance.now(), duration, step });
    invalidate();
  }

  function stopTweens(channel) {
    for (const item of tweens) if (item.channel === channel) tweens.delete(item);
  }

  function runTweens(now) {
    for (const item of tweens) {
      const t = Math.min(Math.max((now - item.start) / item.duration, 0), 1);
      item.step(easeInOut(t));
      if (t >= 1) tweens.delete(item);
    }
  }

  function keepAboveGround() {
    const target = controls.target;
    const gap = heightmap.sample(target.x, target.z) - target.y;
    target.y += gap * 0.2;
    const floor = heightmap.sample(camera.position.x, camera.position.z) + MIN_CAMERA_CLEARANCE_M;
    if (camera.position.y < floor) camera.position.y = floor;
    return Math.abs(gap) > TARGET_SETTLE_M;
  }

  function render(now) {
    frame = 0;
    runTweens(now);
    const moved = controls.update();
    const settling = keepAboveGround();
    renderer.render(scene, camera);
    labels.update(camera, size.width, size.height);
    if (moved || settling || tweens.size > 0) invalidate();
  }

  function resize() {
    const { clientWidth, clientHeight } = canvas.parentElement;
    size.width = Math.max(clientWidth, 1);
    size.height = Math.max(clientHeight, 1);
    renderer.setSize(size.width, size.height, false);
    camera.aspect = size.width / size.height;
    // Shift the optical centre so the map is centred in the area the panel leaves free.
    const inset = getInsetLeft();
    if (inset > 0) camera.setViewOffset(size.width, size.height, -inset / 2, 0, size.width, size.height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    invalidate();
  }
  new ResizeObserver(resize).observe(canvas.parentElement);

  /** Moves the camera to look at `center` from `distance`, keeping or setting the heading. */
  function flyTo(center, distance, { azimuth, polar = FLY_POLAR, duration = FLY_MS } = {}) {
    const offset = camera.position.clone().sub(controls.target);
    const heading = azimuth ?? Math.atan2(offset.x, offset.z);
    const clamped = THREE.MathUtils.clamp(distance, MIN_DISTANCE, MAX_DISTANCE);
    const toTarget = new THREE.Vector3(center.x, heightmap.sample(center.x, center.z), center.z);
    const toCamera = new THREE.Vector3()
      .setFromSphericalCoords(clamped, polar, heading)
      .add(toTarget);
    const fromTarget = controls.target.clone();
    const fromCamera = camera.position.clone();
    tween('camera', duration, (t) => {
      controls.target.lerpVectors(fromTarget, toTarget, t);
      camera.position.lerpVectors(fromCamera, toCamera, t);
    });
  }

  const home = data.places.find((place) => place.name === 'Val Thorens') ?? { x: 0, z: 0 };
  const flyHome = (duration) =>
    // Seen from the north, looking up the valley towards the glaciers.
    flyTo(new THREE.Vector3(home.x, 0, home.z - 600), HOME_DISTANCE, {
      azimuth: Math.PI,
      polar: THREE.MathUtils.degToRad(64),
      duration,
    });

  bindPointer(canvas, {
    pickAt: (x, y) => features.pick(x, y, camera, size.width, size.height),
    onPick,
    onHover,
  });
  controls.addEventListener('start', () => stopTweens('camera'));
  // The view only draws on demand, so every camera change must ask for a frame.
  controls.addEventListener('change', invalidate);

  resize();
  flyHome(0);

  // "You are here" marker. Drawn over the terrain so a ridge never hides it.
  const userMarker = makeMarkers([0, 0, 0], { texture: markerTexture(USER_COLOR), size: USER_MARKER_PX, order: 9 });
  userMarker.material.depthTest = false;
  userMarker.frustumCulled = false;
  userMarker.visible = false;
  scene.add(userMarker);

  let winter = 1;
  return {
    /** @param {{x: number, z: number}|null} point shows, moves or hides the user's position */
    setUserPosition(point) {
      userMarker.visible = Boolean(point);
      if (point) {
        const y = heightmap.sample(point.x, point.z) + USER_LIFT_M;
        userMarker.geometry.attributes.position.setXYZ(0, point.x, y, point.z);
        userMarker.geometry.attributes.position.needsUpdate = true;
      }
      invalidate();
    },
    flyToPoint: (x, z) => flyTo(new THREE.Vector3(x, 0, z), USER_VIEW_DISTANCE),
    setSeason(season) {
      const from = winter;
      const to = season === 'winter' ? 1 : 0;
      tween('season', SEASON_MS, (t) => {
        winter = from + (to - from) * t;
        terrain.setWinter(winter);
      });
    },
    /** @param {number[]|null} direction unit vector towards the sun, or null for neutral light */
    setSun(direction) {
      terrain.setSun(direction);
      invalidate();
    },
    setSelected(selected) {
      features.setHighlight(selected);
      invalidate();
    },
    /** @param {Set<string>} closed keys of the pistes and lifts to draw as closed */
    setClosed(closed) {
      features.setClosed(closed);
      invalidate();
    },
    setLayerVisibility(isVisible) {
      features.setLayerVisibility(isVisible);
      labels.setLayerVisibility(isVisible);
      invalidate();
    },
    /** Frames one or more features given as "piste:12" / "lift:3" keys. */
    flyToFeatures(keys) {
      const bounds = features.boundsOf(keys);
      if (bounds) flyTo(bounds.center, Math.max(bounds.radius * 3.4, 1800));
    },
    flyHome: () => flyHome(FLY_MS),
    flyOverview: () => flyTo(new THREE.Vector3(0, 0, 0), OVERVIEW_DISTANCE, { azimuth: Math.PI }),
    zoomBy(factor) {
      const distance = camera.position.distanceTo(controls.target) * factor;
      const polar = controls.getPolarAngle();
      flyTo(controls.target, distance, { polar, duration: 350 });
    },
    rotateBy(angle) {
      const azimuth = controls.getAzimuthalAngle() + angle;
      const polar = controls.getPolarAngle();
      flyTo(controls.target, camera.position.distanceTo(controls.target), { azimuth, polar, duration: 450 });
    },
    faceNorth() {
      const polar = controls.getPolarAngle();
      flyTo(controls.target, camera.position.distanceTo(controls.target), { azimuth: 0, polar, duration: 600 });
    },
  };
}
