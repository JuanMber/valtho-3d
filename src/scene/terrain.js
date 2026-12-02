// Terrain: one mesh per chunk, textured with the orthophoto and shaded as
// summer (photo) or winter (procedural snow that spares forest and cliffs).
import * as THREE from 'three';
import { orthoUrl } from '../data.js';
import { computeShadowMask, maxElevation } from '../lib/sun.js';

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying float vHeight;
  varying float vDistance;
  varying vec2 vGround;
  void main() {
    vUv = uv;
    vGround = position.xz;
    vNormal = normal;
    vHeight = position.y;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDistance = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uMapReady;
  uniform float uWinter;
  uniform vec3 uSunDir;
  uniform vec3 uHaze;
  uniform sampler2D uShadow;
  uniform float uShadowOn;
  uniform vec2 uTerrainSize;
  varying vec2 vGround;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying float vHeight;
  varying float vDistance;

  const float SNOWLINE_LOW = 950.0;
  const float SNOWLINE_HIGH = 1500.0;

  void main() {
    vec3 normal = normalize(vNormal);
    vec3 photo = mix(vec3(0.42, 0.45, 0.4), texture2D(uMap, vUv).rgb, uMapReady);
    float lum = dot(photo, vec3(0.299, 0.587, 0.114));
    // Cast shadows come from the mask (only with sun mode on); slopes shade themselves.
    float lit = mix(1.0, texture2D(uShadow, vGround / uTerrainSize + 0.5).r, uShadowOn);
    float sun = max(dot(normal, uSunDir), 0.0) * lit;

    // Summer: the photo already has its own light, so shade it only gently.
    vec3 summer = photo * (mix(0.78, 0.52, uShadowOn) + mix(0.42, 0.9, uShadowOn) * sun);

    // Winter: snow everywhere except dark-green forest, cliffs and valley floors.
    float greenness = photo.g - max(photo.r, photo.b);
    float forest = smoothstep(0.0, 0.05, greenness) * smoothstep(0.34, 0.16, lum);
    float cliff = smoothstep(0.74, 0.5, normal.y);
    float altitude = smoothstep(SNOWLINE_LOW, SNOWLINE_HIGH, vHeight);
    float cover = altitude * (1.0 - 0.85 * forest) * (1.0 - 0.8 * cliff);
    vec3 shadowTint = vec3(0.60, 0.69, 0.84) * mix(1.0, 0.8, uShadowOn);
    vec3 shade = mix(shadowTint, vec3(1.0, 0.985, 0.96), sun);
    vec3 snow = shade * (0.9 + 0.12 * lum);
    vec3 bare = mix(vec3(lum), photo, 0.45) * (0.62 + 0.4 * sun);
    vec3 winter = mix(bare, snow, cover);

    vec3 color = mix(summer, winter, uWinter);
    float haze = smoothstep(9000.0, 70000.0, vDistance) * 0.85;
    gl_FragColor = vec4(mix(color, uHaze, haze), 1.0);
    #include <colorspace_fragment>
  }
`;

const DEFAULT_SUN = new THREE.Vector3(0.45, 0.7, 0.55).normalize();
const SHADOW_STRIDE = 2;
export const HAZE = { winter: new THREE.Color('#c9d6e2'), summer: new THREE.Color('#bfd3e6') };

function buildIndex(cells) {
  const index = new Uint16Array(cells * cells * 6);
  const row = cells + 1;
  let o = 0;
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const a = j * row + i;
      index.set([a, a + row, a + 1, a + 1, a + row, a + row + 1], o);
      o += 6;
    }
  }
  return new THREE.BufferAttribute(index, 1);
}

function buildChunkGeometry(heightmap, cells, cx, cy, index) {
  const row = cells + 1;
  const positions = new Float32Array(row * row * 3);
  const normals = new Float32Array(row * row * 3);
  const uvs = new Float32Array(row * row * 2);
  for (let j = 0; j < row; j++) {
    for (let i = 0; i < row; i++) {
      const c = cx * cells + i;
      const r = cy * cells + j;
      const v = j * row + i;
      positions.set(
        [c * heightmap.cellX - heightmap.width / 2, heightmap.node(c, r), r * heightmap.cellZ - heightmap.depth / 2],
        v * 3,
      );
      normals.set(heightmap.normalAt(c, r), v * 3);
      uvs.set([i / cells, 1 - j / cells], v * 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * @param {{heightmap: object, meta: {nx: number, ny: number, cols: number}}} data
 * @param {{maxAnisotropy: number, onUpdate: () => void, onError: (error: Error) => void}} options
 */
export function createTerrain(data, { maxAnisotropy, onUpdate, onError }) {
  const { heightmap, meta } = data;
  const cells = (meta.cols - 1) / meta.nx;
  const group = new THREE.Group();
  const shared = {
    uWinter: { value: 1 },
    uSunDir: { value: DEFAULT_SUN.clone() },
    uShadow: { value: null },
    uShadowOn: { value: 0 },
    uTerrainSize: { value: new THREE.Vector2(heightmap.width, heightmap.depth) },
    uHaze: { value: HAZE.winter.clone() },
  };
  const index = buildIndex(cells);
  const loader = new THREE.TextureLoader();
  let failed = 0;
  const highest = maxElevation(heightmap);

  for (let cy = 0; cy < meta.ny; cy++) {
    for (let cx = 0; cx < meta.nx; cx++) {
      const uniforms = { ...shared, uMap: { value: null }, uMapReady: { value: 0 } };
      const material = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        polygonOffset: true,
        polygonOffsetFactor: 1.5,
        polygonOffsetUnits: 1.5,
      });
      group.add(new THREE.Mesh(buildChunkGeometry(heightmap, cells, cx, cy, index), material));
      loader.load(
        orthoUrl(cx, cy),
        (texture) => {
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.anisotropy = Math.min(8, maxAnisotropy);
          uniforms.uMap.value = texture;
          uniforms.uMapReady.value = 1;
          onUpdate();
        },
        undefined,
        () => {
          failed++;
          if (failed === 1) onError(new Error('No se pudieron cargar algunas imágenes del terreno'));
        },
      );
    }
  }

  return {
    object: group,
    /** @param {number} winter 0 (summer) to 1 (winter) */
    /**
     * Lights the terrain from `direction` (unit vector towards the sun) with
     * cast shadows, or restores the neutral light when null.
     * @param {number[]|null} direction
     */
    setSun(direction) {
      shared.uShadowOn.value = direction ? 1 : 0;
      if (!direction) {
        shared.uSunDir.value.copy(DEFAULT_SUN);
        return;
      }
      shared.uSunDir.value.fromArray(direction);
      const mask = computeShadowMask(heightmap, direction, { stride: SHADOW_STRIDE, maxHeight: highest });
      shared.uShadow.value?.dispose();
      const texture = new THREE.DataTexture(mask.data, mask.width, mask.height, THREE.RedFormat);
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.needsUpdate = true;
      shared.uShadow.value = texture;
    },
    setWinter(winter) {
      shared.uWinter.value = winter;
      shared.uHaze.value.lerpColors(HAZE.summer, HAZE.winter, winter);
    },
  };
}
