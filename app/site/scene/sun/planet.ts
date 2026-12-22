/**
 * A planet inside its magnetosphere: its globe lit by the Sun, Saturn's rings, the lines of its measured field turning
 * with it and pressed into shape by the wind (shell.ts), the magnetopause, and the wind itself (wind.ts).
 *
 * Everything is in the planet's own radii and the wind's axes: x toward the Sun, z the north of the planets' orbits.
 */

import * as THREE from 'three';
import {
  AU_KM, ECLIPTIC_POLE_ICRS, SATURN_RINGS, applyMat3, heliocentricIcrsAu, icrsToEcefMatrix, julianEphemerisDate, multiplyMat3, planetBodyToIcrs, planetField, planetFieldToBody,
  planetShape, sunGeocentricAu, transposeMat3, type Mat3,
} from '@transparent-earth/core';
import jupiterMap from '../../../public/sky/planets/jupiter.jpg';
import neptuneMap from '../../../public/sky/planets/neptune.jpg';
import saturnMap from '../../../public/sky/planets/saturn.jpg';
import { SURFACE_KM, axisFootpoints, dipoleFootpoints, earthField, outwardSign, strengthColor, traceFieldLine, type TracedLine } from '../../../src/layers/magnetosphere/field-lines';
import type { Vec3 } from '../flight';
import { cross, unit, type BodyId } from './course';
import { PRESS_GLSL, SHELLS, WIND_KM_S } from './shell';
import { STEP, Wind } from './wind';

/** The moment it is, for where the Sun is over each planet: the morning of the flare in the pictures of the Sun. */
const DATE = new Date('2024-05-09T09:13:00Z');
const YEAR = 2025;

/** What each planet looks like and how much of its field is traced. */
interface Look {
  /** Seconds of the planet's time in one of ours. */
  readonly rate: number;
  /** Where a dipole's lines from each ring of feet would reach, planet radii. */
  readonly arches: readonly number[];
  readonly around: number;
  readonly grains: number;
  /** How far from the Sun's line its wind is drawn, in noses. */
  readonly wide: number;
  readonly map?: string;
  readonly colour: Vec3;
}
const GIANT_RATE = 1.5 * 3600;
const LOOKS: Readonly<Record<BodyId, Look>> = {
  earth: { rate: 200, arches: [2, 3.2, 5, 7.5, 11, 17, 28, 50], around: 24, grains: 20000, wide: 4.4, colour: [1, 1, 1] },
  jupiter: { rate: GIANT_RATE, arches: [2.4, 5, 9, 16, 30, 55, 100, 200, 420], around: 20, grains: 11000, wide: 2.7, map: jupiterMap, colour: [1, 1, 1] },
  saturn: { rate: GIANT_RATE, arches: [2.8, 5, 9, 16, 30, 60, 130], around: 20, grains: 9000, wide: 4, map: saturnMap, colour: [1, 1, 1] },
  // Uranus has no map worth the name: Voyager found it all but blank. Both colours are the app's planets', deepened for the light here.
  uranus: { rate: GIANT_RATE, arches: [1.7, 2.8, 5, 9, 16, 30, 70], around: 20, grains: 8000, wide: 4, colour: [0.42, 0.74, 0.78] },
  neptune: { rate: GIANT_RATE, arches: [1.7, 2.8, 5, 9, 16, 32, 80], around: 20, grains: 8000, wide: 4, map: neptuneMap, colour: [0.72, 0.84, 1.0] },
};

export function radiusKm(id: BodyId): number {
  return id === 'earth' ? SURFACE_KM : planetShape(id).equatorialRadiusKm;
}

/** Rows: the wind's x (toward the Sun), y and z at a planet, in ICRS. */
function windAxes(id: BodyId, jde: number): Mat3 {
  const p = id === 'earth' ? sunGeocentricAu(DATE).map((v) => -v) : heliocentricIcrsAu(id, jde);
  const x = unit([-p[0], -p[1], -p[2]]);
  const y = unit(cross(ECLIPTIC_POLE_ICRS as Vec3, x));
  const z = cross(x, y);
  return [...x, ...y, ...z] as unknown as Mat3;
}

/** From the globe's axes, and from the field model's, to the wind's, `seconds` of the planet's time on. */
export function turned(id: BodyId, seconds: number): { readonly body: Mat3; readonly field: Mat3 } {
  if (id === 'earth') {
    const body = multiplyMat3(windAxes(id, 0), transposeMat3(icrsToEcefMatrix(new Date(DATE.getTime() + seconds * 1000))));
    return { body, field: body };
  }
  const jde = julianEphemerisDate(DATE);
  const now = jde + seconds / 86400;
  const body = multiplyMat3(windAxes(id, jde), planetBodyToIcrs(id, now));
  return { body, field: multiplyMat3(body, planetFieldToBody(id, now)) };
}

/** The lines of the planet's own field, planet radii, in its model's axes. */
async function trace(id: BodyId, pause: () => Promise<void>): Promise<TracedLine[]> {
  const { arches, around } = LOOKS[id];
  const nose = SHELLS[id].nose;
  const lines: TracedLine[] = [];
  const earth = earthField(YEAR);
  const at = id === 'earth' ? (x: number, y: number, z: number, out: Float64Array | number[]): void => { earth(x * SURFACE_KM, y * SURFACE_KM, z * SURFACE_KM, out as number[]); } : planetField(id).at;
  const foot = id === 'earth' ? 1 : planetShape(id).axisRatio;
  // Past a few noses the pressed line lies along the magnetopause's tail, and needs no more length.
  const bounds = { minRadius: foot, maxRadius: nose * 4.5, step: (r: number): number => 0.055 * r };
  for (const arch of arches) {
    const latitude = (Math.acos(Math.sqrt(foot / arch)) * 180) / Math.PI;
    const ring = (lat: number): TracedLine[] => {
      const feet = id === 'earth' ? dipoleFootpoints([lat], around, YEAR, 1.0001) : axisFootpoints(planetField(id).dipole, [lat], around, foot * 1.0001);
      return feet.map((start) => traceFieldLine(start, outwardSign(start, at), at, bounds));
    };
    const north = ring(latitude);
    lines.push(...north);
    if (north.some((line) => line.end === 'outer')) lines.push(...ring(-latitude).filter((line) => line.end === 'outer'));
    await pause();
  }
  return lines;
}

const LINES_VERTEX = `
  ${PRESS_GLSL}
  uniform mat3 uTurn;
  uniform float uBright;
  uniform float uFade;
  attribute vec3 aColour;
  attribute float aRun;
  varying vec3 vColour;
  void main() {
    vec3 p = press(uTurn * position);
    // Dimmer with distance, but never lost; and gone before the box of wind they are drawn in ends.
    float r = length(position);
    float glow = mix(1.0, 0.42, smoothstep(1.0, uShell.x * 0.7, r)) * smoothstep(5.4, 2.6, -p.x / uShell.x);
    // Seen from many radii off they run together at the poles, and their light would hide the planet: there they are dimmed.
    vec4 seen = modelViewMatrix * vec4(p, 1.0);
    float crowded = smoothstep(12.0, 70.0, length(seen.xyz) / length(modelViewMatrix[0].xyz));
    glow *= mix(1.0, mix(0.1, 1.0, smoothstep(1.0, 0.4 * uShell.x, r)), crowded);
    vColour = aColour * uBright * glow * smoothstep(uFade, uFade - 0.25, aRun);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
const PLAIN_FRAGMENT = 'varying vec3 vColour; void main() { gl_FragColor = vec4(vColour, 1.0); }';

const GLOBE_VERTEX = `
  varying vec3 vNormal;
  varying vec2 vUv;
  varying vec3 vEye;
  uniform float uSquash;
  void main() {
    vUv = uv;
    vNormal = mat3(modelMatrix) * normalize(normal / vec3(1.0, 1.0, uSquash));
    vec4 world = modelMatrix * vec4(position * vec3(1.0, 1.0, uSquash), 1.0);
    vEye = cameraPosition - world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
const GLOBE_FRAGMENT = `
  uniform sampler2D uMap;
  uniform float uHasMap;
  uniform vec3 uColour;
  uniform float uAir;
  uniform float uNear;    // how much of the sky the Sun fills from here, 1 at its surface
  varying vec3 vNormal;
  varying vec2 vUv;
  varying vec3 vEye;
  void main() {
    vec3 n = normalize(vNormal), e = normalize(vEye);
    vec3 albedo = mix(uColour, uColour * pow(texture2D(uMap, vUv).rgb, vec3(2.2)), uHasMap);
    // A small Sun lights half the globe; one that fills half the sky lights nearly all of it.
    float lit = mix(max(0.0, n.x), pow(0.5 + 0.5 * n.x, 1.6), uNear);
    vec3 light = mix(vec3(1.0, 0.98, 0.94) * 1.35, vec3(1.0, 0.55, 0.22) * 3.2, uNear);
    float rim = 1.0 - max(0.0, dot(n, e));
    vec3 c = albedo * light * lit + albedo * 0.012;
    c += uAir * vec3(0.22, 0.45, 1.0) * pow(rim, 3.0) * (0.02 + lit) * mix(1.0, 0.3, uNear);
    gl_FragColor = vec4(c, 1.0);
  }
`;

const RING_VERTEX = `
  varying vec3 vAt;
  varying vec3 vWorld;
  void main() { vAt = position; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
`;
const RING_FRAGMENT = `
  uniform vec4 uBands[${SATURN_RINGS.length}];
  uniform float uSquash;
  uniform vec3 uSun;     // toward the Sun, in the planet's own axes
  varying vec3 vAt;
  varying vec3 vWorld;
  void main() {
    float r = length(vAt.xy);
    float depth = 0.0, albedo = 0.0;
    for (int i = 0; i < ${SATURN_RINGS.length}; i++) if (r >= uBands[i].x && r < uBands[i].y) { depth = uBands[i].z; albedo = uBands[i].w; }
    if (depth == 0.0) discard;
    // In the planet's shadow the sight line toward the Sun meets the globe.
    vec3 p = vAt / vec3(1.0, 1.0, uSquash), s = normalize(uSun / vec3(1.0, 1.0, uSquash));
    float b = dot(p, s);
    float lit = b < 0.0 && dot(p, p) - b * b < 1.0 ? 0.0 : 1.0;
    float cover = 1.0 - exp(-depth / 0.45);
    gl_FragColor = vec4(vec3(1.0, 0.87, 0.68) * albedo * 1.7 * lit + 0.004, cover);
  }
`;

/** The magnetopause: a film seen best where it is edge on. */
const SKIN_VERTEX = `
  varying vec3 vNormal;
  varying vec3 vEye;
  varying float vBack;
  uniform float uNose;
  void main() {
    vNormal = normal;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vEye = cameraPosition - world.xyz;
    vBack = -position.x / uNose;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
const SKIN_FRAGMENT = `
  uniform float uBright;
  uniform float uNose;
  uniform float uEnd;     // how far behind the planet the film is drawn, in noses
  varying vec3 vNormal;
  varying vec3 vEye;
  varying float vBack;
  void main() {
    float edge = 1.0 - abs(dot(normalize(vNormal), normalize(vEye)));
    gl_FragColor = vec4(vec3(1.0, 0.55, 0.3) * uBright * (0.004 + 0.13 * pow(edge, 4.0)) * smoothstep(uEnd, -0.4, vBack)
      // Flown through, it is not a wall.
      * smoothstep(0.5, 2.2, length(vEye) / uNose), 1.0);
  }
`;

const GLOW = { blending: THREE.AdditiveBlending, depthWrite: false, transparent: true } as const;

export interface PlanetState {
  /** The camera: how far it is from the planet's middle, km, and its axes. */
  readonly from: Vec3;
  readonly turn: THREE.Quaternion;
  readonly fovDeg: number;
  readonly aspect: number;
  /** Our seconds since the planet's own clock started. */
  readonly t: number;
  readonly lines: number;
  readonly grow: number;
  readonly wind: number;
  readonly haze: number;
  readonly skin: number;
  /** 1 at the Sun's surface, whose glow lights the globe from half the sky. */
  readonly near: number;
}

export class Planet {
  readonly radiusKm: number;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera();
  private readonly globe: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly ring?: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly lines: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly skin: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  static async load(renderer: THREE.WebGLRenderer, id: BodyId, mapUrl: string | undefined, seconds: number, pause: () => Promise<void>, like?: Planet): Promise<Planet> {
    const url = mapUrl ?? LOOKS[id].map;
    const map = url ? await new THREE.TextureLoader().loadAsync(url) : null;
    const { nose, flare } = SHELLS[id];
    const wind = new Wind(renderer, flare, nose, LOOKS[id].grains, LOOKS[id].wide);
    const planet = new Planet(id, map, await trace(id, pause), wind);
    // The Earth's wind is seen from the first moment, its shock forming; the giants' has settled long since.
    await wind.prepare(id !== 'earth', Math.ceil(planet.windTime(seconds) / STEP), pause, like?.wind);
    return planet;
  }

  private constructor(readonly id: BodyId, private readonly map: THREE.Texture | null, traced: TracedLine[], private readonly wind: Wind) {
    this.radiusKm = radiusKm(id);
    const squash = id === 'earth' ? 0.99665 : planetShape(id).axisRatio;
    if (map) map.anisotropy = 8;
    // Three's sphere has its poles on y and its seam at -x: turned to have them on z, longitude 0 in the map's middle.
    const sphere = new THREE.SphereGeometry(1, 96, 64).rotateX(Math.PI / 2);
    this.globe = new THREE.Mesh(sphere, new THREE.ShaderMaterial({
      vertexShader: GLOBE_VERTEX, fragmentShader: GLOBE_FRAGMENT,
      uniforms: { uMap: { value: map }, uHasMap: { value: map ? 1 : 0 }, uColour: { value: new THREE.Vector3(...LOOKS[id].colour) }, uAir: { value: id === 'earth' ? 1 : 0.25 }, uNear: { value: 0 }, uSquash: { value: squash } },
    }));
    if (id === 'saturn') {
      const km = this.radiusKm;
      this.ring = new THREE.Mesh(new THREE.RingGeometry(SATURN_RINGS[0].innerKm / km, SATURN_RINGS[SATURN_RINGS.length - 1].outerKm / km, 160, 1), new THREE.ShaderMaterial({
        vertexShader: RING_VERTEX, fragmentShader: RING_FRAGMENT, side: THREE.DoubleSide, transparent: true,
        uniforms: { uBands: { value: SATURN_RINGS.map((b) => new THREE.Vector4(b.innerKm / km, b.outerKm / km, b.opticalDepth, b.albedo)) }, uSquash: { value: squash }, uSun: { value: new THREE.Vector3() } },
      }));
    }
    const { nose, flare } = SHELLS[id];
    const shell = { value: new THREE.Vector2(nose, flare) };
    const positions: number[] = [];
    const colours: number[] = [];
    const runs: number[] = [];
    const colour = [0, 0, 0];
    for (const line of traced) {
      const count = line.strengths.length;
      for (let i = 0; i + 1 < count; i++) {
        for (const k of [i, i + 1]) {
          positions.push(line.points[k * 3], line.points[k * 3 + 1], line.points[k * 3 + 2]);
          strengthColor(line.strengths[k], colour);
          // The app's colours are for a screen; here light adds up.
          colours.push(colour[0] ** 2.2, colour[1] ** 2.2, colour[2] ** 2.2);
          // Closed lines grow from both feet and meet; open ones run out.
          const run = k / (count - 1);
          runs.push(line.end === 'inner' ? 1 - Math.abs(1 - 2 * run) : run);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('aColour', new THREE.Float32BufferAttribute(colours, 3));
    geometry.setAttribute('aRun', new THREE.Float32BufferAttribute(runs, 1));
    this.lines = new THREE.LineSegments(geometry, new THREE.ShaderMaterial({
      vertexShader: LINES_VERTEX, fragmentShader: PLAIN_FRAGMENT, uniforms: { uShell: shell, uTurn: { value: new THREE.Matrix3() }, uBright: { value: 1 }, uFade: { value: 1.25 } }, ...GLOW,
    }));
    const profile = Array.from({ length: 90 }, (_, i) => {
      const angle = (i / 89) * 2.62;
      const r = nose * (2 / (1 + Math.cos(angle))) ** flare;
      return new THREE.Vector2(r * Math.sin(angle), r * Math.cos(angle));
    });
    // Three turns a profile about y: that is laid along the line to the Sun.
    const skin = new THREE.LatheGeometry(profile, 72).rotateZ(-Math.PI / 2);
    this.skin = new THREE.Mesh(skin, new THREE.ShaderMaterial({
      vertexShader: SKIN_VERTEX, fragmentShader: SKIN_FRAGMENT, side: THREE.DoubleSide, uniforms: { uNose: { value: nose }, uEnd: { value: -profile[89].y / nose }, uBright: { value: 1 } }, ...GLOW,
    }));
    this.lines.frustumCulled = false;
    this.wind.haze.renderOrder = 1;
    this.scene.add(this.globe, this.skin, this.lines, this.wind.streaks, this.wind.haze);
    if (this.ring) this.scene.add(this.ring);
  }

  /** Our seconds as the wind counts them: how many times it could have crossed the distance to the nose. */
  private windTime(t: number): number {
    return (t * LOOKS[this.id].rate * WIND_KM_S) / (SHELLS[this.id].nose * this.radiusKm);
  }

  draw(renderer: THREE.WebGLRenderer, state: PlanetState): void {
    const { camera, wind } = this;
    const { nose } = SHELLS[this.id];
    const km = this.radiusKm;
    camera.position.set(state.from[0] / km, state.from[1] / km, state.from[2] / km);
    camera.quaternion.copy(state.turn);
    const away = camera.position.length();
    camera.near = Math.max(away * 1e-3, (away - 1.1) * 0.25);
    camera.far = away + nose * 9;
    camera.fov = state.fovDeg;
    camera.aspect = state.aspect;
    camera.updateProjectionMatrix();
    const { body, field } = turned(this.id, state.t * LOOKS[this.id].rate);
    const m = new THREE.Matrix4().set(body[0], body[1], body[2], 0, body[3], body[4], body[5], 0, body[6], body[7], body[8], 0, 0, 0, 0, 1);
    this.globe.quaternion.setFromRotationMatrix(m);
    this.globe.material.uniforms.uNear.value = state.near;
    if (this.ring) {
      this.ring.quaternion.copy(this.globe.quaternion);
      this.ring.material.uniforms.uSun.value.set(...applyMat3(transposeMat3(body), [1, 0, 0]));
    }
    this.lines.visible = state.lines > 0;
    (this.lines.material.uniforms.uTurn.value as THREE.Matrix3).set(...field);
    this.lines.material.uniforms.uBright.value = state.lines;
    this.lines.material.uniforms.uFade.value = 1.25 * state.grow;
    this.skin.visible = state.skin > 0;
    this.skin.material.uniforms.uBright.value = state.skin;
    wind.streaks.visible = state.wind > 0;
    wind.haze.visible = state.haze > 0;
    if (wind.streaks.visible || wind.haze.visible) {
      wind.seek(this.windTime(state.t));
      wind.streaks.material.uniforms.uBright.value = state.wind;
      wind.haze.material.uniforms.uBright.value = state.haze;
      (wind.haze.material.uniforms.uFrom.value as THREE.Vector3).copy(camera.position);
    }
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, camera);
    renderer.autoClear = autoClear;
  }

  dispose(): void {
    this.wind.dispose();
    this.map?.dispose();
    for (const mesh of [this.globe, this.lines, this.skin, ...(this.ring ? [this.ring] : [])]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}

/** How far the Sun is from each planet at the moment shown, km. */
export function sunDistanceKm(id: BodyId): number {
  const p = id === 'earth' ? sunGeocentricAu(DATE) : heliocentricIcrsAu(id, julianEphemerisDate(DATE));
  return Math.hypot(p[0], p[1], p[2]) * AU_KM;
}
