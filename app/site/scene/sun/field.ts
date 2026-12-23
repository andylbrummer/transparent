/** The planets' measured fields, traced as lines, and how each planet stands to the solar wind at a moment. */

import {
  ECLIPTIC_POLE_ICRS, heliocentricIcrsAu, icrsToEcefMatrix, julianEphemerisDate, multiplyMat3, planetBodyToIcrs, planetField, planetFieldToBody, planetShape, sunGeocentricAu, transposeMat3,
  type Mat3,
} from '@transparent-earth/core';
import { SURFACE_KM, axisFootpoints, dipoleFootpoints, earthField, outwardSign, strengthColor, traceFieldLine, type TracedLine } from '../../../src/layers/magnetosphere/field-lines';
import type { Vec3 } from '../flight';
import { cross, unit, type BodyId, type GiantId } from './course';
import { SHELLS } from './shell';

const YEAR = 2025;

export function radiusKm(id: BodyId): number {
  return id === 'earth' ? SURFACE_KM : planetShape(id).equatorialRadiusKm;
}

/** Rows: the wind's x (toward the Sun), y and z at a planet, in ICRS. */
export function windAxes(id: BodyId, date: Date): Mat3 {
  const p = id === 'earth' ? sunGeocentricAu(date).map((v) => -v) : heliocentricIcrsAu(id, julianEphemerisDate(date));
  const x = unit([-p[0], -p[1], -p[2]]);
  const y = unit(cross(ECLIPTIC_POLE_ICRS as Vec3, x));
  const z = cross(x, y);
  return [...x, ...y, ...z] as unknown as Mat3;
}

/** From the globe's axes to the wind's, `seconds` after `date`. The Earth's field model has the globe's axes. */
export function earthTurned(date: Date, seconds: number): Mat3 {
  return multiplyMat3(windAxes('earth', date), transposeMat3(icrsToEcefMatrix(new Date(date.getTime() + seconds * 1000))));
}

/** From the axes of a giant's field model to the wind's, `seconds` after `date`. */
export function giantFieldTurned(id: GiantId, date: Date, seconds: number): Mat3 {
  const now = julianEphemerisDate(date) + seconds / 86400;
  return multiplyMat3(windAxes(id, date), multiplyMat3(planetBodyToIcrs(id, now), planetFieldToBody(id, now)));
}

/**
 * The lines of a planet's own field, planet radii, in its model's axes. `arches` says where a dipole's lines from each
 * ring of feet would reach, planet radii, and `around` how many feet are in a ring. Seconds of work for all five planets: lines.ts has
 * it done off the page's own thread.
 */
export function tracedLines(id: BodyId, arches: readonly number[], around: number): TracedLine[] {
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
  }
  return lines;
}

export interface LinePairs {
  readonly positions: Float32Array<ArrayBuffer>;
  readonly colours: Float32Array<ArrayBuffer>;
  readonly runs: Float32Array<ArrayBuffer>;
}

/** The lines as pairs of points, each with its colour (as light) and how far along its line it is, 0 to 1: closed lines run from both feet. */
export function linePairs(traced: readonly TracedLine[]): LinePairs {
  const ends = traced.reduce((sum, line) => sum + 2 * (line.strengths.length - 1), 0);
  const positions = new Float32Array(3 * ends);
  const colours = new Float32Array(3 * ends);
  const runs = new Float32Array(ends);
  let n = 0;
  const colour = [0, 0, 0];
  for (const line of traced) {
    const count = line.strengths.length;
    for (let i = 0; i + 1 < count; i++) {
      for (const k of [i, i + 1]) {
        for (let axis = 0; axis < 3; axis++) positions[3 * n + axis] = line.points[k * 3 + axis];
        strengthColor(line.strengths[k], colour);
        // The app's colours are for a screen; here light adds up.
        for (let c = 0; c < 3; c++) colours[3 * n + c] = colour[c] ** 2.2;
        const run = k / (count - 1);
        runs[n++] = line.end === 'inner' ? 1 - Math.abs(1 - 2 * run) : run;
      }
    }
  }
  return { positions, colours, runs };
}
