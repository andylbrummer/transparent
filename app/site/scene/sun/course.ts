/**
 * The way through the chapter: where the camera is, how far the Earth has got from the Sun, and the Earth's side it is on.
 * All of it is arithmetic in the numbers of JavaScript, whose 16 digits hold a metre at the distance of the Sun; the
 * graphics card, with 7, is only ever told where things are from the camera. From NIGHT_FROM on the camera is on the ground
 * (night.ts).
 *
 * Two sets of axes, both in km. On the Sun: east, north and up from one spot on its surface, on the quiet Sun
 * just north of the great sunspots of 9 May 2024. In space ("the wind's axes"): x toward the Sun, z the north of the planets' orbits, y square to both, from
 * the middle of the Earth. The two are the same axes turned: up from the Sun is away from it, -x.
 */

import type { Vec3 } from '../flight';

export const SUN_KM = 695700;
export const AU_KM = 149597870.7;
export const SECONDS = 60;
/** When the camera comes to stand on the ground, looking up. */
export const NIGHT_FROM = 35.6;

/** The spot flown to, as a direction from the Sun's middle in the picture's axes: solar west, solar north, toward the Earth. */
export const SPOT: Vec3 = unit([0.47, -0.155, 0.869]);

export type Keys = readonly (readonly [t: number, value: number])[];

/**
 * A smooth curve through keys that never passes a key before turning back (Fritsch and Carlson's limit on the slopes):
 * a camera that comes to rest above a surface must not dip into it.
 */
export function curve(keys: Keys, t: number): number {
  const last = keys.length - 1;
  if (t <= keys[0][0]) return keys[0][1];
  if (t >= keys[last][0]) return keys[last][1];
  const i = keys.findIndex(([at]) => at > t) - 1;
  const rise = (k: number): number => (keys[k + 1][1] - keys[k][1]) / (keys[k + 1][0] - keys[k][0]);
  const slope = (k: number): number => {
    if (k === 0 || k === last) return 0;
    const [a, b] = [rise(k - 1), rise(k)];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const span = keys[i + 1][0] - keys[i][0];
  const u = (t - keys[i][0]) / span;
  const [m0, m1] = [slope(i) * span, slope(i + 1) * span];
  return (2 * u ** 3 - 3 * u ** 2 + 1) * keys[i][1] + (u ** 3 - 2 * u ** 2 + u) * m0 + (3 * u ** 2 - 2 * u ** 3) * keys[i + 1][1] + (u ** 3 - u ** 2) * m1;
}

/** The same through values that run over many powers of ten: even steps of zoom, not of kilometres. */
export function zoom(keys: Keys, t: number): number {
  return Math.exp(curve(keys.map(([at, value]) => [at, Math.log(value)] as const), t));
}

export function smooth(a: number, b: number, x: number): number {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

export function unit([x, y, z]: Vec3): Vec3 {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
}
export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const mix = (a: Vec3, b: Vec3, k: number): Vec3 => add(a, add(b, a, -1), k);

/** The sunspots, passed over on the way. */
const SUNSPOTS: Vec3 = unit([0.445, -0.265, 0.855]);

/** Solar east (against the picture's west), north and up at the spot, in the picture's axes. */
export const SPOT_AXES: readonly [Vec3, Vec3, Vec3] = (() => {
  // Along the surface to the right in the picture, so that the way down does not turn.
  const right = unit(cross([0, 1, 0], SPOT));
  return [right, cross(SPOT, right), SPOT];
})();

/** Height of the camera over the Sun's surface on the way down, km. */
const HEIGHT: Keys = [[0, 9.4e6], [4.5, 3.1e6], [8.5, 260000], [11.8, 27000], [15, 6000], [18.5, 4600], [21, 6500]];
/** From over the middle of the Sun's face, as the Earth sees it, to over the sunspots (1), and on to the spot (2). */
const OVER: Keys = [[1, 0], [8, 1], [9, 1.04], [11.8, 2]];
/** How far the camera looks up from straight down, degrees. */
const PITCH: Keys = [[9.5, 0], [15, 72], [21, 80]];
/** How far short of the Earth's foot the camera is, km: it flies toward it over the granules. */
const SHORT: Keys = [[9.5, 0], [12.5, -40000], [21, -24000]];

/** The Earth's distance from the Sun's surface, km: it hangs by it for scale, then goes home. */
const EARTH_HEIGHT: Keys = [[20.5, 9800], [22.3, 90000], [24.5, 9e6], [27.2, AU_KM - SUN_KM]];
export const earthHeight = (t: number): number => zoom(EARTH_HEIGHT, t);

export type BodyId = 'earth' | 'jupiter' | 'saturn' | 'uranus' | 'neptune';
export type GiantId = Exclude<BodyId, 'earth'>;
export const GIANTS: readonly GiantId[] = ['jupiter', 'saturn', 'uranus', 'neptune'];
export const BODIES: readonly BodyId[] = ['earth', ...GIANTS];

/** How far from the middle of the Earth, km: back until its magnetosphere is seen whole, then in to its night side. */
const AWAY: Keys = [[21, 27000], [24, 25000], [27.6, 62000], [30.8, 620000], [32.4, 640000], [NIGHT_FROM, 8700]];
/** Round from the Sun's side, and up from the plane of the orbits, degrees. */
const ROUND: Keys = [[21, 80], [27, 72], [31, 62], [32.4, 64], [NIGHT_FROM, 112]];
const RAISED: Keys = [[21, -10], [25, 4], [31, 17], [32.4, 18], [NIGHT_FROM, 38]];

export interface Pose {
  /** Where the camera is, km, in the wind's axes from the Earth. */
  readonly eye: Vec3;
  /** Which way it looks, and which way its head points: unit vectors, not quite square to each other. */
  readonly look: Vec3;
  readonly up: Vec3;
}

const DEG = Math.PI / 180;

/** From the Sun's axes at the spot to the wind's. The point is measured from the spot. */
export const toWind = ([e, n, u]: Vec3, height: number): Vec3 => [height - u, -e, n];
const turnToWind = ([e, n, u]: Vec3): Vec3 => [-u, -e, n];
/** And back. */
export const toSpot = ([x, y, z]: Vec3, height: number): Vec3 => [-y, z, height - x];

/** On the way down and over the surface: the camera held to the Sun. */
function overSun(t: number): Pose {
  const height = zoom(HEIGHT, t);
  const way = curve(OVER, t);
  const over = unit(way < 1 ? mix([0, 0, 1], SUNSPOTS, way) : mix(SUNSPOTS, SPOT, way - 1));
  // The spot's axes, for a place in the picture's.
  const inSpot = (v: Vec3): Vec3 => [dot(v, SPOT_AXES[0]), dot(v, SPOT_AXES[1]), dot(v, SPOT_AXES[2])];
  const up = inSpot(over);
  const r = SUN_KM + height;
  const east = curve(SHORT, t);
  const eye: Vec3 = [up[0] * r + east, up[1] * r, up[2] * r - SUN_KM - (east * east) / (2 * SUN_KM)];
  // Overhead here, and the way ahead: along the ground toward the Earth's foot.
  const zenith = unit([eye[0], eye[1], eye[2] + SUN_KM]);
  const ahead = unit(add([1, 0, 0], zenith, -zenith[0]));
  const north = unit(cross(zenith, ahead));
  const pitch = curve(PITCH, t) * DEG;
  // Straight down, north is up in the picture; looking ahead, the sky is.
  const turn = smooth(9, 13, t);
  const head = unit(mix(north, ahead, turn));
  const look = unit(add(mix([0, 0, 0], ahead, Math.sin(pitch)), zenith, -Math.cos(pitch)));
  return { eye: toWind(eye, earthHeight(t)), look: turnToWind(look), up: turnToWind(unit(add(mix([0, 0, 0], head, Math.cos(pitch)), zenith, Math.sin(pitch)))) };
}

/** From the Earth on: the camera held to it. */
function aboutEarth(t: number): Pose {
  const [az, el] = [curve(ROUND, t) * DEG, curve(RAISED, t) * DEG];
  const from: Vec3 = [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)];
  return { eye: mix([0, 0, 0], from, zoom(AWAY, t)), look: [-from[0], -from[1], -from[2]], up: unit(mix([-1, 0, 0], [0, 0, 1], smooth(21.6, 26, t))) };
}

/** Until the camera stands on the ground. */
export function pose(t: number): Pose {
  if (t <= 17) return overSun(t);
  if (t >= 21) return aboutEarth(t);
  const [a, b, k] = [overSun(t), aboutEarth(21), smooth(17, 21, t)];
  return { eye: mix(a.eye, b.eye, k), look: unit(mix(a.look, b.look, k)), up: unit(mix(a.up, b.up, k)) };
}

/** The line of copy for the moment, by id. */
const CAPTIONS: readonly (readonly [from: number, id: string])[] = [
  [0, 'corona'],
  [8, 'sunspots'],
  [12, 'granulation'],
  [17.5, 'earth-for-scale'],
  [21.5, 'solar-wind'],
  [27, 'magnetosphere'],
  [36, 'night'],
  [42, 'jupiter'],
  [49.6, 'saturn'],
  [55.4, 'over-fuji'],
];
export function captionAt(t: number): string {
  return [...CAPTIONS].reverse().find(([from]) => t >= from)?.[1] ?? CAPTIONS[0][1];
}

/** What the counter reads until the camera is on the ground, km: height over the Sun's surface, which from the Earth on is the Earth's own. */
export function counter(t: number): number {
  if (t >= 21) return earthHeight(t);
  const [x, y, z] = pose(t).eye;
  return Math.hypot(earthHeight(t) + SUN_KM - x, y, z) - SUN_KM;
}
