/**
 * The Earth inside its magnetosphere: its globe lit by the Sun, the lines of its measured field turning with it and
 * pressed into shape by the wind (shell.ts), the magnetopause, and the wind itself (wind.ts).
 *
 * Everything is in the Earth's own radii and the wind's axes: x toward the Sun, z the north of the planets' orbits.
 */

import * as THREE from 'three';
import type { Vec3 } from '../flight';
import { earthTurned, radiusKm, type LinePairs } from './field';
import type { Trace } from './lines';
import { PRESS_GLSL, SHELLS, WIND_KM_S } from './shell';
import { STEP, Wind } from './wind';

/** The moment it is, for where the Sun is over the Earth: the morning of the flare in the pictures of the Sun. */
export const DATE = new Date('2024-05-09T09:13:00Z');
/** Seconds of the Earth's time in one of ours, how many streaks its wind has, and how far from the Sun's line, in noses. */
const RATE = 200;
const GRAINS = 20000;
const WIDE = 4.4;
/** Where a dipole's lines from each ring of feet would reach, planet radii, and how many to a ring. */
export const EARTH_LINES: Trace = { id: 'earth', arches: [2, 3.2, 5, 7.5, 11, 17, 28, 50], around: 24 };
const SQUASH = 0.99665;
const SHELL = SHELLS.earth;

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
  uniform float uNear;    // how much of the sky the Sun fills from here, 1 at its surface
  varying vec3 vNormal;
  varying vec2 vUv;
  varying vec3 vEye;
  void main() {
    vec3 n = normalize(vNormal), e = normalize(vEye);
    vec3 albedo = pow(texture2D(uMap, vUv).rgb, vec3(2.2));
    // A small Sun lights half the globe; one that fills half the sky lights nearly all of it.
    float lit = mix(max(0.0, n.x), pow(0.5 + 0.5 * n.x, 1.6), uNear);
    vec3 light = mix(vec3(1.0, 0.98, 0.94) * 1.35, vec3(1.0, 0.55, 0.22) * 3.2, uNear);
    float rim = 1.0 - max(0.0, dot(n, e));
    vec3 c = albedo * light * lit + albedo * 0.012;
    c += vec3(0.22, 0.45, 1.0) * pow(rim, 3.0) * (0.02 + lit) * mix(1.0, 0.3, uNear);
    gl_FragColor = vec4(c, 1.0);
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
  readonly radiusKm = radiusKm('earth');
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera();
  private readonly globe: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly lines: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly skin: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  static async load(renderer: THREE.WebGLRenderer, mapUrl: string, lines: Promise<LinePairs>, seconds: number, pause: () => Promise<void>): Promise<Planet> {
    const [map, pairs] = await Promise.all([new THREE.TextureLoader().loadAsync(mapUrl), lines]);
    const wind = new Wind(renderer, SHELL.flare, SHELL.nose, GRAINS, WIDE);
    const planet = new Planet(map, pairs, wind);
    await wind.prepare(Math.ceil(planet.windTime(seconds) / STEP), pause);
    return planet;
  }

  private constructor(private readonly map: THREE.Texture, { positions, colours, runs }: LinePairs, private readonly wind: Wind) {
    map.anisotropy = 8;
    // Three's sphere has its poles on y and its seam at -x: turned to have them on z, longitude 0 in the map's middle.
    const sphere = new THREE.SphereGeometry(1, 96, 64).rotateX(Math.PI / 2);
    this.globe = new THREE.Mesh(sphere, new THREE.ShaderMaterial({
      vertexShader: GLOBE_VERTEX, fragmentShader: GLOBE_FRAGMENT, uniforms: { uMap: { value: map }, uNear: { value: 0 }, uSquash: { value: SQUASH } },
    }));
    const { nose, flare } = SHELL;
    const shell = { value: new THREE.Vector2(nose, flare) };
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColour', new THREE.BufferAttribute(colours, 3));
    geometry.setAttribute('aRun', new THREE.BufferAttribute(runs, 1));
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
  }

  /** Our seconds as the wind counts them: how many times it could have crossed the distance to the nose. */
  private windTime(t: number): number {
    return (t * RATE * WIND_KM_S) / (SHELL.nose * this.radiusKm);
  }

  draw(renderer: THREE.WebGLRenderer, state: PlanetState): void {
    const { camera, wind } = this;
    const { nose } = SHELL;
    const km = this.radiusKm;
    camera.position.set(state.from[0] / km, state.from[1] / km, state.from[2] / km);
    camera.quaternion.copy(state.turn);
    const away = camera.position.length();
    camera.near = Math.max(away * 1e-3, (away - 1.1) * 0.25);
    camera.far = away + nose * 9;
    camera.fov = state.fovDeg;
    camera.aspect = state.aspect;
    camera.updateProjectionMatrix();
    const body = earthTurned(DATE, state.t * RATE);
    const m = new THREE.Matrix4().set(body[0], body[1], body[2], 0, body[3], body[4], body[5], 0, body[6], body[7], body[8], 0, 0, 0, 0, 1);
    this.globe.quaternion.setFromRotationMatrix(m);
    this.globe.material.uniforms.uNear.value = state.near;
    this.lines.visible = state.lines > 0;
    (this.lines.material.uniforms.uTurn.value as THREE.Matrix3).set(...body);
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
    this.map.dispose();
    for (const mesh of [this.globe, this.lines, this.skin]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
