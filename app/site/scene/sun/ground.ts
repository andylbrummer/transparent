/**
 * The sky from the ground (night.ts), with the magnetospheres of the four giants made visible where they are and as large
 * as they are from here. They are drawn in the sky chapter's sky, by its projection: a point of a magnetosphere is a
 * direction from the eye, so nothing can be brought nearer, only looked at through a longer lens.
 */

import * as THREE from 'three';
import { MOON_RADIUS_KM, applyMat3, moonBodyToIcrs } from '@transparent-earth/core';
import moonMap from '../../../public/sky/moon.jpg';
import type { ChapterView, PinnedLabel } from '../chapter';
import type { Vec3 } from '../flight';
import { aimEye, eyeUniforms, fetched, skylineTexture, starPoints, texture, type Manifest } from '../sky/parts';
import { pinned, toGalactic, turnBy } from '../sky/path';
import { DIRECTION, EYE, FULL_SCREEN, GROUND, PROJECT, STARS_FRAGMENT, STARS_VERTEX } from '../sky/shaders';
import { GIANTS, NIGHT_FROM, SECONDS, add, cross, dot, smooth, unit, type BodyId, type GiantId } from './course';
import { giantFieldTurned, radiusKm, windAxes, type LinePairs } from './field';
import type { Trace } from './lines';
import { NIGHT, PLANET_LIGHT, heightAt, nightAt, nightLook, widthInSky } from './night';
import { PRESS_GLSL, SHELLS } from './shell';

/** Seconds of the planets' time in one of ours, for the turning of their fields: 1.5 hours. */
const RATE = 1.5 * 3600;
/** Where a dipole's lines from each ring of feet would reach, planet radii. */
const ARCHES: Readonly<Record<GiantId, readonly number[]>> = {
  jupiter: [5, 16, 30, 55, 100, 200, 420], saturn: [5, 9, 16, 30, 60, 130], uranus: [5, 9, 16, 30, 70], neptune: [5, 9, 16, 32, 80],
};
export const GIANT_LINES: readonly Trace[] = GIANTS.map((id) => ({ id, arches: ARCHES[id], around: 20 }));
/** When they light up, seconds into the chapter. */
const SHOWN_FROM = 37.4;

const SKY = `
  precision highp float;
  ${EYE}
  ${DIRECTION}
  uniform sampler2D uMap;
  uniform float uPixel;
  uniform vec3 uZenith;
  uniform vec3 uMoon;
  varying vec2 vAt;
  void main() {
    vec3 d = normalize(directionAt(vAt));
    vec2 at = vec2(0.5 - atan(d.y, d.x) / 6.2831853, 0.5 + asin(clamp(d.z, -1.0, 1.0)) / 3.14159265);
    vec2 p = vAt * vec2(uAspect, 1.0) * uHalf;
    float level = max(0.0, log2(uPixel / (1.0 + 0.25 * dot(p, p)) * 2048.0 / 6.2831853) - 0.2);
    float height = max(0.0, dot(d, uZenith));
    // The Moon, all but full, lights the air: the Milky Way is nearly lost in it. Close up, the map would only be a blur.
    vec3 c = 0.5 * smoothstep(0.03, 0.4, uHalf) * pow(textureLod(uMap, at, level).rgb, vec3(2.2)) * exp(-0.16 / (height + 0.05));
    c += vec3(0.004, 0.0075, 0.018) + vec3(0.02, 0.028, 0.042) * exp(-height * 6.0);
    c += vec3(0.02, 0.028, 0.04) * exp(-6.0 * acos(clamp(dot(d, uMoon), -1.0, 1.0)));
    gl_FragColor = vec4(c, 1.0);
  }
`;

/** From the wind's axes at a planet to the sky: `uFar` is a planet radius over the planet's distance. */
const TO_SKY = `
  uniform vec3 uWay;
  uniform mat3 uWind;
  uniform float uFar;
  vec4 inSky(vec3 p) {
    vec3 at = project(normalize(uWay + uFar * (uWind * p)));
    return at.z < 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(at.xy, 0.0, 1.0);
  }
`;
const LINES_VERTEX = `
  ${EYE}
  ${PROJECT}
  ${PRESS_GLSL}
  ${TO_SKY}
  uniform mat3 uTurn;
  uniform float uBright;
  uniform float uGrown;
  attribute vec3 aColour;
  attribute float aRun;
  varying vec3 vColour;
  void main() {
    vec3 p = press(uTurn * position);
    // The tail is wider than the width we give; it is let go behind the planet.
    float glow = smoothstep(-0.35, 0.0, p.x / uShell.x) * mix(0.35, 1.0, smoothstep(0.05, 0.6, length(p) / uShell.x));
    vColour = aColour * uBright * glow * smoothstep(1.25 * uGrown, 1.25 * uGrown - 0.25, aRun);
    gl_Position = inSky(p);
  }
`;
const PLAIN_FRAGMENT = 'varying vec3 vColour; void main() { gl_FragColor = vec4(vColour, 1.0); }';
/** The magnetopause from its nose to the planet's middle: a film, seen best edge on, whose rim is as wide as the width we give. */
const SKIN_VERTEX = `
  ${EYE}
  ${PROJECT}
  ${TO_SKY}
  uniform float uNose;
  varying float vEdge;
  varying float vAlong;
  void main() {
    vEdge = 1.0 - abs(dot(normalize(uWind * normal), uWay));
    vAlong = position.x / uNose;
    gl_Position = inSky(position);
  }
`;
const SKIN_FRAGMENT = `
  uniform float uBright;
  varying float vEdge;
  varying float vAlong;
  void main() {
    gl_FragColor = vec4(vec3(1.0, 0.5, 0.25) * uBright * (0.035 + 0.10 * vEdge * vEdge + 0.85 * smoothstep(0.09, 0.0, vAlong)), 1.0);
  }
`;

/** A square in the sky about a direction: the Moon, its outline for size, and the glow of what is too small to see. */
const SPOT_VERTEX = `
  ${EYE}
  ${PROJECT}
  uniform vec3 uTo;
  uniform vec3 uAcross;
  uniform vec3 uOver;
  uniform float uSize;
  varying vec2 vDisc;
  void main() {
    vDisc = position.xy * 1.05;
    vec3 at = project(normalize(uTo + uSize * (vDisc.x * uAcross + vDisc.y * uOver)));
    gl_Position = at.z < 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(at.xy, 0.0, 1.0);
  }
`;
const MOON_FRAGMENT = `
  precision highp float;
  uniform sampler2D uMap;
  uniform vec3 uTo;
  uniform vec3 uAcross;
  uniform vec3 uOver;
  uniform vec3 uSun;
  uniform mat3 uToBody;
  varying vec2 vDisc;
  void main() {
    float r = length(vDisc);
    float soft = max(fwidth(r), 1.0e-5);
    if (r > 1.0) discard;
    vec3 n = vDisc.x * uAcross + vDisc.y * uOver - sqrt(1.0 - r * r) * uTo;
    vec3 b = uToBody * n;
    vec2 at = vec2(0.5 + atan(b.y, b.x) / 6.2831853, 0.5 + asin(clamp(b.z, -1.0, 1.0)) / 3.14159265);
    // Lommel and Seeliger's law: dust, not chalk, so a full Moon is as bright at its edge as in the middle.
    float sun = dot(n, uSun), eye = sqrt(1.0 - r * r);
    float lit = smoothstep(0.0, 0.02, sun) * min(1.2, 2.0 * sun / (max(sun, 0.0) + eye + 1.0e-4));
    gl_FragColor = vec4(pow(texture2D(uMap, at).rgb, vec3(1.7)) * 1.15 * lit + 0.004, smoothstep(1.0, 1.0 - 1.5 * soft, r));
  }
`;
const OUTLINE_FRAGMENT = `
  uniform float uBright;
  varying vec2 vDisc;
  void main() {
    float off = abs(length(vDisc) - 1.0) / fwidth(length(vDisc));
    gl_FragColor = vec4(vec3(0.62, 0.72, 0.9) * uBright * smoothstep(1.6, 0.4, off), 1.0);
  }
`;
const SPECK_FRAGMENT = `
  uniform float uBright;
  varying vec2 vDisc;
  void main() { float r = length(vDisc); gl_FragColor = vec4(vec3(1.0, 0.5, 0.25) * uBright * exp(-5.0 * r * r) * smoothstep(1.0, 0.8, r), 1.0); }
`;

const GLOW = { blending: THREE.AdditiveBlending, transparent: true } as const;
const FLAT = { depthTest: false, depthWrite: false } as const;
const vector = (v: Vec3): THREE.Vector3 => new THREE.Vector3(...v);

interface Bubble {
  readonly id: GiantId;
  /** Half its width in the sky, radians. */
  readonly half: number;
  readonly lines: THREE.ShaderMaterial;
  readonly skin: THREE.ShaderMaterial;
  readonly speck: THREE.ShaderMaterial;
}

export class Ground {
  private readonly night = nightAt(NIGHT);
  private readonly eye = eyeUniforms();
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly bubbles: readonly Bubble[];
  private readonly outline: THREE.ShaderMaterial;
  private readonly glare: THREE.ShaderMaterial;
  private readonly kept: { dispose(): void }[] = [];

  static async load(base: string, lines: ReadonlyMap<BodyId, Promise<LinePairs>>): Promise<Ground> {
    const from = `${base}sky/`;
    const around = (t: THREE.Texture): void => { t.wrapS = THREE.RepeatWrapping; };
    const [about, data, sky, land, moon] = await Promise.all([
      fetched(`${from}sky.json`).then((r) => r.json() as Promise<Manifest>), fetched(`${from}sky.bin`).then((r) => r.arrayBuffer()),
      texture(`${from}visible.webp`, around), texture(`${from}ground.webp`, around), new THREE.TextureLoader().loadAsync(moonMap),
    ]);
    // Without smaller copies: along the far side's seam the smallest would be read.
    moon.generateMipmaps = false;
    moon.minFilter = THREE.LinearFilter;
    const drawn = new Map<BodyId, LinePairs>();
    for (const { id } of GIANT_LINES) drawn.set(id, await lines.get(id)!);
    return new Ground(about, data, { sky, land, moon }, drawn);
  }

  private constructor(about: Manifest, data: ArrayBuffer, maps: Readonly<Record<'sky' | 'land' | 'moon', THREE.Texture>>, lines: ReadonlyMap<BodyId, LinePairs>) {
    const { night, eye } = this;
    const { way, away, up } = night;
    const skyline = skylineTexture(about, data);
    this.kept.push(skyline, ...Object.values(maps));
    const square = new THREE.PlaneGeometry(2, 2);
    const material = (vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>, more: THREE.ShaderMaterialParameters = {}): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...eye, ...uniforms }, ...FLAT, ...more });
    const add_ = (object: THREE.Mesh | THREE.Points | THREE.LineSegments, order: number): void => {
      object.renderOrder = order;
      object.frustumCulled = false;
      this.scene.add(object);
      this.kept.push(object.geometry, object.material as THREE.Material);
    };
    /** A square's place in the sky, upright there, and half its side, radians. */
    const spot = (to: Vec3, size: number): Record<string, THREE.IUniform> => {
      const across = unit(cross(to, up));
      return { uTo: { value: vector(to) }, uAcross: { value: vector(across) }, uOver: { value: vector(cross(across, to)) }, uSize: { value: size } };
    };

    add_(new THREE.Mesh(square, material(FULL_SCREEN, SKY, { uMap: { value: maps.sky }, uMoon: { value: vector(way.moon) } })), 0);
    add_(new THREE.Points(starPoints(about, data), material(STARS_VERTEX, STARS_FRAGMENT, { uStars: { value: new THREE.Vector2(0.7, 0.7) }, uDepth: { value: 3.4 } }, GLOW)), 1);
    // The planets' glare is the eye's, not theirs: it is kept small enough to leave their magnetospheres clear.
    const planets = starPoints(about, data, GIANTS.map((id) => ({ at: way[id], ...PLANET_LIGHT[id] })));
    planets.setDrawRange(planets.attributes.position.count - GIANTS.length, GIANTS.length);
    this.glare = material(STARS_VERTEX, STARS_FRAGMENT, { uStars: { value: new THREE.Vector2(0.7, 0.7) }, uDepth: { value: 3.4 }, uScale: { value: 1 } }, GLOW);
    add_(new THREE.Points(planets, this.glare), 1);

    this.bubbles = GIANTS.map((id) => {
      const { nose, flare } = SHELLS[id];
      const wind = windAxes(id, NIGHT);
      const [x, y, z] = [0, 1, 2].map((i) => toGalactic([wind[i * 3], wind[i * 3 + 1], wind[i * 3 + 2]]));
      const place = {
        uWay: { value: vector(way[id]) }, uFar: { value: radiusKm(id) / away[id] },
        uWind: { value: new THREE.Matrix3().set(x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]) },
      };
      const geometry = new THREE.BufferGeometry();
      const { positions, colours, runs } = lines.get(id)!;
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('aColour', new THREE.BufferAttribute(colours, 3));
      geometry.setAttribute('aRun', new THREE.BufferAttribute(runs, 1));
      const threads = material(LINES_VERTEX, PLAIN_FRAGMENT, { ...place, uShell: { value: new THREE.Vector2(nose, flare) }, uTurn: { value: new THREE.Matrix3() }, uBright: { value: 0 }, uGrown: { value: 0 } }, GLOW);
      add_(new THREE.LineSegments(geometry, threads), 2);
      const profile = Array.from({ length: 48 }, (_, i) => {
        const angle = (i / 47) * (Math.PI / 2);
        const r = nose * (2 / (1 + Math.cos(angle))) ** flare;
        return new THREE.Vector2(r * Math.sin(angle), r * Math.cos(angle));
      });
      const skin = material(SKIN_VERTEX, SKIN_FRAGMENT, { ...place, uNose: { value: nose }, uBright: { value: 0 } }, { ...GLOW, side: THREE.DoubleSide });
      add_(new THREE.Mesh(new THREE.LatheGeometry(profile, 96).rotateZ(-Math.PI / 2), skin), 2);
      const speck = material(SPOT_VERTEX, SPECK_FRAGMENT, { ...spot(way[id], 0), uBright: { value: 0 } }, GLOW);
      add_(new THREE.Mesh(square, speck), 2);
      return { id, half: widthInSky(id, night) / 2, lines: threads, skin, speck };
    });

    const size = MOON_RADIUS_KM / away.moon;
    const body = moonBodyToIcrs(NIGHT);
    const [bx, by, bz] = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const).map((v) => toGalactic(applyMat3(body, v) as Vec3));
    add_(new THREE.Mesh(square, material(SPOT_VERTEX, MOON_FRAGMENT, {
      ...spot(way.moon, size), uMap: { value: maps.moon }, uSun: { value: vector(night.sunward) }, uToBody: { value: new THREE.Matrix3().set(...bx, ...by, ...bz) },
    }, { transparent: true })), 3);
    // As large as the Moon, round Saturn: the one thing here that is not in the sky.
    this.outline = material(SPOT_VERTEX, OUTLINE_FRAGMENT, { ...spot(way.saturn, size), uBright: { value: 0 } }, GLOW);
    add_(new THREE.Mesh(square, this.outline), 3);

    add_(new THREE.Mesh(square, material(FULL_SCREEN, GROUND, {
      uEastward: { value: vector(night.east) }, uNorthward: { value: vector(night.north) }, uSkyline: { value: skyline }, uLand: { value: maps.land },
      uLandSpan: { value: new THREE.Vector2(about.ground.low, about.ground.high) },
    }, { transparent: true })), 4);
  }

  /** Draws the moment onto the renderer's target, `size` pixels large, and says how tall the picture is, degrees, and where the names go. */
  draw(renderer: THREE.WebGLRenderer, t: number, view: ChapterView, size: THREE.Vector2): { readonly degrees: number; readonly labels: PinnedLabel[] } {
    const { eye, night } = this;
    const degrees = heightAt(t, view.aspect);
    // The hand turns the eye less when the view is narrow: as far across the picture, not across the sky.
    const hand = Math.min(1, degrees / 60);
    const look = turnBy(nightLook(t, view.aspect, night), view.yaw * hand, view.pitch * hand);
    aimEye(eye, look, view.aspect, size, night.up);
    this.glare.uniforms.uScale.value = eye.uScale.value * 0.27;
    const on = smooth(SHOWN_FROM, SHOWN_FROM + 1.6, t);
    for (const { id, half, lines, skin, speck } of this.bubbles) {
      const px = half / eye.uPixel.value;
      // The fewer pixels its thousands of lines fall on, the fainter each is drawn, and the more its glow stands for all of it.
      const seen = Math.min(1, px / 260);
      lines.uniforms.uBright.value = on * 3 * seen * Math.min(1, px / 6);
      lines.uniforms.uGrown.value = smooth(SHOWN_FROM, SHOWN_FROM + 2.5, t);
      (lines.uniforms.uTurn.value as THREE.Matrix3).set(...giantFieldTurned(id, NIGHT, (t - NIGHT_FROM) * RATE));
      skin.uniforms.uBright.value = on * (0.6 + 1.6 * smooth(60, 12, px)) * Math.min(1, px / 3);
      speck.uniforms.uSize.value = Math.max(half * 1.3, 7 * eye.uScale.value * eye.uPixel.value);
      speck.uniforms.uBright.value = on * 0.5 * smooth(30, 6, px);
    }
    this.outline.uniforms.uBright.value = 0.5 * smooth(50.4, 51.4, t) * (1 - smooth(54, 54.8, t));
    renderer.render(this.scene, this.camera);

    const { way, away } = night;
    const over = (at: Vec3, radius: number): Vec3 => unit(add(at, unit(add(night.up, at, -dot(at, night.up))), radius));
    const moon = MOON_RADIUS_KM / away.moon;
    const names: readonly { readonly id: string; readonly at: Vec3; readonly during: readonly (readonly [number, number])[] }[] = [
      { id: 'mount-fuji', at: night.fuji, during: [[36.2, 41], [56, SECONDS + 1]] },
      { id: 'moon', at: over(way.moon, moon), during: [[36.2, 49], [56, SECONDS + 1]] },
      ...this.bubbles.map(({ id, half }) => ({ id, at: over(way[id], half), during: [[SHOWN_FROM, SECONDS + 1]] as const })),
      { id: 'moon-size', at: over(way.saturn, -moon), during: [[51.2, 54.4]] },
    ];
    const labels = names.map(({ id, at, during }) => {
      const where = pinned(look, at, view.aspect);
      const inside = where !== null && where.x > 0.02 && where.x < 0.98 && where.y > 0.03 && where.y < 0.97;
      return { id, x: where?.x ?? 0, y: where?.y ?? 0, shown: inside ? Math.max(0, ...during.map(([from, to]) => Math.min(1, t - from, to - t))) : 0 };
    });
    return { degrees, labels };
  }

  dispose(): void {
    for (const each of this.kept) each.dispose();
  }
}
