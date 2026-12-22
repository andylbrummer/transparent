/**
 * The solar wind meeting a magnetosphere, simulated: gas at eight times the speed of its own waves, running into the
 * magnetopause as into a solid body. This is the classic gasdynamic model of the magnetosheath (Spreiter, Summers and
 * Alksne 1966, doi:10.1016/0032-0633(66)90124-3): the magnetopause is given, from measurements, and everything outside
 * it, the bow shock above all, comes out of the flow. It leaves out the wind's own magnetic field.
 *
 * What is solved, on the graphics card, are Euler's equations for a gas of protons and electrons (gamma 5/3), turned
 * about the line to the Sun: density, momentum along and away from that line, and energy, in finite volumes with
 * Harten, Lax and van Leer's fluxes and van Leer's sloped cells. Lengths are in distances of the magnetopause's nose,
 * speeds in the wind's own, densities in the wind's own.
 *
 * Grains are then carried by that flow. They are markers, not protons; each keeps its angle round the line to the Sun.
 */

import * as THREE from 'three';
import { Passes, type Uniforms } from './gpu';

/** The box: from SUNWARD ahead of the planet to TAIL behind it, and ACROSS away from the line to the Sun. */
export const SUNWARD = 2.4;
export const TAIL = 5.6;
export const ACROSS = 4.8;
const CELLS_PER_NOSE = 24;
const NX = Math.round((SUNWARD + TAIL) * CELLS_PER_NOSE);
const NR = Math.round(ACROSS * CELLS_PER_NOSE);
/** Of the time the wind takes to cross the distance to the nose. */
export const STEP = 0.0125;
const MACH = 8;
const KEEP_EVERY = 40;
/** Steps after which the bow shock has long stopped moving, and the gas is left as it is: only the grains go on. */
const SETTLED = 800;
const GRAINS_WIDE = 128;

const COMMON = `
  precision highp float;
  precision highp sampler2D;
  uniform float uFlare;
  const float H = 1.0 / ${CELLS_PER_NOSE.toFixed(1)};
  const ivec2 N = ivec2(${NX}, ${NR});
  const float AHEAD = ${SUNWARD.toFixed(2)};
  const float GAMMA = 5.0 / 3.0;
  const vec4 WIND = vec4(1.0, 1.0, 0.0, 0.5 + ${(1 / (MACH * MACH * (5 / 3) * (2 / 3))).toFixed(6)});
  // x toward the Sun, r away from its line; the first column is the most sunward.
  vec2 place(vec2 cell) { return vec2(AHEAD - (cell.x + 0.5) * H, (cell.y + 0.5) * H); }
  vec2 cell(vec2 at) { return vec2((AHEAD - at.x) / H, at.y / H) - 0.5; }
  // Under 0 inside the magnetopause: r = (2 / (1 + cos))^flare.
  float outside(vec2 at) {
    float r = length(at);
    return r - pow(2.0 / max(1.0e-3, 1.0 + at.x / max(r, 1.0e-4)), uFlare);
  }
`;

const FLOW = `${COMMON}
  uniform sampler2D uState;
  uniform sampler2D uStart;
  uniform float uHalf;
  vec4 raw(ivec2 c) {
    if (c.x < 0) return WIND;
    float flip = c.y < 0 ? -1.0 : 1.0;
    c.y = c.y < 0 ? -1 - c.y : c.y;
    vec4 s = texelFetch(uState, min(c, N - 1), 0);
    s.z *= flip;
    return s;
  }
  // Density, both speeds (x here is downwind) and pressure.
  vec4 plain(vec4 s) {
    float d = max(s.x, 0.02);
    vec2 v = s.yz / d;
    return vec4(d, v, max((GAMMA - 1.0) * (s.w - 0.5 * d * dot(v, v)), 1.0e-4));
  }
  vec4 full(vec4 p) { return vec4(p.x, p.x * p.yz, p.w / (GAMMA - 1.0) + 0.5 * p.x * dot(p.yz, p.yz)); }
  vec4 minmod(vec4 a, vec4 b) { return 0.5 * (sign(a) + sign(b)) * min(abs(a), abs(b)); }
  vec4 flux(vec4 l, vec4 r) {
    float cl = sqrt(GAMMA * l.w / l.x), cr = sqrt(GAMMA * r.w / r.x);
    float sl = min(l.y - cl, r.y - cr), sr = max(l.y + cl, r.y + cr);
    vec4 ul = full(l), ur = full(r);
    vec4 fl = vec4(ul.y, ul.y * l.yz + vec2(l.w, 0.0), (ul.w + l.w) * l.y);
    vec4 fr = vec4(ur.y, ur.y * r.yz + vec2(r.w, 0.0), (ur.w + r.w) * r.y);
    if (sl >= 0.0) return fl;
    if (sr <= 0.0) return fr;
    return (sr * fl - sl * fr + sl * sr * (ur - ul)) / (sr - sl);
  }
  vec4 at(ivec2 c) { vec4 p = plain(raw(c)); return p; }
  // The flux through the face between the cells c and c + e, whose second neighbours are c - e and c + 2e.
  vec4 face(vec4 a, vec4 b, vec4 c, vec4 d) { return flux(b + 0.5 * minmod(b - a, c - b), c - 0.5 * minmod(c - b, d - c)); }
  vec4 turned(vec4 p) { return p.xzyw; }
  void main() {
    ivec2 c = ivec2(gl_FragCoord.xy);
    vec2 here = place(vec2(c));
    float gap = outside(here);
    if (gap < 0.0) {
      // Inside the magnetopause: the mirror image of the flow outside, so that at the boundary itself nothing crosses.
      const float E = 0.02;
      vec2 n = normalize(vec2(outside(here + vec2(E, 0.0)) - outside(here - vec2(E, 0.0)), outside(here + vec2(0.0, E)) - outside(here - vec2(0.0, E))) + 1.0e-6);
      vec2 mirror = cell(here - 2.0 * gap * n);
      vec2 f = floor(mirror), w = mirror - f;
      ivec2 m = ivec2(f);
      vec4 p = plain(mix(mix(raw(m), raw(m + ivec2(1, 0)), w.x), mix(raw(m + ivec2(0, 1)), raw(m + ivec2(1, 1)), w.x), w.y));
      vec2 out_ = vec2(-n.x, n.y);
      p.yz -= 2.0 * dot(p.yz, out_) * out_;
      gl_FragColor = gap < -0.35 ? vec4(0.05, 0.0, 0.0, 0.05) : full(p);
      return;
    }
    vec4 o = at(c);
    vec4 w1 = at(c - ivec2(1, 0)), w2 = at(c - ivec2(2, 0)), e1 = at(c + ivec2(1, 0)), e2 = at(c + ivec2(2, 0));
    vec4 s1 = at(c - ivec2(0, 1)), s2 = at(c - ivec2(0, 2)), n1 = at(c + ivec2(0, 1)), n2 = at(c + ivec2(0, 2));
    vec4 along = face(w1, o, e1, e2) - face(w2, w1, o, e1);
    vec4 up = turned(face(turned(s1), turned(o), turned(n1), turned(n2)));
    vec4 down = turned(face(turned(s2), turned(s1), turned(o), turned(n1)));
    vec4 u = full(o);
    // Rings are wider further out: what flows outward spreads.
    vec4 spread = vec4(u.z, u.y * o.z, u.z * o.z, (u.w + o.w) * o.z) / here.y;
    vec4 next = u - ${STEP.toFixed(4)} * ((along + up - down) / H + spread);
    // Heun's step: halfway between where it started and two steps on.
    if (uHalf > 0.5) next = 0.5 * (texelFetch(uStart, c, 0) + next);
    gl_FragColor = full(plain(next));
  }
`;

const FILL = `${COMMON}
  void main() { gl_FragColor = WIND; }
`;

const COPY = `
  uniform sampler2D uState;
  void main() { gl_FragColor = texelFetch(uState, ivec2(gl_FragCoord.xy), 0); }
`;

/** Reads the flow between cells: density, then speed toward the Sun and away from its line, then pressure. */
const READ = `
  uniform sampler2D uFlow;
  vec4 flowCell(ivec2 c) { return texelFetch(uFlow, clamp(c, ivec2(0), N - 1), 0); }
  vec4 flow(vec2 at) {
    vec2 x = cell(vec2(at.x, abs(at.y)));
    vec2 f = floor(x), w = x - f;
    ivec2 c = ivec2(f);
    vec4 s = mix(mix(flowCell(c), flowCell(c + ivec2(1, 0)), w.x), mix(flowCell(c + ivec2(0, 1)), flowCell(c + ivec2(1, 1)), w.x), w.y);
    float d = max(s.x, 0.02);
    return vec4(d, -s.y / d, s.z / d, max((s.w - 0.5 * dot(s.yz, s.yz) / d) * (GAMMA - 1.0), 0.0));
  }
`;

/** x toward the Sun, distance from its line, how long the grain has been going, and a number of its own. */
const GRAINS = `${COMMON}
  ${READ}
  uniform sampler2D uGrains;
  uniform float uStep;
  uniform float uFirst;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    vec2 id = gl_FragCoord.xy;
    vec4 g = texelFetch(uGrains, ivec2(id), 0);
    if (uFirst > 0.5) {
      vec2 at = vec2(mix(AHEAD, -${TAIL.toFixed(2)}, hash(id)), ${ACROSS.toFixed(2)} * sqrt(hash(id + 31.7)));
      gl_FragColor = vec4(at, 0.0, hash(id + 5.1));
      return;
    }
    vec2 mid = g.xy + 0.5 * uStep * flow(g.xy).yz;
    g.xy += uStep * flow(mid).yz;
    g.y = abs(g.y);
    float gap = outside(g.xy);
    if (gap < 0.0) g.y += -gap;
    g.z += uStep;
    if (g.x < -${TAIL.toFixed(2)} || g.y > ${(ACROSS * 1.1).toFixed(2)}) {
      float n = hash(id + g.z);
      g = vec4(AHEAD, ${ACROSS.toFixed(2)} * sqrt(n), 0.0, hash(vec2(n, id.y)));
    }
    gl_FragColor = g;
  }
`;

/** Draws a grain as a streak: from where it is back along the way it is going. */
const STREAK_VERTEX = `${COMMON}
  ${READ}
  uniform sampler2D uGrains;
  uniform float uAhead;
  uniform float uNose;
  uniform float uLength;
  uniform float uBright;
  uniform float uWide;
  attribute vec2 aGrain;
  attribute float aEnd;
  varying vec3 vColour;
  void main() {
    vec4 g = texelFetch(uGrains, ivec2(aGrain), 0);
    vec4 f = flow(g.xy);
    vec2 at = g.xy + f.yz * (uAhead - aEnd * uLength);
    float turn = 6.2831853 * fract(aGrain.x * 0.754877666 + aGrain.y * 0.569840291);
    // Slowed gas is hot gas: from the pale of the free wind to the violet of what has been through the shock.
    float shocked = smoothstep(0.02, 0.12, f.w / f.x);
    vec3 colour = mix(vec3(1.0, 0.86, 0.56), vec3(0.62, 0.42, 1.0), shocked);
    float edge = smoothstep(AHEAD, AHEAD - 1.15, at.x) * smoothstep(-${TAIL.toFixed(2)}, -${(TAIL - 2.2).toFixed(2)}, at.x) * smoothstep(uWide, uWide * 0.55, g.y);
    vColour = colour * uBright * edge * (1.0 - aEnd) * (0.35 + 0.65 * g.w) * smoothstep(0.0, 0.03, outside(at));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(uNose * vec3(at.x, at.y * cos(turn), at.y * sin(turn)), 1.0);
  }
`;
const STREAK_FRAGMENT = 'varying vec3 vColour; void main() { gl_FragColor = vec4(vColour, 1.0); }';

/** The gas itself: its glow gathered along the sight line where it is denser than the free wind. */
const HAZE_VERTEX = `
  varying vec3 vAt;
  void main() { vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const HAZE_FRAGMENT = `${COMMON}
  ${READ}
  uniform vec3 uFrom;
  uniform float uNose;
  uniform float uBright;
  uniform float uWide;
  varying vec3 vAt;
  void main() {
    // In noses from the planet. The box is drawn by its far side, so the way in is worked out here.
    vec3 o = uFrom / uNose, d = normalize(vAt / uNose - o);
    vec3 low = vec3(-${TAIL.toFixed(2)}, -uWide, -uWide), high = vec3(AHEAD, uWide, uWide);
    vec3 a = (low - o) / d, b = (high - o) / d;
    vec3 near = min(a, b), far = max(a, b);
    float from = max(0.0, max(near.x, max(near.y, near.z))), to = min(far.x, min(far.y, far.z));
    const int STEPS = 18;
    float dt = (to - from) / float(STEPS);
    if (dt <= 0.0) discard;
    float t = from + dt * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec3 sum = vec3(0.0);
    for (int i = 0; i < STEPS; i++) {
      vec3 p = o + d * t;
      vec2 at = vec2(p.x, length(p.yz));
      if (at.y < uWide && outside(at) > 0.03) {
        vec4 f = flow(at);
        float extra = clamp((f.x - 1.12) / 2.6, 0.0, 1.2);
        float hot = clamp(f.w / 0.75, 0.0, 1.0);
        float edge = smoothstep(uWide, uWide * 0.6, at.y) * smoothstep(-${TAIL.toFixed(2)}, -${(TAIL - 2.5).toFixed(2)}, at.x);
        sum += extra * extra * edge * mix(vec3(0.16, 0.12, 0.9), vec3(1.0, 0.34, 0.5), hot * hot);
      }
      t += dt;
    }
    gl_FragColor = vec4(sum * dt * uBright, 1.0);
  }
`;

interface Kept {
  readonly flow: THREE.WebGLRenderTarget;
  readonly grains: THREE.WebGLRenderTarget;
}

/** One planet's wind: the flow round a magnetopause of one shape, and the grains in it. */
export class Wind {
  readonly streaks: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly haze: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  private readonly passes: Passes;
  private flow: THREE.WebGLRenderTarget;
  private spare: THREE.WebGLRenderTarget;
  private half: THREE.WebGLRenderTarget;
  private grains: THREE.WebGLRenderTarget;
  private nextGrains: THREE.WebGLRenderTarget;
  private readonly kept: Kept[] = [];
  private step = 0;
  private live = true;
  private readonly rows: number;

  private readonly shared: Uniforms;
  private readonly advance_: THREE.ShaderMaterial;
  private readonly fill: THREE.ShaderMaterial;
  private readonly carry: THREE.ShaderMaterial;
  private readonly copy: THREE.ShaderMaterial;

  /**
   * `flare` is how fast the magnetopause opens toward the tail; `nose` how far out its nose is, in the units it will be
   * drawn in; `wide` how far from the Sun's line it is drawn, in noses.
   */
  constructor(renderer: THREE.WebGLRenderer, flare: number, nose: number, grains: number, wide = ACROSS) {
    this.passes = new Passes(renderer);
    this.rows = Math.ceil(grains / GRAINS_WIDE);
    const make = (w: number, h: number): THREE.WebGLRenderTarget =>
      new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    [this.flow, this.spare, this.half] = [make(NX, NR), make(NX, NR), make(NX, NR)];
    [this.grains, this.nextGrains] = [make(GRAINS_WIDE, this.rows), make(GRAINS_WIDE, this.rows)];
    this.shared = {
      uFlare: { value: flare }, uState: { value: null }, uStart: { value: null }, uHalf: { value: 0 }, uFlow: { value: null }, uGrains: { value: null }, uStep: { value: STEP },
      uFirst: { value: 0 }, uAhead: { value: 0 }, uNose: { value: nose }, uWide: { value: wide },
    };
    this.advance_ = this.passes.material(FLOW, this.shared);
    this.fill = this.passes.material(FILL, this.shared);
    this.carry = this.passes.material(GRAINS, this.shared);
    this.copy = this.passes.material(COPY, this.shared);

    const count = GRAINS_WIDE * this.rows;
    const ids = new Float32Array(count * 4);
    const ends = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      ids.set([i % GRAINS_WIDE, Math.floor(i / GRAINS_WIDE), i % GRAINS_WIDE, Math.floor(i / GRAINS_WIDE)], i * 4);
      ends[i * 2 + 1] = 1;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 6), 3));
    geometry.setAttribute('aGrain', new THREE.BufferAttribute(ids, 2));
    geometry.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1));
    const glow = { blending: THREE.AdditiveBlending, depthWrite: false, transparent: true } as const;
    this.streaks = new THREE.LineSegments(
      geometry,
      new THREE.ShaderMaterial({ vertexShader: STREAK_VERTEX, fragmentShader: STREAK_FRAGMENT, uniforms: { ...this.shared, uLength: { value: 0.1 }, uBright: { value: 1 } }, ...glow }),
    );
    const box = new THREE.BoxGeometry((SUNWARD + TAIL) * nose, 2 * wide * nose, 2 * wide * nose).translate(((SUNWARD - TAIL) / 2) * nose, 0, 0);
    this.haze = new THREE.Mesh(
      box,
      new THREE.ShaderMaterial({
        vertexShader: HAZE_VERTEX, fragmentShader: HAZE_FRAGMENT, uniforms: { ...this.shared, uFrom: { value: new THREE.Vector3() }, uBright: { value: 1 } },
        side: THREE.BackSide, depthTest: false, ...glow,
      }),
    );
    this.streaks.frustumCulled = this.haze.frustumCulled = false;
  }

  /**
   * Starts the wind as if the planet had just been put in it. With `steady`, it is first run until the bow shock stands
   * still, and only the grains move after that. `steps` are how many will be wanted: states along them are kept.
   * A wind whose magnetopause has the same shape as one already settled, `like`, starts from that one's.
   */
  async prepare(steady: boolean, steps: number, pause: () => Promise<void>, like?: Wind): Promise<void> {
    this.live = true;
    if (like) this.copyTo(like.settled(), this.flow);
    else this.passes.run(this.fill, this.flow);
    if (steady && !like) {
      for (let i = 0; i < SETTLED; i++) {
        this.gas();
        if (i % 60 === 59) await pause();
      }
      this.live = false;
    }
    this.shared.uFirst.value = 1;
    this.sand();
    this.shared.uFirst.value = 0;
    // The grains spread as the flow has them before anyone looks.
    if (steady) for (let i = 0; i < 300; i++) this.sand();
    this.step = 0;
    for (;;) {
      if (this.step % KEEP_EVERY === 0) this.keep();
      if (this.step >= steps) break;
      this.advance();
      if (this.step % 60 === 59) await pause();
    }
    this.restore(0);
  }

  /** The flow as it last stood, for a planet whose magnetopause has the same shape. */
  private settled(): THREE.WebGLRenderTarget {
    return this.kept.length ? this.kept[this.kept.length - 1].flow : this.flow;
  }

  /** Goes to a moment, in the time the wind takes to cross the distance to the nose. */
  seek(time: number): void {
    const at = Math.max(0, time) / STEP;
    const target = Math.floor(at);
    const from = Math.min(this.kept.length - 1, Math.floor(target / KEEP_EVERY));
    if (target < this.step || from * KEEP_EVERY > this.step) this.restore(from);
    while (this.step < target) this.advance();
    this.shared.uAhead.value = (at - target) * STEP;
    this.shared.uFlow.value = this.flow.texture;
    this.shared.uGrains.value = this.grains.texture;
  }

  private advance(): void {
    if (this.live && this.step < SETTLED) this.gas();
    this.sand();
    this.step++;
  }

  private gas(): void {
    const u = this.shared;
    u.uStart.value = this.flow.texture;
    u.uState.value = this.flow.texture;
    u.uHalf.value = 0;
    this.passes.run(this.advance_, this.half);
    u.uState.value = this.half.texture;
    u.uHalf.value = 1;
    this.passes.run(this.advance_, this.spare);
    [this.flow, this.spare] = [this.spare, this.flow];
  }

  private sand(): void {
    this.shared.uFlow.value = this.flow.texture;
    this.shared.uGrains.value = this.grains.texture;
    this.passes.run(this.carry, this.nextGrains);
    [this.grains, this.nextGrains] = [this.nextGrains, this.grains];
  }

  private copyTo(from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget): void {
    this.shared.uState.value = from.texture;
    this.passes.run(this.copy, to);
  }

  private keep(): void {
    const moving = this.live && this.step <= SETTLED;
    const kept = { flow: moving ? this.flow.clone() : this.live ? this.settled() : this.flow, grains: this.grains.clone() };
    if (moving) this.copyTo(this.flow, kept.flow);
    this.copyTo(this.grains, kept.grains);
    this.kept.push(kept);
  }

  private restore(index: number): void {
    const kept = this.kept[index];
    if (this.live) this.copyTo(kept.flow, this.flow);
    this.copyTo(kept.grains, this.grains);
    this.step = index * KEEP_EVERY;
  }

  dispose(): void {
    this.passes.dispose();
    const targets = new Set([this.flow, this.spare, this.half, this.grains, this.nextGrains, ...this.kept.flatMap((kept) => [kept.flow, kept.grains])]);
    for (const target of targets) target.dispose();
    for (const { geometry, material } of [this.streaks, this.haze]) {
      geometry.dispose();
      material.dispose();
    }
  }
}
