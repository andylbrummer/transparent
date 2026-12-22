/**
 * The land round the place and the floor of the sea, drawn from the ground itself to where the map of the globe (globe.ts) has taken over, and
 * as far down under it, where it is the ceiling, its hills and valleys seen from below. What is under it still shows
 * through: least from over it on a flat screen, more in the viewer, where depth tells the land from what is beneath.
 *
 * It hides its own far slopes, so it needs a depth buffer, which is otherwise the slabs' (render/slab-depth.ts). It is
 * drawn right after the globe, among the opaque things though it blends, and wipes the depth it wrote before the
 * slabs write theirs.
 */

import * as THREE from 'three';
import { EARTH_RADIUS_M } from '@transparent-earth/core';
import { EYE_LIFT, logRamp } from '../../render/eye-lift';
import { EYE_SHIFT_GLSL, NearEyes } from '../../render/near-eyes';
import { ecefAtDepth } from '../../render/interior';
import { RENDER_ORDER } from '../../render/order';
import { seaFloorSampler } from '../../render/skyline';
import { loadMosaic } from '../../render/skyline-loader';
import type { SurfacePosition } from '../../sensors';
import { apartM } from '../underground/place';
import type { LayerContext, LayerInstance } from '../types';
import { RELIEF, buildRelief, type ReliefMesh } from './relief';

/** Tiles from fine to coarse: 30 m a pixel close by, 130 m over the near hills, 1 km, then 2 km out to the edge (at 30 degrees). */
const LEVELS = [
  { z: 12, radiusM: 6_000 },
  { z: 10, radiusM: 25_000 },
  { z: 7, radiusM: 150_000 },
  { z: 6, radiusM: RELIEF.radiusM },
] as const;
/** How solid the land is drawn on a flat screen: over it, standing on it, and from under it. */
const OVER_OPACITY = 0.92;
const STANDING_OPACITY = 0.65;
const UNDER_OPACITY = 0.6;
/** In the viewer it is glass enough at any height to see what the wearer came to be among. */
const VIEWER_OPACITY = 0.45;
/** A fix wanders: the land is made again only for a place this far from the last. */
const MOVED_M = 500;
/** Tiles that failed are asked for again after this long. */
const RETRY_MS = 20_000;

/** How much of the land shows with the eye at a height, over the ground or under it: all to 100 km, none from 300 km. */
export function terrainShown(heightM: number): number {
  return 1 - logRamp(Math.abs(heightM), 100_000, 300_000);
}

/** How solid it is drawn then, 0 to 1. */
export function terrainOpacity(heightM: number, inViewer: boolean): number {
  const solid = heightM < 0 ? UNDER_OPACITY : STANDING_OPACITY + (OVER_OPACITY - STANDING_OPACITY) * logRamp(heightM, 200, 1_000);
  return terrainShown(heightM) * (inViewer ? VIEWER_OPACITY : solid);
}

/** How much more steeply slopes are shaded than they are: a plain's 2 % slopes would otherwise not show. */
export function shadingGain(reliefM: number): number {
  return Math.min(12, Math.max(1, 1_800 / Math.max(1, reliefM)));
}

/**
 * The same for the sea floor, wherever it is: the slope off a volcano and the slope at the edge of a shelf are there to be
 * compared, and a gain fitted to each place would draw them alike.
 */
export const SEA_FLOOR_GAIN = 4;

const VERTEX_SHADER = `
  attribute vec4 aLand;
  uniform float uDepthBias;
  ${EYE_SHIFT_GLSL}
  varying vec4 vLand;
  varying float vDistance;
  void main() {
    vLand = aLand;
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    viewPosition.xyz += uEyeShift;
    vDistance = length(viewPosition.xyz);
    gl_Position = projectionMatrix * viewPosition;
    // The camera's own range leaves no precision here: a logarithm of the distance, 10 m to 4000 km.
    // Never under 0, where the land within 10 m of the eye would be clipped away.
    float depth = clamp(log2(max(-viewPosition.z, 10.0) / 10.0) / log2(4.0e5) - uDepthBias, 0.0, 1.0);
    gl_Position.z = (2.0 * depth - 1.0) * gl_Position.w;
  }
`;

const DEPTH_FRAGMENT_SHADER = `
  void main() { gl_FragColor = vec4(0.0); }
`;

const COLOR_FRAGMENT_SHADER = `
  uniform float uOpacity;
  uniform float uShadingGain;
  // Lowest land nearby and its relief, metres: flat country is told apart by its own highs and lows.
  uniform vec2 uLocalRange;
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

  // Lit from the north-west, as maps are.
  float light(vec2 slope) {
    return dot(normalize(vec3(-slope, 1.0)), normalize(vec3(-1.0, 1.0, 1.3)));
  }

  void main() {
    float h = vLand.x;
    vec3 color;
    if (h <= 0.0) {
      // The shelf pale, the slope below it blue, the deep floor dark: the shelf's edge is near 150 m wherever it is.
      color = mix(vec3(0.50, 0.72, 0.74), vec3(0.27, 0.55, 0.70), smoothstep(0.0, 200.0, -h));
      color = mix(color, vec3(0.15, 0.32, 0.60), smoothstep(150.0, 2000.0, -h));
      color = mix(color, vec3(0.13, 0.17, 0.42), smoothstep(2000.0, 5500.0, -h));
      color *= clamp(0.36 + 0.92 * light(vLand.yz * ${SEA_FLOOR_GAIN.toFixed(1)}), 0.25, 1.4);
      float lines = max(0.3 * contour(h, 100.0, 0.8, 30000.0), 0.35 * contour(h, 1000.0, 1.0, 400000.0));
      color = mix(color, vec3(0.02, 0.04, 0.10), lines);
    } else {
      color = heightColor(h);
      float local = smoothstep(0.0, 1.0, (h - uLocalRange.x) / max(uLocalRange.y, 1.0));
      vec3 localColor = mix(mix(vec3(0.24, 0.42, 0.36), vec3(0.56, 0.58, 0.33), smoothstep(0.0, 0.5, local)), vec3(0.74, 0.56, 0.35), smoothstep(0.5, 1.0, local));
      color = mix(localColor, color, smoothstep(300.0, 1500.0, uLocalRange.y));
      color *= clamp(0.36 + 0.92 * light(vLand.yz * uShadingGain), 0.3, 1.3);
      float lines = max(0.2 * contour(h, 20.0, 0.7, 3000.0), 0.35 * contour(h, 100.0, 0.9, 12000.0));
      lines = max(lines, 0.35 * contour(h, 500.0, 1.0, 60000.0));
      color = mix(color, vec3(0.10, 0.07, 0.04), lines);
    }
    float edge = 1.0 - smoothstep(0.65, 0.98, vLand.w / ${RELIEF.radiusM.toFixed(1)});
    gl_FragColor = vec4(color, uOpacity * edge);
  }
`;

async function loadRelief(place: SurfacePosition, signal: AbortSignal): Promise<ReliefMesh | null> {
  const mosaics = await Promise.all(LEVELS.map((level) => loadMosaic(place.lat, place.lon, level, signal)));
  return buildRelief(seaFloorSampler(mosaics), place.lat, place.lon, async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    signal.throwIfAborted();
  });
}

export async function createTerrainLayer(context: LayerContext): Promise<LayerInstance> {
  const nearEyes = new NearEyes();
  const { uEyeShift } = nearEyes;
  const depthMaterial = new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: DEPTH_FRAGMENT_SHADER,
    uniforms: { uDepthBias: { value: 0 }, uEyeShift },
    side: THREE.DoubleSide,
    colorWrite: false,
  });
  const colorMaterial = new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: COLOR_FRAGMENT_SHADER,
    // A hair nearer than the depth pass wrote, so its own surface always passes.
    uniforms: { uDepthBias: { value: 2.0e-6 }, uEyeShift, uOpacity: { value: 0 }, uShadingGain: { value: 2 }, uLocalRange: { value: new THREE.Vector2(0, 1) } },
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
    nearEyes.attach(mesh);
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
    colorMaterial.uniforms.uLocalRange.value.set(relief.lowestM, relief.reliefM);
    // The mesh is small beside the Earth: held from its own centre, float32 keeps it to the millimetre.
    ecefAtDepth(place.lon, place.lat, 0, group.position);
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
    update({ camera, position, eyes, ar }) {
      const heightM = camera.position.length() - EARTH_RADIUS_M;
      const inViewer = eyes === 2;
      // In AR the ground is the real floor, with the window cut in it.
      const opacity = ar ? 0 : terrainOpacity(heightM, inViewer);
      // Fetched only for an eye that is there to see it.
      if (opacity > 0) follow(position);
      group.visible = visible && ready && opacity > 0;
      // Land underfoot hides the far side as far as it is solid; land overhead has nothing of the Earth behind it.
      EYE_LIFT.groundCover = group.visible && heightM >= 0 ? opacity / OVER_OPACITY : 0;
      colorMaterial.uniforms.uOpacity.value = opacity;
      nearEyes.update(camera, inViewer);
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
