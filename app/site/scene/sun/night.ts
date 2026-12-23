/**
 * The last part of the chapter, from the ground: the sky over the Asagiri Highland, west of Fuji, at one moment, 22:00 on
 * 11 September 2022 in Japan, when the Moon was beside Jupiter and all four giants were up. Where everything is, how
 * large it is from there, and where the eye turns. Directions are unit vectors in the sky chapter's galactic axes;
 * distances are km. Pure: no WebGL.
 */

import { AU_KM, applyMat3, enuBasis, geodeticToEcef, heliocentricIcrsAu, icrsToEcefMatrix, julianEphemerisDate, moonGeocentricKm, sunGeocentricAu, transposeMat3 } from '@transparent-earth/core';
import type { Vec3 } from '../flight';
import { toGalactic, type Looking } from '../sky/path';
import { GIANTS, NIGHT_FROM, SECONDS, add, cross, curve, dot, mix, smooth, unit, zoom, type GiantId, type Keys } from './course';
import { radiusKm } from './field';
import { SHELLS } from './shell';

export type Lit = GiantId | 'moon';

export const NIGHT = new Date('2022-09-11T13:00:00Z');
/** The place whose skyline and land the sky chapter has (sky.json), and its height, m. */
const STAND = { lat: 35.41, lon: 138.565, alt: 900 };
/** Fuji's summit from there, degrees round from north and up. */
const FUJI = { az: 109, alt: 11.5 };

/** How bright each planet was, magnitudes, and its colour index: JPL Horizons for the place and the moment, and Mallama et al. 2017, doi:10.1016/j.icarus.2016.09.023. */
export const PLANET_LIGHT: Readonly<Record<GiantId, { readonly magnitude: number; readonly bv: number }>> = {
  jupiter: { magnitude: -2.91, bv: 0.87 }, saturn: { magnitude: 0.45, bv: 1.09 }, uranus: { magnitude: 5.72, bv: 0.5 }, neptune: { magnitude: 7.69, bv: 0.39 },
};

const DEG = Math.PI / 180;

export interface Night {
  /** East, north and up where the eye stands. */
  readonly east: Vec3;
  readonly north: Vec3;
  readonly up: Vec3;
  readonly fuji: Vec3;
  /** Which way each thing is, and how far. */
  readonly way: Readonly<Record<Lit, Vec3>>;
  readonly away: Readonly<Record<Lit, number>>;
  /** Toward the Sun from the Moon. */
  readonly sunward: Vec3;
}

/** The direction so many degrees round from north and up. */
function toward({ east, north, up }: Pick<Night, 'east' | 'north' | 'up'>, az: number, alt: number): Vec3 {
  const level = add(mix([0, 0, 0], north, Math.cos(az * DEG)), east, Math.sin(az * DEG));
  return unit(add(mix([0, 0, 0], level, Math.cos(alt * DEG)), up, Math.sin(alt * DEG)));
}

export function nightAt(utc: Date): Night {
  const toIcrs = transposeMat3(icrsToEcefMatrix(utc));
  const icrs = ({ x, y, z }: { readonly x: number; readonly y: number; readonly z: number }, k = 1): Vec3 => {
    const v = applyMat3(toIcrs, [x * k, y * k, z * k]);
    return [v[0], v[1], v[2]];
  };
  const { e, n, u } = enuBasis(STAND);
  const eye = icrs(geodeticToEcef(STAND), 1e-3);
  const sun = sunGeocentricAu(utc);
  const moon = moonGeocentricKm(utc);
  const jde = julianEphemerisDate(utc);
  const from = (id: Lit): Vec3 => {
    if (id === 'moon') return add(moon, eye, -1);
    const p = heliocentricIcrsAu(id, jde);
    return add([(p[0] + sun[0]) * AU_KM, (p[1] + sun[1]) * AU_KM, (p[2] + sun[2]) * AU_KM], eye, -1);
  };
  const all = ([...GIANTS, 'moon'] as const).map((id) => [id, from(id)] as const);
  const each = <T>(of: (v: Vec3) => T): Record<Lit, T> => Object.fromEntries(all.map(([id, v]) => [id, of(v)])) as Record<Lit, T>;
  const [east, north, up] = [e, n, u].map((v) => toGalactic(icrs(v)));
  return {
    east, north, up, fuji: toward({ east, north, up }, FUJI.az, FUJI.alt),
    way: each((v) => toGalactic(unit(v))), away: each((v) => Math.hypot(...v)),
    sunward: toGalactic(unit(add([sun[0] * AU_KM, sun[1] * AU_KM, sun[2] * AU_KM], moon, -1))),
  };
}

/** Half the width of a magnetosphere, planet radii: at the planet's middle, square to the Sun's line. Behind the planet it is wider still. */
export const halfWidth = (id: GiantId): number => SHELLS[id].nose * 2 ** SHELLS[id].flare;
/** How wide it is in the sky, radians. */
export const widthInSky = (id: GiantId, night: Night): number => (2 * halfWidth(id) * radiusKm(id)) / night.away[id];

/** How wide the picture is, degrees, across its shorter side: all four, then the Moon and Jupiter, then Saturn, then the two over Fuji. */
const SPAN: Keys = [[NIGHT_FROM, 76], [40.4, 74], [44, 4.7], [47.6, 4.1], [50, 36], [52.8, 1.5], [53.8, 1.35], [55.2, 20], [56.4, 50], [SECONDS, 48]];
/** What it is turned to: 0 the whole scene, 1 the Moon and Jupiter, 2 Saturn, 3 the first two with Fuji. */
const TURN: Keys = [[40.4, 0], [43.2, 1], [48.4, 1], [51.6, 2], [54.6, 2], [58, 3]];
/** A tall screen cannot hold the whole scene: there the eye goes along it, degrees round from north. */
const ALONG: Keys = [[NIGHT_FROM, 98], [40.4, 122]];

/** The page's words lie over the foot of the picture: what it is turned to is raised by this much of its height, on a wide screen and on a tall one. */
const RAISED = { wide: 0.14, tall: 0.1 } as const;

/** How tall the picture is, degrees. */
export function heightAt(t: number, aspect: number): number {
  const span = zoom(SPAN, t);
  return aspect >= 1 ? span : Math.min(100, span / aspect);
}

export function nightLook(t: number, aspect: number, { east, north, up, way }: Night): Looking {
  const tall = smooth(1.5, 0.8, aspect);
  const round = (az: number, alt: number): Vec3 => toward({ east, north, up }, az, alt);
  const whole = round(131 + (curve(ALONG, t) - 131) * tall, 24 + 6 * tall);
  const stops: readonly Vec3[] = [whole, unit(mix(way.moon, way.jupiter, 0.56)), way.saturn, round(104 + 11 * tall, 25)];
  const turn = curve(TURN, t);
  const i = Math.min(stops.length - 2, Math.floor(turn));
  const middle = unit(mix(stops[i], stops[i + 1], turn - i));
  const right = unit(cross(middle, up));
  const lower = (RAISED.wide + (RAISED.tall - RAISED.wide) * tall) * heightAt(t, aspect) * DEG;
  const ahead = unit(add(mix([0, 0, 0], middle, Math.cos(lower)), cross(middle, right), Math.sin(lower)));
  return { ahead, right, up: cross(right, ahead), half: 2 * Math.tan((heightAt(t, aspect) / 4) * DEG) };
}

/** The angle between two directions, radians. */
export const between = (a: Vec3, b: Vec3): number => Math.acos(Math.min(1, Math.max(-1, dot(a, b))));
