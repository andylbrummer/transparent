/**
 * Where the solar wind meets each planet: published shapes and distances,
 * in planet radii. A surface is a curve turned about the line to the Sun,
 * its angle θ measured from that line.
 *
 * What is drawn is what was published. Where spacecraft gave a whole
 * surface there is a surface; where one flyby crossed the boundary once,
 * there is one mark at the distance it found.
 */

import type { PlanetName } from '@transparent-earth/core';

export interface Boundary {
  readonly kind: 'magnetopause' | 'bow-shock';
  /** Distance at angle θ (radians) from the direction of the Sun. */
  readonly radius: (theta: number) => number;
  /** How far round toward the tail it is drawn, radians. */
  readonly toAngle: number;
  /** Where the angle is measured from: along the line to the Sun, and along the planet's spin. */
  readonly sunward?: number;
  readonly northward?: number;
}

export interface PlanetBoundary {
  readonly surface?: Boundary;
  /** Distance toward the Sun of a single crossing, marked by a small ring. */
  readonly nose?: number;
  /** Radii of rings about the Sun line, over the edge between day and night. */
  readonly terminatorRings?: readonly number[];
  /** Said under the planet's name in the closer views. */
  readonly text: string;
}

const DEG = Math.PI / 180;

/** The form Shue et al. (1997) gave the Earth's: r = r0 (2 / (1 + cos θ))^flare. */
export const shueForm =
  (r0: number, flare: number) =>
  (theta: number): number =>
    r0 * Math.pow(2 / (1 + Math.cos(theta)), flare);

/**
 * Jupiter: form S97* of Rutala et al. (2025, arXiv:2502.09186), table 2,
 * at the median solar wind pressure they give, 0.071 nPa.
 */
const JUPITER_PRESSURE_NPA = 0.071;
const jupiter = shueForm(38.0 * Math.pow(JUPITER_PRESSURE_NPA, -0.25), 0.28 + 1.08 * JUPITER_PRESSURE_NPA);

/**
 * Saturn: Pilkington et al. (2015, doi:10.1002/2015JA021290), table 1, at
 * the commoner of the two sizes Cassini found it in, a nose at 27.1 radii.
 * Their fit is also 19% flatter over the poles, which is not drawn.
 */
const SATURN_NOSE = 27.1;
const saturnPressureNPa = Math.pow(SATURN_NOSE / 10.5, -5.7);
const saturn = shueForm(SATURN_NOSE, 0.67 + 0.17 * saturnPressureNPa);

/** Mars's bow shock: a conic about a point 0.6 radii sunward (Trotignon et al. 2006, doi:10.1016/j.pss.2006.01.003). */
const mars = (theta: number): number => 2.081 / (1 + 1.026 * Math.cos(theta));

export const BOUNDARIES: Readonly<Record<PlanetName, PlanetBoundary>> = {
  mercury: {
    // Winslow et al. 2013, doi:10.1002/jgra.50237; measured from the dipole's centre, 0.196 radii north.
    surface: { kind: 'magnetopause', radius: shueForm(1.45, 0.5), toAngle: 125 * DEG, northward: 0.196 },
    text: 'field stops the solar wind 0.45 radii up',
  },
  venus: {
    // Russell et al. 1988, doi:10.1029/JA093iA06p05461: the shock over the terminator at the Sun's quietest and most active.
    terminatorRings: [2.14, 2.4],
    text: 'no field of its own: bow shock only',
  },
  mars: {
    surface: { kind: 'bow-shock', radius: mars, toAngle: 115 * DEG, sunward: 0.6 },
    text: 'no global field: bow shock only',
  },
  jupiter: {
    surface: { kind: 'magnetopause', radius: jupiter, toAngle: 120 * DEG },
    text: `magnetopause ${Math.round(jupiter(0))} radii out (model)`,
  },
  saturn: {
    surface: { kind: 'magnetopause', radius: saturn, toAngle: 120 * DEG },
    text: `magnetopause ${Math.round(SATURN_NOSE)} radii out (model)`,
  },
  uranus: {
    // Ness et al. 1986, doi:10.1126/science.233.4759.85.
    nose: 18.0,
    text: 'ring: magnetopause, 18 radii out in 1986',
  },
  neptune: {
    // Ness et al. 1989, doi:10.1126/science.246.4936.1473.
    nose: 26.5,
    text: 'ring: magnetopause, 26.5 radii out in 1989',
  },
};
