/** A place's land, faults and plates, and earthquakes, as the flight draws them: solid at dusk, then glass with the city lights left on. */

import * as THREE from 'three';
import { secondOf, type Clock } from './flight';
import type { HeightGrid, PlaceData, Sheet } from './pack';

/** Columns of cells drawn before going back for the next: few enough that a row's points are still in the graphics card's cache for the row after. */
const STRIP = 14;

/** Where on `side` x `side` points each stands and how the land slopes there. Cells wholly within `holeKm` of the middle are left out. */
export function landGeometry(grid: HeightGrid, holeKm: number, stride = 1): THREE.BufferGeometry {
  const { side, halfKm, km } = grid;
  const n = Math.floor((side - 1) / stride) + 1;
  const step = (2 * halfKm) / (side - 1);
  const positions = new Float32Array(3 * n * n);
  const slopes = new Float32Array(2 * n * n);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const i = r * n + c;
      const row = r * stride;
      const column = c * stride;
      positions[3 * i] = -halfKm + column * step;
      positions[3 * i + 1] = km[row * side + column];
      positions[3 * i + 2] = -halfKm + row * step;
      const [w, e] = [Math.max(0, column - 1), Math.min(side - 1, column + 1)];
      const [u, d] = [Math.max(0, row - 1), Math.min(side - 1, row + 1)];
      slopes[2 * i] = (km[row * side + e] - km[row * side + w]) / ((e - w) * step);
      slopes[2 * i + 1] = (km[d * side + column] - km[u * side + column]) / ((d - u) * step);
    }
  }
  const index = new Uint32Array(6 * (n - 1) ** 2);
  let k = 0;
  const cell = step * stride;
  const inHole = Array.from({ length: n - 1 }, (_, i) => i * cell - halfKm >= -holeKm - 1e-6 && (i + 1) * cell - halfKm <= holeKm + 1e-6);
  for (let from = 0; from < n - 1; from += STRIP) {
    for (let r = 0; r < n - 1; r++) {
      for (let c = from; c < Math.min(from + STRIP, n - 1); c++) {
        if (inHole[c] && inHole[r]) continue;
        const i = r * n + c;
        index[k++] = i;
        index[k++] = i + n;
        index[k++] = i + 1;
        index[k++] = i + 1;
        index[k++] = i + n;
        index[k++] = i + n + 1;
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSlope', new THREE.BufferAttribute(slopes, 2));
  geometry.setIndex(new THREE.BufferAttribute(index.slice(0, k), 1));
  return geometry;
}

const LAND_VERTEX = `
  attribute vec2 aSlope;
  varying vec3 vAt;
  varying vec2 vSlope;
  void main() {
    vAt = position;
    vSlope = aSlope;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/** Where the finer land lies, the coarser is cut away. Only the coarser has this: a shader that may discard cannot be spared what is hidden. */
const CUT = 'if (max(abs(vAt.x), abs(vAt.z)) < uHoleKm) discard;';

const LAND_FRAGMENT = `
  uniform float uGlass;
  uniform float uHalfKm;
  uniform float uHoleKm;
  uniform sampler2D uLights;
  varying vec3 vAt;
  varying vec2 vSlope;

  // "wide" is how much of what is measured one pixel spans: worked out once, outside any branch.
  float lines(float h, float every, float wide) {
    float d = abs(fract(h / every + 0.5) - 0.5) * every / wide;
    return (1.0 - smoothstep(0.4, 1.4, d)) * smoothstep(3.0, 9.0, every / wide);
  }

  // The satellite saw how much light, not each lamp: the light is dealt out as sparks, more of them where it saw more.
  float sparks(vec2 km, float every, float lit, float wide) {
    vec2 cell = floor(km / every);
    vec3 r = fract(sin(vec3(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)), dot(cell, vec2(419.2, 371.9)))) * 43758.5453);
    float seen = smoothstep(1.2, 3.5, every / max(wide, 1.0e-5));
    float d = length(km / every - cell - 0.12 - 0.76 * r.xy);
    // A lamp is a point: no wider than a few pixels however near.
    float round = min(0.12, 2.2 * wide / every);
    float spark = step(r.z, lit * lit * 0.9) * (1.0 - smoothstep(0.3 * round, round, d)) * (0.5 + 1.0 * r.x);
    // Too far to tell apart, they are the even light they add up to.
    return mix(lit * lit * 0.022, spark, seen);
  }

  void main() {
    CUT
    vec3 toEye = cameraPosition - vAt;
    float away = length(toEye);
    toEye /= away;
    bool under = cameraPosition.y < vAt.y && !gl_FrontFacing;
    vec3 normal = normalize(vec3(-vSlope.x, 1.0, -vSlope.y));

    float lit = texture2D(uLights, vec2(vAt.x, -vAt.z) / (2.0 * uHalfKm) + 0.5).r;
    // Dealt out from straight above, sparks on a cliff would run down it as streaks; and the faintest light is moonlit snow.
    lit = max(0.0, lit - 0.06) * smoothstep(0.55, 0.8, normal.y);
    float steep = 1.0 - normal.y;
    float h = vAt.y;
    float wide = fwidth(vAt.x) + fwidth(vAt.z);
    float tall = max(fwidth(h), 1.0e-5);

    // Dusk: a low sun just gone in the west, and the sky.
    vec3 rock = mix(vec3(0.10, 0.12, 0.085), vec3(0.30, 0.23, 0.17), smoothstep(0.05, 0.4, steep));
    rock = mix(rock, vec3(0.34, 0.30, 0.27), smoothstep(1.6, 3.2, h));
    rock = mix(rock, vec3(0.8, 0.85, 0.95), smoothstep(5.2, 6.4, h - 2.0 * steep));
    if (h < 0.004) rock = vec3(0.015, 0.03, 0.055);
    float sun = max(0.0, dot(normal, normalize(vec3(-0.85, 0.30, 0.42))));
    float sky = 0.5 + 0.5 * normal.y;
    vec3 solid = rock * (vec3(1.5, 0.62, 0.24) * sun * smoothstep(0.02, 0.3, steep) + vec3(0.07, 0.11, 0.24) * sky);

    vec3 city = vec3(0.0);
    // Most of the land is dark.
    if (lit > 0.0) city = vec3(1.0, 0.58, 0.22) * (0.015 * lit * lit + 1.5 * sparks(vAt.xz, 0.13, lit, wide) + 2.2 * sparks(vAt.zx + 7.3, 0.47, lit * 0.7, wide) + 3.0 * sparks(vAt.xz + 3.1, 1.7, lit * 0.45, wide));

    // Glass: seen by its edges, its contours and what shines on it.
    float facing = abs(dot(normal, toEye));
    float rim = pow(1.0 - facing, 3.0);
    vec3 reflected = reflect(-toEye, under ? -normal : normal);
    float shine = pow(max(0.0, dot(reflected, normalize(vec3(-0.75, under ? -0.35 : 0.35, 0.5)))), 24.0);
    vec3 glass = vec3(0.08, 0.20, 0.42) * (0.05 + 0.8 * rim) + vec3(1.0, 0.66, 0.34) * (under ? 0.03 : 0.22) * shine;
    float relief = max(0.0, dot(normal, normalize(vec3(-0.7, 0.35, 0.5))));
    glass += vec3(0.02, 0.045, 0.09) * relief;
    glass += vec3(0.20, 0.42, 0.70) * 0.16 * lines(h, 0.25, tall) * exp(-away / 45.0);

    vec3 color = mix(solid, glass, uGlass) + city * mix(1.0, under ? 0.9 : 0.7, uGlass);
    float haze = 1.0 - exp(-away / 170.0);
    float edge = 1.0 - smoothstep(0.72, 0.98, max(abs(vAt.x), abs(vAt.z)) / uHalfKm);
    color = mix(color, vec3(0.006, 0.010, 0.026), haze * mix(0.85, 0.6, uGlass));
    float solidity = mix(1.0, clamp(0.16 + 0.5 * rim, 0.0, 0.85), uGlass);
    // Glass right at the eye would only be a smear.
    solidity *= mix(1.0, smoothstep(0.15, 1.8, away), uGlass);
    gl_FragColor = vec4(color * mix(1.0, smoothstep(0.15, 1.8, away), uGlass), solidity) * edge;
  }
`;

const DEPTH_FRAGMENT = `
  uniform float uHoleKm;
  varying vec3 vAt;
  void main() {
    CUT
    gl_FragColor = vec4(0.0);
  }
`;

const SHEET_VERTEX = `
  attribute vec3 aNormal;
  attribute float aBright;
  attribute float aFloorKm;
  varying vec3 vAt;
  varying vec3 vNormal;
  varying float vBright;
  varying float vFloorKm;
  void main() {
    vAt = position;
    vNormal = aNormal;
    vBright = aBright;
    vFloorKm = aFloorKm;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const SHEET_FRAGMENT = `
  uniform float uShown;
  uniform vec3 uTop;
  uniform vec3 uDeep;
  uniform vec3 uBrightTop;
  uniform vec3 uBrightDeep;
  uniform float uDeepKm;
  uniform float uEvery;
  varying vec3 vAt;
  varying vec3 vNormal;
  varying float vBright;
  varying float vFloorKm;
  void main() {
    vec3 toEye = cameraPosition - vAt;
    float away = length(toEye);
    float facing = abs(dot(normalize(vNormal), toEye / away));
    float d = abs(fract(vAt.y / uEvery + 0.5) - 0.5) * uEvery / max(fwidth(vAt.y), 1.0e-5);
    float line = (1.0 - smoothstep(0.5, 1.6, d)) * smoothstep(3.0, 10.0, uEvery / max(fwidth(vAt.y), 1.0e-5));
    vec3 color = mix(mix(uTop, uBrightTop, vBright), mix(uDeep, uBrightDeep, vBright), clamp(-vAt.y / uDeepKm, 0.0, 1.0));
    float glow = 0.020 + 0.16 * pow(1.0 - facing, 3.0) + 0.20 * line * exp(-away / (uDeepKm * 1.6));
    glow *= mix(0.8, 2.4, vBright) * uShown * exp(-away / min(uDeepKm * 5.0, 160.0)) * smoothstep(0.5, uDeepKm * 0.22, away);
    // A model stops at a depth; the fault or the plate need not. It fades out there and has no edge.
    glow *= clamp((vAt.y - vFloorKm) / (-0.35 * vFloorKm), 0.0, 1.0);
    gl_FragColor = vec4(color * glow, clamp(0.35 * glow, 0.0, 0.6));
  }
`;

// Each is a square turned to the eye. Not a point: how large a point may be is up to the graphics card, and some stop at 256 pixels.
const QUAKE_VERTEX = `
  attribute vec3 aAtKm;
  attribute float aMagnitude;
  // The second of the flight it comes at.
  attribute float aAt;
  uniform float uNow;
  uniform float uFade;
  uniform float uLeads;
  uniform vec2 uHalfPx;
  uniform float uFlash;
  uniform float uShown;
  uniform float uPxPerRadian;
  uniform float uDeepKm;
  varying vec3 vColor;
  varying float vRound;
  varying float vNear;
  varying vec2 vCorner;
  varying float vThin;
  void main() {
    vec4 view = modelViewMatrix * vec4(aAtKm, 1.0);
    float away = length(view.xyz);
    gl_Position = projectionMatrix * view;
    float age = uNow - aAt;
    // As wide as the stretch of fault that broke (Wells and Coppersmith 1994), but never too small to see.
    float px = pow(10.0, 0.59 * aMagnitude - 2.44) / away * uPxPerRadian;
    float flash = age < 0.0 ? 0.0 : uFlash * exp(-age * uFade / (1.0 + uLeads * max(0.0, aMagnitude - 3.5)));
    float least = 1.3 + 0.7 * clamp(aMagnitude - 2.0, 0.0, 3.0);
    float size = max(px, least) * (1.0 + 1.6 * flash);
    vRound = smoothstep(5.0, 14.0, size);
    // However close it is, one is held to a part of the view; where one leads the rest, it is larger than they are by as much as its fault was longer.
    float most = 0.34 * mix(1.0, clamp(pow(10.0, 0.59 * (aMagnitude - 5.9)), 1.0, 3.0), uLeads);
    float wide = min(2.4 * size, most * uPxPerRadian);
    vCorner = position.xy;
    vThin = smoothstep(0.34, 0.8, wide / uPxPerRadian);
    gl_Position.xy += position.xy * wide / uHalfPx * gl_Position.w / 2.0;
    // One that looks large for being close by is left thin, or it hides the thousands behind it.
    vNear = 1.0 - 0.72 * smoothstep(18.0, 80.0, size * 900.0 / uPxPerRadian);
    float deep = clamp(-aAtKm.y / uDeepKm, 0.0, 1.0);
    vec3 ember = deep < 0.5 ? mix(vec3(1.0, 0.78, 0.36), vec3(1.0, 0.30, 0.22), deep * 2.0) : mix(vec3(1.0, 0.30, 0.22), vec3(0.62, 0.30, 1.0), deep * 2.0 - 1.0);
    vColor = ember * (0.26 + 1.1 * flash) * uShown * exp(-away / (uDeepKm * 14.0)) * smoothstep(0.3, 2.0, away) * (1.0 + smoothstep(1.5, 3.0, away / uDeepKm));
    vColor *= min(1.0, 0.45 + px / least) ;
    if (age < 0.0 || uShown < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;
const QUAKE_FRAGMENT = `
  varying vec3 vColor;
  varying float vRound;
  varying float vNear;
  varying vec2 vCorner;
  varying float vThin;
  void main() {
    float r = length(vCorner);
    if (r > 1.0) discard;
    float core = 1.0 - smoothstep(0.28, 0.46, r);
    // A large one is a shell of light, looked through, and the largest a thin one; a small one a spark.
    float shell = smoothstep(mix(0.20, 0.36, vThin), mix(0.40, 0.43, vThin), r) * (1.0 - smoothstep(mix(0.40, 0.43, vThin), 0.46, r));
    float halo = pow(1.0 - r, 3.0);
    // A ball hides part of what is behind it: a crowd of them stays a crowd, and does not add up to one white light.
    float cover = mix(0.55 * core, 0.42 * core + 0.4 * shell, vRound);
    gl_FragColor = vec4(vColor * (mix(core, 0.20 * core + 0.95 * shell, vRound) + 0.10 * halo), cover) * vNear;
  }
`;

const DOME_FRAGMENT = `
  uniform float uUnder;
  varying vec3 vWay;
  void main() {
    vec3 way = normalize(vWay);
    float up = way.y;
    float west = max(0.0, dot(normalize(way.xz + 1.0e-5), normalize(vec2(-0.85, 0.42))));
    vec3 sky = mix(vec3(0.010, 0.018, 0.048), vec3(0.0015, 0.0025, 0.009), smoothstep(0.0, 0.45, up));
    sky += vec3(0.95, 0.36, 0.10) * pow(west, 3.0) * exp(-max(up, 0.0) * 9.0) * 0.55;
    sky += vec3(0.16, 0.055, 0.035) * exp(-abs(up) * 14.0) * 0.5;
    vec3 rock = mix(vec3(0.010, 0.013, 0.032), vec3(0.030, 0.010, 0.012), smoothstep(0.1, -0.9, up));
    // The land runs out before the horizon does: haze carries the sky down to it.
    vec3 low = mix(sky, vec3(0.012, 0.018, 0.045), smoothstep(0.0, 0.10, -up));
    vec3 over = up > 0.0 ? sky : low;
    gl_FragColor = vec4(mix(over, mix(over * 0.35, rock, 0.5 + 0.5 * smoothstep(0.0, 0.25, -up)), uUnder), 1.0);
  }
`;
const DOME_VERTEX = `
  varying vec3 vWay;
  void main() {
    vWay = position;
    vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
    gl_Position = p.xyww;
  }
`;

export interface PlaceLook {
  readonly deepKm: number;
  readonly bright: RegExp;
  readonly sheetTop: number;
  readonly sheetDeep: number;
  readonly sheetEveryKm: number;
  /** When its earthquakes come, how fast their flashes die away. */
  readonly clock: Clock;
  readonly fade: number;
  /** One earthquake leads the rest: the larger, the longer its flash lasts and the larger it is let grow. */
  readonly leads?: boolean;
}

export interface PlaceState {
  readonly glass: number;
  /** Seconds into the flight: the earthquakes up to then have come. */
  readonly t: number;
  /** How brightly an earthquake appears, 0 to 1: less where thousands do at once. */
  readonly flash: number;
  /** Draws the land last, over what is under it, or first, behind it. */
  readonly under: boolean;
}

function vertexNormals(positions: Float32Array, triangles: Uint32Array): THREE.BufferAttribute {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(triangles, 1));
  geometry.computeVertexNormals();
  return geometry.getAttribute('normal') as THREE.BufferAttribute;
}

/**
 * All the faults and plates as one shape, in the order they came: a hundred draw calls would each be a small wait. With each point
 * goes whether its sheet is a bright one, and how deep that sheet's model goes, km.
 */
export function sheetGeometry(sheets: readonly Sheet[], bright: RegExp): THREE.BufferGeometry {
  const points = sheets.reduce((sum, sheet) => sum + sheet.positions.length / 3, 0);
  const corners = sheets.reduce((sum, sheet) => sum + sheet.triangles.length, 0);
  const positions = new Float32Array(3 * points);
  const normals = new Float32Array(3 * points);
  const brights = new Float32Array(points);
  const floors = new Float32Array(points);
  const index = new Uint32Array(corners);
  let [at, k] = [0, 0];
  for (const sheet of sheets) {
    const count = sheet.positions.length / 3;
    positions.set(sheet.positions, 3 * at);
    normals.set(vertexNormals(sheet.positions, sheet.triangles).array, 3 * at);
    let lowest = -0.1;
    for (let i = 1; i < sheet.positions.length; i += 3) lowest = Math.min(lowest, sheet.positions[i]);
    brights.fill(bright.test(sheet.name) ? 1 : 0, at, at + count);
    floors.fill(lowest, at, at + count);
    for (const corner of sheet.triangles) index[k++] = at + corner;
    at += count;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aNormal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('aBright', new THREE.BufferAttribute(brights, 1));
  geometry.setAttribute('aFloorKm', new THREE.BufferAttribute(floors, 1));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry;
}

/** How many of `seconds`, which rise, are not after `t`. */
export function comeBy(seconds: Float32Array, t: number): number {
  let [from, to] = [0, seconds.length];
  while (from < to) {
    const middle = (from + to) >> 1;
    if (seconds[middle] <= t) from = middle + 1;
    else to = middle;
  }
  return from;
}

export class PlaceView {
  readonly scene = new THREE.Scene();
  private readonly shared = { uGlass: { value: 0 }, uShown: { value: 0 }, uNow: { value: 0 }, uFlash: { value: 1 }, uUnder: { value: 0 }, uPxPerRadian: { value: 1 }, uHalfPx: { value: new THREE.Vector2(1, 1) } };
  private readonly land: THREE.Mesh[] = [];
  private readonly disposables: { dispose(): void }[] = [];
  /** The second of the flight each earthquake comes at, the first first. */
  private readonly seconds: Float32Array;
  private readonly quakes = new THREE.InstancedBufferGeometry();

  constructor(data: PlaceData, look: PlaceLook, stride: number) {
    const { shared } = this;
    const lights = new THREE.DataTexture(data.lights.bytes, data.lights.side, data.lights.side, THREE.RedFormat, THREE.UnsignedByteType);
    lights.flipY = true;
    lights.magFilter = THREE.LinearFilter;
    lights.minFilter = THREE.LinearMipmapLinearFilter;
    lights.generateMipmaps = true;
    lights.anisotropy = 8;
    lights.unpackAlignment = 1;
    lights.needsUpdate = true;
    this.disposables.push(lights);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 24),
      new THREE.ShaderMaterial({ vertexShader: DOME_VERTEX, fragmentShader: DOME_FRAGMENT, side: THREE.BackSide, depthTest: false, depthWrite: false, uniforms: { uUnder: shared.uUnder } }),
    );
    this.add(dome, 0);

    const landUniforms = { uGlass: shared.uGlass, uLights: { value: lights }, uHalfKm: { value: data.far.halfKm } };
    // The coarse land reaches a little under the fine, and is cut where the fine one ends: two surfaces in one place would flicker.
    for (const [geometry, holeKm] of [[landGeometry(data.near, 0, stride), 0], [landGeometry(data.far, data.near.halfKm - 0.8, 1), data.near.halfKm]] as const) {
      const uniforms = { ...landUniforms, uHoleKm: { value: holeKm } };
      const material = new THREE.ShaderMaterial({
        vertexShader: LAND_VERTEX,
        fragmentShader: LAND_FRAGMENT.replace('CUT', holeKm > 0 ? CUT : ''),
        uniforms,
        side: THREE.DoubleSide,
        transparent: true,
        depthFunc: THREE.LessEqualDepth,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      });
      // Its nearest slope only: the depth first, then the colour where the depth is its own. Called transparent so that three.js
      // keeps it in order with what is seen through the land, and does not draw it before everything.
      const depth = new THREE.ShaderMaterial({ vertexShader: LAND_VERTEX, fragmentShader: DEPTH_FRAGMENT.replace('CUT', holeKm > 0 ? CUT : ''), uniforms, side: THREE.DoubleSide, colorWrite: false, transparent: true });
      for (const each of [depth, material]) {
        const mesh = new THREE.Mesh(geometry, each);
        this.land.push(mesh);
        this.add(mesh, each === depth ? 1 : 2);
      }
    }

    this.add(new THREE.Mesh(sheetGeometry(data.sheets, look.bright), new THREE.ShaderMaterial({
      vertexShader: SHEET_VERTEX,
      fragmentShader: SHEET_FRAGMENT,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        uShown: shared.uShown,
        uTop: { value: new THREE.Color(look.sheetTop) },
        uDeep: { value: new THREE.Color(look.sheetDeep) },
        uBrightTop: { value: new THREE.Color(0xffc45a) },
        uBrightDeep: { value: new THREE.Color(0xff5a1f) },
        uDeepKm: { value: look.deepKm },
        uEvery: { value: look.sheetEveryKm },
      },
    })), 4);

    const { quakes } = this;
    this.seconds = Float32Array.from(data.quakes.days, (day) => Math.min(secondOf(look.clock, day), 1e6));
    quakes.setAttribute('position', new THREE.BufferAttribute(Float32Array.of(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0), 3));
    quakes.setIndex([0, 1, 2, 0, 2, 3]);
    quakes.setAttribute('aAtKm', new THREE.InstancedBufferAttribute(data.quakes.positions, 3));
    quakes.setAttribute('aMagnitude', new THREE.InstancedBufferAttribute(data.quakes.magnitudes, 1));
    quakes.setAttribute('aAt', new THREE.InstancedBufferAttribute(this.seconds, 1));
    this.add(new THREE.Mesh(quakes, new THREE.ShaderMaterial({
      vertexShader: QUAKE_VERTEX,
      fragmentShader: QUAKE_FRAGMENT,
      transparent: true,
      // One near the surface is drawn whole: the land would cut its top off flat.
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uNow: shared.uNow, uFlash: shared.uFlash, uFade: { value: look.fade }, uLeads: { value: look.leads ? 1 : 0 }, uHalfPx: shared.uHalfPx, uShown: shared.uShown, uPxPerRadian: shared.uPxPerRadian, uDeepKm: { value: look.deepKm } },
    })), 5);
  }

  private add(mesh: THREE.Mesh, order: number): void {
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    this.disposables.push(mesh.geometry, mesh.material as THREE.Material);
    this.scene.add(mesh);
  }

  draw(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, state: PlaceState, heightPx: number): void {
    const { shared } = this;
    shared.uGlass.value = state.glass;
    shared.uShown.value = state.under ? Math.max(state.glass, 0.02) : state.glass;
    shared.uNow.value = state.t;
    this.quakes.instanceCount = comeBy(this.seconds, state.t);
    shared.uFlash.value = state.flash;
    shared.uUnder.value = Math.min(1, Math.max(0, 0.5 - camera.position.y / 4));
    shared.uHalfPx.value.set((heightPx * camera.aspect) / 2, heightPx / 2);
    shared.uPxPerRadian.value = (heightPx / 2) * camera.projectionMatrix.elements[5];
    // From over the land, what is under it is drawn first and seen through it; from below, it hangs in front.
    for (const mesh of this.land) mesh.renderOrder = (state.under ? 1 : 7) + ((mesh.material as THREE.ShaderMaterial).colorWrite ? 1 : 0);
    renderer.render(this.scene, camera);
  }

  dispose(): void {
    for (const each of this.disposables) each.dispose();
  }
}
