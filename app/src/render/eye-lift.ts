/**
 * What changes in the drawing as the eye leaves the ground, in one place, so the globe, the maps draped on it, the
 * lines, the dots and the names all change together.
 *
 * On the ground the ground is glass: what lies within a few hundred kilometres would smear over the whole view below,
 * so it is left clear, and the far side of the planet shows through. Off the ground the place underneath (or
 * overhead, from under the ground) is what the viewer went there to see: the clear zone closes, the near side of the
 * surface fills in, and the far side steps back, until from a thousand kilometres up the Earth is a globe.
 */

import type * as THREE from 'three';
import type { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

/** Strongest the near side of the surface is drawn seen from under it: a ceiling the sky and the sensors still show through. */
export const CEILING_MAX = 0.7;
/** Strength of the near side by REGIONAL_M up: a map with what lies under it still showing. */
export const NEAR_SURFACE_REGIONAL = 0.6;
/** Share of its light the far side keeps by then, seen through the near one. */
export const FAR_LIGHT_REGIONAL = 0.15;
/** Eye heights in metres: the map under the eye starts to show, is all there, and has closed into a globe. */
export const MAP_START_M = 2_000;
export const REGIONAL_M = 50_000;
export const GLOBE_M = 1_000_000;
/** Heights over which the far side first steps back: with the local relief, before the map itself. */
const FAR_FADE_M = { start: 300, end: 3_000 } as const;

/** 0 at `start`, 1 at `end`, smooth in the logarithm of the height, as the eye climbs. */
export function logRamp(heightM: number, start: number, end: number): number {
  if (!(heightM > start)) return 0;
  const t = Math.min(1, Math.log(heightM / start) / Math.log(end / start));
  return t * t * (3 - 2 * t);
}

/** How strongly the near side of the surface is drawn, 0 to 1: the ground under a raised eye, the ground over a lowered one. */
export function nearSurfaceStrength(heightM: number): number {
  const map = logRamp(Math.abs(heightM), MAP_START_M, REGIONAL_M);
  if (heightM < 0) return CEILING_MAX * map;
  return NEAR_SURFACE_REGIONAL * map + (1 - NEAR_SURFACE_REGIONAL) * logRamp(heightM, REGIONAL_M, GLOBE_M);
}

/** How much of the clear zone round the viewer is left, 1 on the ground to 0: it closes as the map under the eye appears. */
export function nearClear(heightM: number): number {
  return 1 - logRamp(Math.abs(heightM), MAP_START_M, REGIONAL_M);
}

/** The light kept by what lies on the far side of the Earth, seen past a surface shown at `surfaceShown` (0 to 1). */
export function farLight(heightM: number, surfaceShown: number): number {
  const kept = 1 - (1 - FAR_LIGHT_REGIONAL) * logRamp(heightM, FAR_FADE_M.start, FAR_FADE_M.end) - FAR_LIGHT_REGIONAL * logRamp(heightM, REGIONAL_M, GLOBE_M);
  return 1 - (1 - Math.max(0, kept)) * surfaceShown;
}

/**
 * How far the view is one of the Earth from off the ground, 0 to 1, and from 300 km up a globe's: the imagery, borders
 * and names it is read by come forward by this much, whatever is drawn on them. From under the ground too: the ceiling
 * is the map.
 */
export function globeness(heightM: number): number {
  return logRamp(Math.abs(heightM), MAP_START_M, GLOBE_M / 3);
}

/** The uniforms every shader here shares, one object each: set once a frame, read by all. As on the ground until then. */
export const EYE_LIFT = {
  uNearClear: { value: 1 },
  uFarLight: { value: 1 },
  /** Not read by a shader: the globe, the outlines and the names take it as a number. */
  globeness: 0,
  /** How solid the local terrain is drawn, 0 to 1 (layers/terrain): ground one can see hides the far side of the planet. */
  groundCover: 0,
};

/** Set for the frame: the eye's height over the ground, and how much of the Earth's surface is shown. */
export function updateEyeLift(heightM: number, surfaceShown: number): void {
  EYE_LIFT.uNearClear.value = nearClear(heightM);
  EYE_LIFT.uFarLight.value = farLight(heightM, surfaceShown) * (1 - EYE_LIFT.groundCover);
  EYE_LIFT.globeness = globeness(heightM);
}

/**
 * GLSL: the light a point of the Earth keeps where it is drawn. `world` is on the far side when the line of sight is
 * already on its way out of the Earth there: for a point on the surface, exactly when it is beyond the horizon.
 */
export const FAR_LIGHT_GLSL = `
  uniform float uFarLight;
  float farLight(vec3 world) {
    return mix(1.0, uFarLight, smoothstep(-0.03, 0.03, dot(normalize(world), normalize(world - cameraPosition))));
  }
`;

/**
 * GLSL: 0 close to the eye to 1 past `end` metres. Standing on the ground, a sheet close by fills the view and has to
 * thin; off it the same sheet is what is looked at, so the range shrinks to a tenth as the clear zone closes.
 */
export const AWAY_GLSL = `
  uniform float uNearClear;
  float away(float start, float end, float distanceM) {
    float scale = mix(0.1, 1.0, uNearClear);
    return smoothstep(start * scale, end * scale, distanceM);
  }
`;

/** Makes a screen-width line material keep only its far light on the far side (FAR_LIGHT_GLSL). Returns the material. */
export function dimLinesOnFarSide(material: LineMaterial): LineMaterial {
  const replaceOnce = (source: string, find: string, put: string): string => {
    if (source.split(find).length !== 2) throw new Error(`LineMaterial's shader has changed: "${find}"`);
    return source.replace(find, put);
  };
  const shader = material as THREE.ShaderMaterial;
  shader.vertexShader = replaceOnce(
    shader.vertexShader,
    'void main() {',
    `varying float vFarLight;
    ${FAR_LIGHT_GLSL}
    void main() {
      vFarLight = farLight((modelMatrix * vec4(position.y < 0.5 ? instanceStart : instanceEnd, 1.0)).xyz);`,
  );
  shader.fragmentShader = replaceOnce(replaceOnce(shader.fragmentShader, 'void main() {', 'varying float vFarLight;\nvoid main() {'), 'float alpha = opacity;', 'float alpha = opacity * vFarLight;');
  shader.uniforms.uFarLight = EYE_LIFT.uFarLight;
  // Opaque lines are drawn without blending: the light would be ignored.
  shader.transparent = true;
  return material;
}

/** The same for one of three's own mesh materials, by its shader chunks. Returns the material. */
export function dimMeshOnFarSide<M extends THREE.Material>(material: M): M {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFarLight = EYE_LIFT.uFarLight;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `varying float vFarLight;\n${FAR_LIGHT_GLSL}\nvoid main() {`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFarLight = farLight((modelMatrix * vec4(position, 1.0)).xyz);');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'varying float vFarLight;\nvoid main() {')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a *= vFarLight;');
  };
  return material;
}
