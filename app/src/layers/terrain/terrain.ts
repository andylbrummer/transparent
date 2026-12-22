/**
 * The land round the place, drawn while the eye is over it: from a few hundred metres up, where the ground stops
 * being the glass one stands on, to where the map of the globe (globe.ts) has taken over.
 *
 * It hides its own far slopes, so it needs a depth buffer, which is otherwise the slabs' (render/slab-depth.ts). It is
 * drawn right after the globe, among the opaque things though it blends, and wipes the depth it wrote before the
 * slabs write theirs.
 */

import * as THREE from 'three';
import { EARTH_RADIUS_M } from '@transparent-earth/core';
import { EYE_LIFT, logRamp } from '../../render/eye-lift';
import { RENDER_ORDER } from '../../render/order';
import { layeredSampler } from '../../render/skyline';
import { loadMosaic } from '../../render/skyline-loader';
import type { SurfacePosition } from '../../sensors';
import type { LayerContext, LayerInstance } from '../types';
import { RELIEF, buildRelief, type ReliefMesh } from './relief';

/** Tiles from fine to coarse: 30 m a pixel close by, 130 m over the near hills, 1 km out to the edge (at 30 degrees). */
const LEVELS = [
  { z: 12, radiusM: 6_000 },
  { z: 10, radiusM: 25_000 },
  { z: 7, radiusM: RELIEF.radiusM },
] as const;
const FULL_OPACITY = 0.92;
/** A fix wanders: the land is made again only for a place this far from the last. */
const MOVED_M = 500;
/** Tiles that failed are asked for again after this long. */
const RETRY_MS = 20_000;

/** How much of the land shows with the eye at a height: none on the ground or under it, all from 1 to 40 km, none from 150 km. */
export function terrainShown(heightM: number): number {
  return logRamp(heightM, 200, 1_000) * (1 - logRamp(heightM, 40_000, 150_000));
}

/** How much more steeply slopes are shaded than they are: a plain's 2 % slopes would otherwise not show. */
export function shadingGain(reliefM: number): number {
  return Math.min(12, Math.max(1, 1_800 / Math.max(1, reliefM)));
}

const VERTEX_SHADER = `
  attribute vec4 aLand;
  uniform float uDepthBias;
  varying vec4 vLand;
  varying float vDistance;
  void main() {
    vLand = aLand;
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    vDistance = length(viewPosition.xyz);
    gl_Position = projectionMatrix * viewPosition;
    // The camera's own range leaves no precision here: a logarithm of the distance, 10 m to 4000 km.
    float depth = clamp(log2(max(-viewPosition.z, 10.0) / 10.0) / log2(4.0e5), 0.0, 1.0) - uDepthBias;
    gl_Position.z = (2.0 * depth - 1.0) * gl_Position.w;
  }
`;

const DEPTH_FRAGMENT_SHADER = `
  void main() { gl_FragColor = vec4(0.0); }
`;

const COLOR_FRAGMENT_SHADER = `
  uniform float uOpacity;
  uniform float uShadingGain;
  varying vec4 vLand;
  varying float vDistance;

  vec3 heightColor(float h) {
    vec3 c = mix(vec3(0.30, 0.47, 0.28), vec3(0.55, 0.60, 0.34), smoothstep(0.0, 500.0, h));
    c = mix(c, vec3(0.69, 0.55, 0.36), smoothstep(400.0, 1500.0, h));
    c = mix(c, vec3(0.57, 0.45, 0.37), smoothstep(1500.0, 3000.0, h));
    return mix(c, vec3(0.95), smoothstep(3000.0, 4800.0, h));
  }

  // 1 on a contour, 0 away from it; gone beyond a distance where they would crowd, and on cliffs.
  float contour(float h, float interval, float widthPx, float goneM) {
    float perPixel = max(fwidth(h), 1.0e-5);
    float distancePx = abs(mod(h + 0.5 * interval, interval) - 0.5 * interval) / perPixel;
    return (1.0 - smoothstep(widthPx * 0.5, widthPx * 0.5 + 1.0, distancePx)) 
      * smoothstep(2.0, 5.0, interval / perPixel) * (1.0 - smoothstep(0.4 * goneM, goneM, vDistance));
  }

  void main() {
    float h = vLand.x;
    vec3 color;
    if (h <= 0.0) {
      color = mix(vec3(0.16, 0.36, 0.52), vec3(0.05, 0.13, 0.26), smoothstep(0.0, 3000.0, -h));
    } else {
      // Lit from the north-west, as maps are.
      vec3 normal = normalize(vec3(-vLand.yz * uShadingGain, 1.0));
      float light = dot(normal, normalize(vec3(-1.0, 1.0, 1.3)));
      color = heightColor(h) * clamp(0.36 + 0.92 * light, 0.3, 1.3);
      float lines = max(0.2 * contour(h, 20.0, 0.7, 3000.0), 0.35 * contour(h, 100.0, 0.9, 12000.0));
      lines = max(lines, 0.35 * contour(h, 500.0, 1.0, 60000.0));
      color = mix(color, vec3(0.10, 0.07, 0.04), lines);
    }
    float edge = 1.0 - smoothstep(0.65, 0.98, vLand.w / ${RELIEF.radiusM.toFixed(1)});
    gl_FragColor = vec4(color, uOpacity * edge);
  }
`;

/** Metres along the ground between two places. */
function apartM(a: SurfacePosition, b: SurfacePosition): number {
  const dLat = THREE.MathUtils.degToRad(b.lat - a.lat);
  const dLon = THREE.MathUtils.degToRad(((b.lon - a.lon + 540) % 360) - 180) * Math.cos(THREE.MathUtils.degToRad(a.lat));
  return Math.hypot(dLat, dLon) * EARTH_RADIUS_M;
}

async function loadRelief(place: SurfacePosition, signal: AbortSignal): Promise<ReliefMesh | null> {
  const mosaics = await Promise.all(LEVELS.map((level) => loadMosaic(place.lat, place.lon, level, signal)));
  return buildRelief(layeredSampler(mosaics), place.lat, place.lon, async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    signal.throwIfAborted();
  });
}

export async function createTerrainLayer(context: LayerContext): Promise<LayerInstance> {
  const depthMaterial = new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: DEPTH_FRAGMENT_SHADER,
    uniforms: { uDepthBias: { value: 0 } },
    side: THREE.DoubleSide,
    colorWrite: false,
  });
  const colorMaterial = new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: COLOR_FRAGMENT_SHADER,
    // A hair nearer than the depth pass wrote, so its own surface always passes.
    uniforms: { uDepthBias: { value: 2.0e-6 }, uOpacity: { value: 0 }, uShadingGain: { value: 2 } },
    side: THREE.DoubleSide,
    // Blended, yet drawn with the opaque things: three takes a custom blending as it is, and `transparent` only picks the queue.
    transparent: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const group = new THREE.Group();
  group.name = 'terrain';
  group.visible = false;
  const passes = [depthMaterial, colorMaterial].map((material, i) => {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    mesh.frustumCulled = false;
    mesh.renderOrder = RENDER_ORDER.globe + 0.01 * (i + 1);
    group.add(mesh);
    return mesh;
  });
  passes[1].onAfterRender = (renderer) => renderer.clearDepth();
  context.earthRoot.add(group);

  let visible = false;
  let wanted: SurfacePosition | null = null;
  let abort: AbortController | null = null;
  let ready = false;
  let retryAtMs = Infinity;

  function show(place: SurfacePosition, relief: ReliefMesh): void {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(relief.positions, 3));
    geometry.setAttribute('aLand', new THREE.BufferAttribute(relief.land, 4));
    geometry.setIndex(new THREE.BufferAttribute(relief.indices, 1));
    passes[0].geometry.dispose();
    for (const pass of passes) pass.geometry = geometry;
    colorMaterial.uniforms.uShadingGain.value = shadingGain(relief.reliefM);
    // The mesh is small beside the Earth: held from its own centre, float32 keeps it to the millimetre.
    const lat = THREE.MathUtils.degToRad(place.lat);
    const lon = THREE.MathUtils.degToRad(place.lon);
    group.position.set(Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)).multiplyScalar(EARTH_RADIUS_M);
    ready = true;
  }

  function follow(place: SurfacePosition): void {
    const nowMs = performance.now();
    if (wanted && apartM(wanted, place) < MOVED_M && nowMs < retryAtMs) return;
    abort?.abort();
    const mine = (abort = new AbortController());
    wanted = place;
    ready = false;
    retryAtMs = Infinity;
    loadRelief(place, mine.signal).then(
      (relief) => {
        if (mine.signal.aborted) return;
        if (relief) show(place, relief);
        else retryAtMs = performance.now() + RETRY_MS;
      },
      (error: unknown) => {
        if (mine.signal.aborted) return;
        console.warn('terrain:', error);
        retryAtMs = performance.now() + RETRY_MS;
      },
    );
  }

  return {
    setVisible(next) {
      visible = next;
      if (next) return;
      group.visible = false;
      EYE_LIFT.groundCover = 0;
    },
    update({ camera, position }) {
      const shown = terrainShown(camera.position.length() - EARTH_RADIUS_M);
      // Fetched only for an eye that is there to see it.
      if (shown > 0) follow(position);
      group.visible = visible && ready && shown > 0;
      EYE_LIFT.groundCover = group.visible ? shown : 0;
      colorMaterial.uniforms.uOpacity.value = shown * FULL_OPACITY;
    },
    dispose() {
      abort?.abort();
      EYE_LIFT.groundCover = 0;
      group.removeFromParent();
      passes[0].geometry.dispose();
      depthMaterial.dispose();
      colorMaterial.dispose();
    },
  };
}
