/**
 * What draws everything here that is a sheet in the rock - a fault, the top of an aquifer - with a line at every so many
 * metres of depth. A sheet hides the sheets behind it: glass over glass over glass, thirty deep under Los Angeles, is fog.
 * So it is drawn as the land is (layers/terrain): in a depth pass and a colour pass with a depth of their own, wiped before
 * the slabs write theirs, and blended over what was drawn before.
 */

import * as THREE from 'three';
import { EYE_SHIFT_GLSL, type NearEyes } from '../../render/near-eyes';
import { RENDER_ORDER } from '../../render/order';

const VERTEX_SHADER = `
  attribute vec3 aColor;
  // Metres over the sea.
  attribute float aElevation;
  ${EYE_SHIFT_GLSL}
  varying vec3 vColor;
  varying float vElevation;
  uniform float uDepthBias;
  varying vec3 vView;
  void main() {
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    viewPosition.xyz += uEyeShift;
    vColor = aColor;
    vElevation = aElevation;
    vView = viewPosition.xyz;
    gl_Position = projectionMatrix * viewPosition;
    // A logarithm of the distance, 10 m to 4000 km: the camera's own range leaves no precision here.
    float depth = clamp(log2(max(-viewPosition.z, 10.0) / 10.0) / log2(4.0e5) - uDepthBias, 0.0, 1.0);
    gl_Position.z = (2.0 * depth - 1.0) * gl_Position.w;
  }
`;

/** Right by the eye a sheet would fill the view: it opens there, a hole one is looking through. */
const NEAR_HOLE_GLSL = `
  float shownAt(float distanceM, float reachM, float holeM) {
    return smoothstep(0.4 * holeM, holeM, distanceM) * (1.0 - smoothstep(0.6, 1.0, distanceM / reachM));
  }
`;

const DEPTH_FRAGMENT_SHADER = `
  uniform float uReachM;
  uniform float uHoleM;
  varying vec3 vView;
  ${NEAR_HOLE_GLSL}
  void main() {
    if (shownAt(length(vView), uReachM, uHoleM) < 0.5) discard;
    gl_FragColor = vec4(0.0);
  }
`;

const FRAGMENT_SHADER = `
  uniform float uHoleM;
  ${NEAR_HOLE_GLSL}
  uniform float uOpacity;
  uniform float uIntervalM;
  uniform float uReachM;
  varying vec3 vColor;
  varying float vElevation;
  varying vec3 vView;
  void main() {
    float distanceM = length(vView);
    vec3 normal = normalize(cross(dFdx(vView), dFdy(vView)));
    float facing = abs(dot(normal, vView / distanceM));
    float perPixel = max(fwidth(vElevation), 1.0e-4);
    float line = 1.0 - smoothstep(0.4, 1.4, abs(mod(vElevation + 0.5 * uIntervalM, uIntervalM) - 0.5 * uIntervalM) / perPixel);
    line *= smoothstep(3.0, 8.0, uIntervalM / perPixel);
    float alpha = max(uOpacity, 0.6 * line) * shownAt(distanceM, uReachM, uHoleM);
    // Lit from the eye: a sheet seen edge on is dark, so its bends and its neighbours tell apart.
    gl_FragColor = vec4(vColor * (mix(0.22, 0.85, facing) + 0.3 * line), alpha);
    #include <colorspace_fragment>
  }
`;

export interface SheetGeometry {
  readonly positions: Float32Array;
  readonly colors: Float32Array;
  readonly elevations: Float32Array;
  readonly indices: Uint32Array;
}

export interface SheetStyle {
  /** Of the glass, 0 to 1, seen square on. */
  readonly opacity: number;
  /** A line at every so many metres of height. */
  readonly intervalM: number;
  /** Gone by this far from the eye. */
  readonly reachM: number;
  /** It opens this close to the eye. */
  readonly holeM: number;
  /** Drawn after the land; a layer's own place among the sheets, 0 to 9. */
  readonly order: number;
}

/** The sheets of one layer, which hide each other: the two passes, to be drawn in this order. */
export function sheetPasses(sheet: SheetGeometry, style: SheetStyle, nearEyes: NearEyes): { readonly meshes: readonly THREE.Mesh[]; dispose(): void } {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(sheet.positions, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(sheet.colors, 3));
  geometry.setAttribute('aElevation', new THREE.BufferAttribute(sheet.elevations, 1));
  geometry.setIndex(new THREE.BufferAttribute(sheet.indices, 1));
  const uniforms = {
    uEyeShift: nearEyes.uEyeShift,
    uOpacity: { value: style.opacity },
    uIntervalM: { value: style.intervalM },
    uReachM: { value: style.reachM },
    uHoleM: { value: style.holeM },
  };
  const depth = new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: DEPTH_FRAGMENT_SHADER,
    uniforms: { ...uniforms, uDepthBias: { value: 0 } },
    side: THREE.DoubleSide,
    colorWrite: false,
  });
  const color = new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    // A hair nearer than the depth pass wrote, so its own surface always passes.
    uniforms: { ...uniforms, uDepthBias: { value: 2.0e-6 } },
    side: THREE.DoubleSide,
    // Blended, yet drawn with the opaque things, before the slabs: as in layers/terrain.
    transparent: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const meshes = [depth, color].map((material, i) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = RENDER_ORDER.globe + 0.03 + 0.002 * style.order + 0.001 * i;
    return mesh;
  });
  meshes[1].onAfterRender = (renderer) => renderer.clearDepth();
  return {
    meshes,
    dispose() {
      geometry.dispose();
      depth.dispose();
      color.dispose();
    },
  };
}

/** Several sheets as one, so that they hide each other. */
export function joinSheets(sheets: readonly SheetGeometry[]): SheetGeometry {
  const join = (arrays: readonly Float32Array[]): Float32Array => {
    const out = new Float32Array(arrays.reduce((sum, array) => sum + array.length, 0));
    let at = 0;
    for (const array of arrays) {
      out.set(array, at);
      at += array.length;
    }
    return out;
  };
  const indices = new Uint32Array(sheets.reduce((sum, sheet) => sum + sheet.indices.length, 0));
  let at = 0;
  let vertices = 0;
  for (const sheet of sheets) {
    for (const index of sheet.indices) indices[at++] = index + vertices;
    vertices += sheet.elevations.length;
  }
  return { positions: join(sheets.map((s) => s.positions)), colors: join(sheets.map((s) => s.colors)), elevations: join(sheets.map((s) => s.elevations)), indices };
}
