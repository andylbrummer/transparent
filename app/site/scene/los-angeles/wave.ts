/**
 * A seismic wave, simulated: the scalar wave equation u'' = c(z)^2 * lap(u) in a block of crust 200 km square and 50 km deep,
 * stepped on the graphics card by finite differences (second order in time and space). It spreads, bends where the rock
 * gets faster, and comes back off the surface and the bottom of the crust, because the equation says so, not a drawn ring.
 *
 * What it leaves out: rock carries two kinds of shear and one of pressure, tied together at every boundary; this has one
 * wave, at shear speed. The earthquake is a point pushing alike every way, not a slipping fault. The basins, which slow and
 * hold the shaking, are not in it. So it shows how a wave travels and not how hard the ground shook.
 *
 * Speeds: Hadley and Kanamori (1977), doi:10.1130/0016-7606(1977)88<1469:SSOTTR>2.0.CO;2, the layered crust southern
 * California's earthquakes are located with, pressure wave speeds over the square root of 3.
 */

import * as THREE from 'three';
import type { Shock } from '../flight';

export const CELLS = 192;
export const LAYERS = 48;
/** The middle of the block, kilometres east of the scene's: under Northridge's side of the city, so that its waves have room. */
export const BLOCK_EAST = -45;
/** Kilometres a cell. */
export const CELL_KM = 200 / CELLS;
const ACROSS = 8;
const DOWN = LAYERS / ACROSS;
/** Period of the pulse, seconds: its waves are then 8 cells long in the slowest rock, the fewest that travel cleanly. */
export const PERIOD_S = 2.7;

/** Shear wave speed at a depth, km/s. */
export function shearSpeed(depthKm: number): number {
  const pressure = depthKm < 5.5 ? 5.5 : depthKm < 16 ? 6.3 : depthKm < 32 ? 6.7 : 7.8;
  return pressure / Math.sqrt(3);
}

/** The longest step that stays stable in three dimensions, with a margin. */
export const STEP_S = (0.9 * CELL_KM) / (shearSpeed(100) * Math.sqrt(3));

/** The push at a moment after the earthquake: a Ricker wavelet, back at nothing after two periods. */
export function push(seconds: number): number {
  const a = (Math.PI * (seconds - PERIOD_S)) / PERIOD_S;
  return (1 - 2 * a * a) * Math.exp(-a * a);
}

const QUAD_VERTEX = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';

const STEP_FRAGMENT = `
  precision highp float;
  precision highp sampler2D;
  uniform sampler2D uState;
  // Squared speed times (step / cell)^2, a value a layer.
  uniform float uCourant[${String(LAYERS)}];
  uniform vec3 uSource;
  uniform float uPush;
  const int N = ${String(CELLS)};
  const int L = ${String(LAYERS)};
  const int A = ${String(ACROSS)};
  float at(ivec3 p) {
    return texelFetch(uState, ivec2(p.x + (p.z % A) * N, p.y + (p.z / A) * N), 0).r;
  }
  void main() {
    ivec2 px = ivec2(gl_FragCoord.xy);
    ivec3 p = ivec3(px.x % N, px.y % N, px.x / N + (px.y / N) * A);
    vec2 state = texelFetch(uState, px, 0).rg;
    float u = state.r;
    // The surface is free: what is over it mirrors what is under. The sides and the bottom swallow what reaches them.
    float sum = (p.x > 0 ? at(p - ivec3(1, 0, 0)) : 0.0) + (p.x < N - 1 ? at(p + ivec3(1, 0, 0)) : 0.0)
      + (p.y > 0 ? at(p - ivec3(0, 1, 0)) : 0.0) + (p.y < N - 1 ? at(p + ivec3(0, 1, 0)) : 0.0)
      + (p.z > 0 ? at(p - ivec3(0, 0, 1)) : u) + (p.z < L - 1 ? at(p + ivec3(0, 0, 1)) : 0.0);
    float next = 2.0 * u - state.g + uCourant[p.z] * (sum - 6.0 * u);
    vec3 off = vec3(p) + 0.5 - uSource;
    next += uPush * exp(-dot(off, off) / 2.0);
    float edge = float(min(min(p.x, N - 1 - p.x), min(p.y, N - 1 - p.y)));
    edge = min(edge, float(L - 1 - p.z) * 1.6);
    float lost = max(0.0, 1.0 - edge / 16.0);
    float keep = exp(-0.06 * lost * lost);
    gl_FragColor = vec4(next * keep, u * keep, 0.0, 1.0);
  }
`;

/** Between two steps, in a texture that every card can smooth between cells. */
const SHOW_FRAGMENT = `
  precision highp float;
  precision highp sampler2D;
  uniform sampler2D uState;
  uniform float uShare;
  void main() {
    vec2 state = texelFetch(uState, ivec2(gl_FragCoord.xy), 0).rg;
    gl_FragColor = vec4(mix(state.g, state.r, uShare), 0.0, 0.0, 1.0);
  }
`;

/** The most earthquakes in a flight. */
export const SHOCKS = 4;
/** What a crest of the first earthquake's wave times its kilometres from there comes to, turned to 1. */
const EVEN = 0.9;

/** Reads the wave at a place in the scene, kilometres east, up and south: 0 outside the block. */
export const WAVE_GLSL = `
  uniform sampler2D uWave;
  uniform float uWaveOn;
  float waveLayer(vec2 at, float layer) {
    vec2 inTile = clamp(at, 0.5 / ${CELLS.toFixed(1)}, 1.0 - 0.5 / ${CELLS.toFixed(1)});
    return texture2D(uWave, (vec2(mod(layer, ${ACROSS.toFixed(1)}), floor(layer / ${ACROSS.toFixed(1)})) + inTile) / vec2(${ACROSS.toFixed(1)}, ${DOWN.toFixed(1)})).r;
  }
  float wave(vec3 km) {
    vec2 at = (km.xz - vec2(${BLOCK_EAST.toFixed(1)}, 0.0)) / 200.0 + 0.5;
    float layer = -km.y / ${CELL_KM.toFixed(6)} - 0.5;
    if (uWaveOn < 0.5 || at.x < 0.0 || at.y < 0.0 || at.x > 1.0 || at.y > 1.0 || layer > ${(LAYERS - 1).toFixed(1)}) return 0.0;
    layer = max(layer, 0.0);
    float under = floor(layer);
    return mix(waveLayer(at, under), waveLayer(at, min(under + 1.0, ${(LAYERS - 1).toFixed(1)})), layer - under);
  }
  uniform vec3 uShocks[${String(SHOCKS)}];
  uniform int uStruck;
  // A wave thins as it spreads, as one over the way it has come. Drawn, it is given that back, or only its birth would be seen: 1 is
  // about the crest of the first earthquake's wave, however far out.
  float crest(vec3 km) {
    float way = 200.0;
    for (int i = 0; i < ${String(SHOCKS)}; i++) if (i < uStruck) way = min(way, distance(km, uShocks[i]));
    return wave(km) * max(way, 3.0) * ${EVEN.toFixed(3)};
  }
`;

export class WaveField {
  readonly uniforms = { uWave: { value: null as THREE.Texture | null }, uWaveOn: { value: 0 }, uShocks: { value: [] as THREE.Vector3[] }, uStruck: { value: 0 } };
  private readonly states: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly shown: THREE.WebGLRenderTarget;
  private readonly step: THREE.ShaderMaterial;
  private readonly show: THREE.ShaderMaterial;
  private readonly quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly camera = new THREE.Camera();
  /** Steps taken since the earthquake; -1 with nothing in the block. */
  private taken = -1;

  /** `rate` is how many seconds of the wave pass in one of the flight's. */
  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly shocks: readonly Shock[], private readonly rate: number) {
    if (!renderer.getContext().getExtension('EXT_color_buffer_float')) throw new Error('no float textures to simulate in');
    const target = (type: THREE.TextureDataType, filter: THREE.MagnificationTextureFilter, format: THREE.PixelFormat): THREE.WebGLRenderTarget =>
      new THREE.WebGLRenderTarget(CELLS * ACROSS, CELLS * DOWN, { type, format, minFilter: filter, magFilter: filter, depthBuffer: false });
    this.states = [target(THREE.FloatType, THREE.NearestFilter, THREE.RGFormat), target(THREE.FloatType, THREE.NearestFilter, THREE.RGFormat)];
    this.shown = target(THREE.HalfFloatType, THREE.LinearFilter, THREE.RedFormat);
    const courant = Array.from({ length: LAYERS }, (_, k) => ((shearSpeed((k + 0.5) * CELL_KM) * STEP_S) / CELL_KM) ** 2);
    this.step = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERTEX,
      fragmentShader: STEP_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uState: { value: null },
        uCourant: { value: courant },
        uSource: { value: new THREE.Vector3() },
        uPush: { value: 0 },
      },
    });
    this.show = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERTEX, fragmentShader: SHOW_FRAGMENT, depthTest: false, depthWrite: false, uniforms: { uState: { value: null }, uShare: { value: 1 } },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.step);
    this.quad.frustumCulled = false;
    this.uniforms.uWave.value = this.shown.texture;
    this.uniforms.uShocks.value = Array.from({ length: SHOCKS }, (_, i) => new THREE.Vector3(...(shocks[i] ?? shocks[0]).from));
  }

  /** The shock pushing `seconds` into the wave, and how hard: they are far enough apart that no two push at once. */
  private pushAt(seconds: number): number {
    const { shocks, rate } = this;
    const since = (shock: Shock): number => seconds - (shock.at - shocks[0].at) * rate;
    const shock = shocks.filter((each) => since(each) >= 0).at(-1) ?? shocks[0];
    const [east, up, south] = shock.from;
    (this.step.uniforms.uSource.value as THREE.Vector3).set((east - BLOCK_EAST) / CELL_KM + CELLS / 2, south / CELL_KM + CELLS / 2, -up / CELL_KM);
    return shock.push * push(since(shock));
  }

  /** The block as it is `t` seconds into the flight; before the first shock, still. */
  update(t: number): void {
    const seconds = (t - this.shocks[0].at) * this.rate;
    this.uniforms.uWaveOn.value = seconds < 0 ? 0 : 1;
    this.uniforms.uStruck.value = this.shocks.filter((shock) => t >= shock.at).length;
    if (seconds < 0) return;
    const { renderer } = this;
    const target = renderer.getRenderTarget();
    const wanted = Math.ceil(seconds / STEP_S);
    if (this.taken < 0 || wanted < this.taken) {
      for (const state of this.states) {
        renderer.setRenderTarget(state);
        renderer.setClearColor(0x000000, 0);
        renderer.clear(true, false, false);
      }
      this.taken = 0;
    }
    this.quad.material = this.step;
    for (; this.taken < wanted; this.taken++) {
      this.step.uniforms.uState.value = this.states[0].texture;
      this.step.uniforms.uPush.value = this.pushAt(this.taken * STEP_S);
      renderer.setRenderTarget(this.states[1]);
      renderer.render(this.quad, this.camera);
      this.states.reverse();
    }
    this.quad.material = this.show;
    this.show.uniforms.uState.value = this.states[0].texture;
    this.show.uniforms.uShare.value = 1 - (wanted - seconds / STEP_S);
    renderer.setRenderTarget(this.shown);
    renderer.render(this.quad, this.camera);
    renderer.setRenderTarget(target);
  }

  dispose(): void {
    for (const each of [...this.states, this.shown, this.step, this.show, this.quad.geometry]) each.dispose();
  }
}
