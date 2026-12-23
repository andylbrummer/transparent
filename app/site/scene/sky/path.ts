/**
 * Where the sky chapter looks, how wide, and in what light, at each moment. Directions are unit vectors in galactic
 * coordinates (x to the galactic centre, z to the north galactic pole), as the maps are laid out. Pure: no WebGL.
 */

import { valueAt, type Track, type Vec3 } from '../flight';

export const SECONDS = 57;
const RAD = Math.PI / 180;

/** ICRS to galactic, rows (ESA 1997, the Hipparcos catalogue, vol. 1, 1.5.3). */
const TO_GALACTIC: readonly Vec3[] = [
  [-0.0548755604162154, -0.873437090234885, -0.4838350155487132],
  [0.4941094278755837, -0.4448296299600112, 0.746982244497219],
  [-0.8676661490190047, -0.1980763734312015, 0.4559837761750669],
];

export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sum = (a: Vec3, p: number, b: Vec3, q: number): Vec3 => [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q];
const unit = (a: Vec3): Vec3 => sum(a, 1 / Math.hypot(...a), a, 0);

/** A direction from a longitude and latitude, degrees, in whichever frame they are given. */
export const lonLat = (lon: number, lat: number): Vec3 => [
  Math.cos(lat * RAD) * Math.cos(lon * RAD),
  Math.cos(lat * RAD) * Math.sin(lon * RAD),
  Math.sin(lat * RAD),
];
export const toGalactic = (v: Vec3): Vec3 => [dot(TO_GALACTIC[0], v), dot(TO_GALACTIC[1], v), dot(TO_GALACTIC[2], v)];
export const fromIcrs = (ra: number, dec: number): Vec3 => toGalactic(lonLat(ra, dec));

/** Which way east and north are at a place on the sky (ICRS), galactic; `turn` rotates both, degrees from north to east. */
export function tangent(ra: number, dec: number, turn = 0): { at: Vec3; east: Vec3; north: Vec3 } {
  const east = toGalactic(lonLat(ra + 90, 0));
  const north = toGalactic(lonLat(ra + 180, 90 - dec));
  const [c, s] = [Math.cos(turn * RAD), Math.sin(turn * RAD)];
  return { at: fromIcrs(ra, dec), east: sum(east, c, north, -s), north: sum(north, c, east, s) };
}

/** East, north and up at a latitude when `sidereal` (degrees of right ascension) is due south. */
export function horizon(lat: number, sidereal: number): { east: Vec3; north: Vec3; up: Vec3 } {
  return { east: toGalactic(lonLat(sidereal + 90, 0)), north: toGalactic(lonLat(sidereal + 180, 90 - lat)), up: toGalactic(lonLat(sidereal, lat)) };
}

export const ORION: Vec3 = fromIcrs(83.6, 0.5);
/** The Trapezium: theta-1 Orionis C. */
export const TRAPEZIUM: Vec3 = fromIcrs(83.8186, -5.3897);
/** The Sun's motion against the background: Planck 2018 results I, 3362.08 microkelvin toward l 264.021, b 48.253. */
export const DIPOLE: Vec3 = lonLat(264.021, 48.253);
export const DIPOLE_UK = 3362.08;
export const BACKGROUND_K = 2.7255;

/** The right ascension due south over Fuji: about seven minutes of the sky's turning pass in each second. */
const SOUTH: Track = [[0, 10], [2, 13], [12, 30]];
export const siderealAt = (t: number): number => valueAt(SOUTH, t);

const smooth = (from: number, to: number, t: number): number => {
  const u = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return u * u * u * (u * (6 * u - 15) + 10);
};
const between = (from: number, to: number, t: number): number => Math.min(1, Math.max(0, (t - from) / (to - from)));

/** How far apart the top and bottom of a landscape picture are, degrees. */
export const START_WIDTH = 50;
const NEAREST = 0.27;
export function widthAt(t: number): number {
  const log = (from: number, to: number, u: number): number => from * (to / from) ** u;
  if (t < 8) return 42 + (START_WIDTH - 42) * smooth(0, 8, t);
  if (t < 21.5) return log(START_WIDTH, NEAREST, smooth(8, 20.5, t));
  if (t < 43) return log(NEAREST, 78, smooth(21.5, 28.2, t));
  return 78 + (196 - 78) * smooth(43, 49, t) - (196 - 105) * smooth(52, 60, t);
}

export interface Looking {
  readonly ahead: Vec3;
  readonly right: Vec3;
  readonly up: Vec3;
  /** Half the picture's height on the stereographic plane, where a small angle a is a long. */
  readonly half: number;
}

/** The eye's turn at a moment, before the hand's. */
export function lookAt(t: number, lat: number, aspect: number): Looking {
  const width = widthAt(t);
  const here = horizon(lat, siderealAt(t));
  // A tall picture is given more sky up and down, so that Orion still fits across it, and more of it above the land.
  const tall = aspect < 1.2 ? (1.2 / aspect) ** 0.6 : 1;
  const [az, alt] = [109 * RAD, (13 + 7 * smooth(0, 8, t) + 13 * (tall - 1)) * RAD];
  const level = sum(here.north, Math.cos(az), here.east, Math.sin(az));
  const overFuji = sum(level, Math.cos(alt), here.up, Math.sin(alt));
  let ahead = overFuji;
  let up = here.up;
  if (t >= 8 && t < 21.5) {
    // Toward the nebula at the pace the picture narrows, so that it holds its place in the frame.
    ahead = unit(sum(TRAPEZIUM, 1, sum(overFuji, 1, TRAPEZIUM, -1), (width - NEAREST) / (START_WIDTH - NEAREST)));
  } else if (t >= 21.5) {
    const lon = 209 + 151 * (0.75 * smooth(25, 45, t) + 0.25 * between(27, 45, t)) - 9 * smooth(45, 57, t);
    // The last look is up off the Milky Way, where the background needed the least cleaning.
    const alongPlane = lonLat(lon, -19.4 * (1 - smooth(25.5, 30, t)) + 52 * smooth(52.5, 59, t));
    const lean = Math.min(1, (width - NEAREST) / 60);
    ahead = unit(sum(TRAPEZIUM, 1 - lean, alongPlane, lean));
    up = unit(sum(here.up, 1 - smooth(21.5, 28, t), [0, 0, 1], smooth(21.5, 28, t)));
  }
  const right = unit(cross(ahead, up));
  // Not where the view already takes in half the sky and more.
  const taller = 1 + (tall - 1) * Math.min(1, Math.max(0, 1 - (width - 90) / 60));
  return { ahead, right, up: cross(right, ahead), half: 2 * Math.tan((width / 4) * RAD) * taller };
}

/** The same, turned by the hand. */
export function turnBy(look: Looking, yaw: number, pitch: number): Looking {
  const level = sum(look.ahead, Math.cos(yaw), look.right, -Math.sin(yaw));
  const right = sum(look.right, Math.cos(yaw), look.ahead, Math.sin(yaw));
  return { ...look, ahead: sum(level, Math.cos(pitch), look.up, Math.sin(pitch)), right, up: sum(look.up, Math.cos(pitch), level, -Math.sin(pitch)) };
}

/** Where a direction falls in the picture, 0 to 1 from the top left; null when it is behind. */
export function pinned(look: Looking, at: Vec3, aspect: number): { x: number; y: number } | null {
  const depth = dot(at, look.ahead);
  if (depth < -0.85) return null;
  const scale = 2 / (1 + depth) / look.half;
  return { x: 0.5 + (0.5 * scale * dot(at, look.right)) / aspect, y: 0.5 - 0.5 * scale * dot(at, look.up) };
}

export type Light = 'visible' | 'radio' | 'hydrogen' | 'dust' | 'near-infrared' | 'x-ray' | 'gamma';

/** When each kind of light starts to sweep over the last. */
export const LIGHTS: readonly { readonly from: number; readonly light: Light }[] = [
  { from: 0, light: 'visible' },
  { from: 27.2, light: 'radio' },
  { from: 29.7, light: 'hydrogen' },
  { from: 32.1, light: 'dust' },
  { from: 34.5, light: 'near-infrared' },
  { from: 36.9, light: 'visible' },
  { from: 39.3, light: 'x-ray' },
  { from: 41.6, light: 'gamma' },
];
export const SWEEP_SECONDS = 1.3;

/** The light that is giving way, the one that sweeps over it, and how far the sweep has got, 0 to 1. */
export function lightAt(t: number): { under: Light; over: Light; swept: number } {
  let i = LIGHTS.length - 1;
  while (i > 0 && LIGHTS[i].from > t) i--;
  const u = i === 0 ? 1 : between(0, SWEEP_SECONDS, t - LIGHTS[i].from);
  return { under: LIGHTS[Math.max(0, i - 1)].light, over: LIGHTS[i].light, swept: u * u * (3 - 2 * u) };
}

/** The microwave background: how much of it is shown, how its contrast is raised, and what is left in the picture. */
export interface Background {
  readonly shown: number;
  /** How many times larger than life differences of temperature are drawn. */
  readonly contrast: number;
  readonly dipole: number;
  /** Everything else in the sky at 61 GHz, the Milky Way with it (WMAP), against the background alone (Planck). */
  readonly galaxy: number;
}
const CONTRAST_LOG: Track = [[45.4, 0], [47, Math.log10(600)], [50.9, Math.log10(600)], [52.4, Math.log10(5000)]];
export function backgroundAt(t: number): Background {
  return {
    shown: smooth(43.4, 45.2, t),
    contrast: 10 ** valueAt(CONTRAST_LOG, t),
    dipole: 1 - smooth(50, 51.4, t),
    galaxy: 1 - smooth(52.8, 54.4, t),
  };
}

const CAPTIONS: readonly (readonly [number, string])[] = [
  [0, 'orion'],
  [9.5, 'sword'],
  [15.5, 'nebula'],
  [22.6, 'pull-back'],
  [27.8, 'radio'],
  [30.3, 'hydrogen'],
  [32.7, 'dust'],
  [35.1, 'near-infrared'],
  [37.5, 'visible'],
  [39.9, 'x-ray'],
  [42.2, 'gamma'],
  [44.4, 'background-even'],
  [47.4, 'background-motion'],
  [51, 'background-raised'],
  [53.8, 'background-planck'],
];
export const captionAt = (t: number): string => CAPTIONS.reduce((said, [from, id]) => (t >= from ? id : said), CAPTIONS[0][1]);

/** How far a thing shown from `from` to `to` has faded in, 0 to 1. */
export const shownFrom = (t: number, from: number, to: number): number => Math.min(between(from, from + 0.7, t), 1 - between(to - 0.7, to, t));
