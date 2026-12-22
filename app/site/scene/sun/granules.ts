/**
 * The Sun's granulation, simulated: hot gas rising, cooling where it meets the dark and falling back in narrow lanes.
 *
 * What is solved, on the graphics card, is the flow of a layer of gas 1,500 km deep under the Sun's own gravity: the
 * momentum equation with buoyancy, the transport of heat, and the anelastic condition div(rho u) = 0, in which the gas
 * thins upward as the Sun's does. That thinning is what makes rising gas spread and sets the size of a granule. The top
 * cools by shining; the bottom is kept hot. Nothing in it says what a granule looks like.
 *
 * What it leaves out: how light really passes through the gas (a fixed cooling time stands for it), sound, magnetism,
 * and whatever is smaller than a cell. A research code with all of that is Stein and Nordlund's (1998,
 * doi:10.1086/305678).
 *
 * Kilometres and seconds. The layers lie side by side in one texture; z = 0 is the bottom.
 */

import * as THREE from 'three';
import { Passes, field } from './gpu';

/** Side of a cell, km. */
export const CELL_KM = 64;
export const LAYERS = 24;
const COLUMNS = 6;
const ROWS = LAYERS / COLUMNS;
/** Seconds of the Sun's time in a step. */
export const STEP_S = 12;
/** Enough to forget the noise it starts from: two or three lifetimes of a granule. */
const SPIN_UP_STEPS = 200;
/** A jump starts from the nearest state kept before it, so it never has more than this many steps to catch up. */
const KEEP_EVERY = 20;
const PRESSURE_ROUNDS = 12;

const ATLAS = `
  precision highp float;
  precision highp sampler2D;
  uniform int uSize;
  const int LAYERS = ${LAYERS};
  const float CELL = ${CELL_KM.toFixed(1)};
  const float DT = ${STEP_S.toFixed(1)};
  ivec2 texel(ivec3 c) {
    c.xy = (c.xy + uSize * 4) % uSize;
    c.z = clamp(c.z, 0, LAYERS - 1);
    return c.xy + ivec2(c.z % ${COLUMNS}, c.z / ${COLUMNS}) * uSize;
  }
  ivec3 here() {
    ivec2 at = ivec2(gl_FragCoord.xy);
    ivec2 tile = at / uSize;
    return ivec3(at - tile * uSize, tile.y * ${COLUMNS} + tile.x);
  }
  // One over the height in which the gas thins by e, per cell: 150 km at the top, more below.
  float thinning(int z) {
    float depth = float(LAYERS - 1 - z) * CELL;
    return -CELL / (150.0 + 0.3 * depth);
  }
`;

const START = `${ATLAS}
  float hash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  void main() {
    ivec3 c = here();
    float n = hash(vec3(c / ivec3(5, 5, 3)) + 7.0) - 0.5;
    gl_FragColor = vec4(0.0, 0.0, 0.0, c.z > LAYERS - 6 ? 0.2 * n - 0.1 : 0.03 * n);
  }
`;

/**
 * Carries velocity and heat along the flow, then lets gravity, cooling and heating act. The speeds live on the faces of
 * a cell (east, north and top) and the heat at its middle, so each of the four is traced back from its own place.
 */
const MOVE = `${ATLAS}
  uniform sampler2D uState;
  vec4 at(ivec3 c) { return texelFetch(uState, texel(c), 0); }
  // The four values about a point given in cells, all taken at the same offset within the grid.
  vec4 between(vec3 p) {
    p.z = clamp(p.z, 0.0, float(LAYERS - 1));
    vec3 f = floor(p);
    vec3 w = p - f;
    ivec3 c = ivec3(f);
    ivec3 u = c + ivec3(0, 0, 1);
    return mix(
      mix(mix(at(c), at(c + ivec3(1, 0, 0)), w.x), mix(at(c + ivec3(0, 1, 0)), at(c + ivec3(1, 1, 0)), w.x), w.y),
      mix(mix(at(u), at(u + ivec3(1, 0, 0)), w.x), mix(at(u + ivec3(0, 1, 0)), at(u + ivec3(1, 1, 0)), w.x), w.y), w.z);
  }
  void main() {
    ivec3 c = here();
    vec3 p = vec3(c);
    ivec3 X = ivec3(1, 0, 0), Y = ivec3(0, 1, 0), Z = ivec3(0, 0, 1);
    vec4 o = at(c), e = at(c + X), n = at(c + Y), t = at(c + Z), w = at(c - X), s = at(c - Y), b = at(c - Z);
    if (c.z == 0) b.z = 0.0;
    float k = DT / CELL;
    vec3 middle = 0.5 * (o.xyz + vec3(w.x, s.y, b.z));
    vec3 vu = vec3(o.x, 0.25 * (o.y + e.y + s.y + at(c + X - Y).y), 0.25 * (o.z + e.z + b.z + (c.z == 0 ? 0.0 : at(c + X - Z).z)));
    vec3 vv = vec3(0.25 * (o.x + n.x + w.x + at(c - X + Y).x), o.y, 0.25 * (o.z + n.z + b.z + (c.z == 0 ? 0.0 : at(c + Y - Z).z)));
    vec3 vw = vec3(0.25 * (o.x + t.x + w.x + at(c - X + Z).x), 0.25 * (o.y + t.y + s.y + at(c - Y + Z).y), o.z);
    vec4 next = vec4(between(p - vu * k).x, between(p - vv * k).y, between(p - vw * k).z, between(p - middle * k).w);
    // Reading between texels blurs what is carried by f (1 - f) / 2 of its curvature each way: that much is taken back.
    vec4 cx = e + w - 2.0 * o, cy = n + s - 2.0 * o, cz = t + (c.z == 0 ? o : b) - 2.0 * o;
    vec3 fu = abs(vu * k), fv = abs(vv * k), fw = abs(vw * k), fm = abs(middle * k);
    fu *= 1.0 - fu; fv *= 1.0 - fv; fw *= 1.0 - fw; fm *= 1.0 - fm;
    next -= 0.45 * vec4(dot(fu, vec3(cx.x, cy.x, cz.x)), dot(fv, vec3(cx.y, cy.y, cz.y)), dot(fw, vec3(cx.z, cy.z, cz.z)),
      dot(fm, vec3(cx.w, cy.w, cz.w)));
    // What is too small for the grid is a little friction, the same in every direction: without it the grid shows.
    vec4 round_ = (4.0 * (e + n + w + s) + at(c + X + Y) + at(c + X - Y) + at(c - X + Y) + at(c - X - Y)) / 20.0;
    next += (round_ - o) * 0.24 + cz * 0.03;
    // Heat is a share of the temperature, so g times it is the push on a parcel lighter than its surroundings.
    next.z += DT * 0.274 * 0.5 * (o.w + t.w);
    float depth = float(LAYERS - 1 - c.z);
    next.w += (1.0 - exp(-DT * exp(-depth * 1.2) / 60.0)) * (-0.6 - next.w);
    if (c.z <= 2) next.w *= exp(-DT / 60.0);
    if (c.z == LAYERS - 1) next.z = 0.0;
    gl_FragColor = clamp(next, vec4(-14.0, -14.0, -14.0, -0.7), vec4(14.0, 14.0, 14.0, 0.2));
  }
`;

const PRESSURE = `${ATLAS}
  uniform sampler2D uState;
  uniform sampler2D uPressure;
  vec3 v(ivec3 c) { return texelFetch(uState, texel(c), 0).xyz; }
  float q(ivec3 c) { return texelFetch(uPressure, texel(c), 0).x; }
  void main() {
    ivec3 c = here();
    ivec3 X = ivec3(1, 0, 0), Y = ivec3(0, 1, 0), Z = ivec3(0, 0, 1);
    // How dense the gas is at the top and bottom faces, against the middle; nothing passes the lid or the floor.
    float half_ = 0.5 * thinning(c.z);
    float up = c.z == LAYERS - 1 ? 0.0 : exp(half_);
    float down = c.z == 0 ? 0.0 : exp(-half_);
    float spread = texelFetch(uPressure, texel(c), 0).y;
    #ifdef FIRST
      vec3 o = v(c);
      spread = o.x - v(c - X).x + o.y - v(c - Y).y + up * o.z - down * v(c - Z).z;
    #endif
    float sum = q(c + X) + q(c - X) + q(c + Y) + q(c - Y) + up * q(c + Z) + down * q(c - Z);
    gl_FragColor = vec4((sum - spread) / (4.0 + up + down), spread, 0.0, 1.0);
  }
`;

const RELEASE = `${ATLAS}
  uniform sampler2D uState;
  uniform sampler2D uPressure;
  float q(ivec3 c) { return texelFetch(uPressure, texel(c), 0).x; }
  void main() {
    ivec3 c = here();
    vec4 s = texelFetch(uState, texel(c), 0);
    s.xyz -= vec3(q(c + ivec3(1, 0, 0)), q(c + ivec3(0, 1, 0)), q(c + ivec3(0, 0, 1))) - q(c);
    if (c.z == LAYERS - 1) s.z = 0.0;
    gl_FragColor = s;
  }
`;

const COPY = `
  uniform sampler2D uState;
  void main() { gl_FragColor = texelFetch(uState, ivec2(gl_FragCoord.xy), 0); }
`;

/** The top as it is seen: heat in x, the speed of rise just under it in y. */
const TOP = `${ATLAS}
  uniform sampler2D uState;
  void main() {
    ivec2 c = ivec2(gl_FragCoord.xy);
    vec4 top = texelFetch(uState, texel(ivec3(c, LAYERS - 1)), 0);
    vec4 under = texelFetch(uState, texel(ivec3(c, LAYERS - 3)), 0);
    gl_FragColor = vec4(top.w, under.z, 0.0, 1.0);
  }
`;

export class Granules {
  /** Side of the square that is simulated, km: it repeats. */
  readonly sideKm: number;
  /** The top at the last step and at the one before, and how far between them the moment asked for is. */
  before: THREE.Texture;
  after: THREE.Texture;
  between = 0;

  private readonly passes: Passes;
  private state: THREE.WebGLRenderTarget;
  private next: THREE.WebGLRenderTarget;
  private pressure: THREE.WebGLRenderTarget;
  private nextPressure: THREE.WebGLRenderTarget;
  private readonly tops: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly kept: { state: THREE.WebGLRenderTarget; pressure: THREE.WebGLRenderTarget }[] = [];
  private step = 0;

  private readonly uState = { value: null as THREE.Texture | null };
  private readonly uPressure = { value: null as THREE.Texture | null };
  private readonly move: THREE.ShaderMaterial;
  private readonly press: THREE.ShaderMaterial;
  private readonly pressFirst: THREE.ShaderMaterial;
  private readonly release: THREE.ShaderMaterial;
  private readonly copy: THREE.ShaderMaterial;
  private readonly top: THREE.ShaderMaterial;
  private readonly start: THREE.ShaderMaterial;

  constructor(
    renderer: THREE.WebGLRenderer,
    /** Cells along a side. */
    readonly size: number,
  ) {
    this.sideKm = size * CELL_KM;
    this.passes = new Passes(renderer);
    const make = (): THREE.WebGLRenderTarget => field(size * COLUMNS, size * ROWS);
    [this.state, this.next, this.pressure, this.nextPressure] = [make(), make(), make(), make()];
    this.tops = [field(size, size, true), field(size, size, true)];
    [this.before, this.after] = [this.tops[0].texture, this.tops[1].texture];
    const uniforms = { uSize: { value: size }, uState: this.uState, uPressure: this.uPressure };
    this.move = this.passes.material(MOVE, uniforms);
    this.press = this.passes.material(PRESSURE, uniforms);
    this.pressFirst = this.passes.material(`#define FIRST\n${PRESSURE}`, uniforms);
    this.release = this.passes.material(RELEASE, uniforms);
    this.copy = this.passes.material(COPY, uniforms);
    this.top = this.passes.material(TOP, uniforms);
    this.start = this.passes.material(START, uniforms);
  }

  /** Runs from noise until it is granulation, then on through `seconds` of the Sun's time, keeping states to jump to. */
  async prepare(seconds: number, pause: () => Promise<void>): Promise<void> {
    this.passes.run(this.start, this.state);
    for (let i = 0; i < SPIN_UP_STEPS; i++) {
      this.advance();
      if (i % 4 === 3) await pause();
    }
    this.step = 0;
    const last = Math.ceil(seconds / STEP_S) + 1;
    for (;;) {
      if (this.step % KEEP_EVERY === 0) this.keep();
      if (this.step >= last) break;
      this.advance();
      this.step++;
      if (this.step % 4 === 3) await pause();
    }
    this.restore(0);
  }

  /** Goes to a moment, in seconds of the Sun's time. */
  seek(seconds: number): void {
    const at = Math.max(0, seconds) / STEP_S;
    const target = Math.floor(at) + 1;
    const from = Math.min(this.kept.length - 1, Math.floor((target - 1) / KEEP_EVERY));
    if (target < this.step || from * KEEP_EVERY > this.step) this.restore(from);
    while (this.step < target) {
      this.advance();
      this.step++;
      this.tops.reverse();
      this.look(this.tops[1]);
    }
    this.before = this.tops[0].texture;
    this.after = this.tops[1].texture;
    this.between = at - Math.floor(at);
  }

  private look(target: THREE.WebGLRenderTarget): void {
    this.uState.value = this.state.texture;
    this.passes.run(this.top, target);
  }

  private copyTo(from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget): void {
    this.uState.value = from.texture;
    this.passes.run(this.copy, to);
  }

  private keep(): void {
    const make = (): THREE.WebGLRenderTarget => field(this.size * COLUMNS, this.size * ROWS);
    const kept = { state: make(), pressure: make() };
    this.copyTo(this.state, kept.state);
    this.copyTo(this.pressure, kept.pressure);
    this.kept.push(kept);
  }

  private restore(index: number): void {
    this.copyTo(this.kept[index].state, this.state);
    this.copyTo(this.kept[index].pressure, this.pressure);
    this.step = index * KEEP_EVERY;
    this.look(this.tops[1]);
  }

  private advance(): void {
    this.uState.value = this.state.texture;
    this.passes.run(this.move, this.next);
    [this.state, this.next] = [this.next, this.state];
    this.uState.value = this.state.texture;
    for (let i = 0; i < PRESSURE_ROUNDS; i++) {
      this.uPressure.value = this.pressure.texture;
      this.passes.run(i === 0 ? this.pressFirst : this.press, this.nextPressure);
      [this.pressure, this.nextPressure] = [this.nextPressure, this.pressure];
    }
    this.uPressure.value = this.pressure.texture;
    this.passes.run(this.release, this.next);
    [this.state, this.next] = [this.next, this.state];
  }

  dispose(): void {
    this.passes.dispose();
    for (const target of [this.state, this.next, this.pressure, this.nextPressure, ...this.tops]) target.dispose();
    for (const { state, pressure } of this.kept) {
      state.dispose();
      pressure.dispose();
    }
  }
}
