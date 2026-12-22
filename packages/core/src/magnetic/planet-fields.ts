/**
 * The magnetic fields of the other planets that make one: Mercury, Jupiter,
 * Saturn, Uranus and Neptune, from published spherical harmonic models
 * (planet-field-data.ts). Each is the planet's INTERNAL field only: near
 * the planet that is nearly all there is; far out the solar wind and the
 * planet's own ring currents bend it, which these models know nothing of.
 *
 * Lengths are planet radii, fields nanotesla. A model's own axes are z
 * along the spin's angular momentum, x at its zero of longitude, y toward
 * 90° east.
 */

import { multiplyMat3, type Mat3 } from '../astro';
import { julianEphemerisDate } from '../astro/ephemeris';
import { planetRotation } from '../astro/planet-discs';
import { createSynthesis, northEastDownToAxes } from './harmonics';
import { PLANET_FIELDS } from './planet-field-data';

export type MagneticPlanet = keyof typeof PLANET_FIELDS;
export const MAGNETIC_PLANETS = Object.keys(PLANET_FIELDS) as MagneticPlanet[];

/** Writes the field at a point into `out`, both in one set of axes. */
export type FieldFunction = (x: number, y: number, z: number, out: Float64Array | number[]) => void;

export interface PlanetField {
  /** The model's published name. */
  readonly model: string;
  /** nT, in the model's axes; the point in planet radii. */
  readonly at: FieldFunction;
  /** Unit vector of the dipole moment, in the model's axes. */
  readonly dipole: readonly [number, number, number];
  /** Angle between the dipole and the spin, degrees: 0 for a field lined up with it, more than 90 for one the other way up. */
  readonly tiltDeg: number;
}

const DEG = Math.PI / 180;

export function planetField(planet: MagneticPlanet): PlanetField {
  const { model } = PLANET_FIELDS[planet];
  const terms: readonly (readonly [number, number, number, number])[] = PLANET_FIELDS[planet].terms;
  const degree = Math.max(...terms.map(([n]) => n));
  const stride = degree + 1;
  const g = new Float64Array(stride * stride);
  const h = new Float64Array(stride * stride);
  for (const [n, m, gnm, hnm] of terms) {
    g[n * stride + m] = gnm;
    h[n * stride + m] = hnm;
  }
  const synthesis = createSynthesis(degree);
  const ned = new Float64Array(3);
  const strength = Math.hypot(g[stride], g[stride + 1], h[stride + 1]);
  const dipole = [g[stride + 1] / strength, h[stride + 1] / strength, g[stride] / strength] as const;
  return {
    model,
    at(x, y, z, out) {
      const rho = Math.hypot(x, y);
      const r = Math.hypot(rho, z);
      const lon = Math.atan2(y, x);
      synthesis(1 / r, z / r, rho / r, lon, g, h, ned);
      northEastDownToAxes(z / r, rho / r, lon, ned, out);
    },
    dipole,
    tiltDeg: Math.acos(dipole[2]) / DEG,
  };
}

/**
 * Uranus: the longitude its models count from. The Uranian Longitude System
 * (Ness et al. 1986) takes the end of the axis about which the planet turns
 * eastward as north - the IAU's south - and puts Voyager 2 at 302° west at
 * its closest approach. NAIF's frame kernel vg2_uls_v01.tf equates that with
 * IAU east longitude 168.46°.
 */
const URANUS_EPOCH_JDE = julianEphemerisDate(new Date('1986-01-24T18:00:00Z'));
const URANUS_ZERO_IAU_LON_DEG = 168.46 + 360 - 302;
/**
 * The period of the field's rotation, from the aurorae Hubble followed over
 * eleven years: 17 h 14 min 52.310 s ± 0.035 s (Lamy et al. 2025, Nature
 * Astronomy). The IAU's own rotation, 28 s shorter, has lost count of the
 * turns since the flyby; this one is good to about 4° forty years on.
 */
const URANUS_PERIOD_DAYS = (17 * 3600 + 14 * 60 + 52.31) / 86400;

/**
 * From a field model's axes to the planet's IAU axes (planetBodyToIcrs) at
 * `jde`. They are the same for every planet but Uranus.
 *
 * Neptune's are the same only in name: its field turns with a period known
 * from three weeks of radio in 1989, to about 0.05 h, and which way round it
 * faces today is not known.
 */
export function planetFieldToBody(planet: MagneticPlanet, jde: number): Mat3 {
  if (planet !== 'uranus') return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  // The IAU's W runs backward for Uranus. In axes turning with it, the slower field falls behind, toward larger IAU longitude.
  const days = jde - URANUS_EPOCH_JDE;
  const iauTurnDeg = planetRotation(planet, URANUS_EPOCH_JDE).primeMeridianDeg - planetRotation(planet, jde).primeMeridianDeg;
  const lon = (URANUS_ZERO_IAU_LON_DEG + iauTurnDeg - (days / URANUS_PERIOD_DAYS) * 360) * DEG;
  const c = Math.cos(lon);
  const s = Math.sin(lon);
  // Columns: the model's x, y and z in IAU axes. z points the other way, and so longitude runs the other way.
  return [c, s, 0, s, -c, 0, 0, 0, -1];
}

/** From a field model's axes to ICRS, given the planet's own body-to-ICRS matrix at the same `jde`. */
export function planetFieldToIcrs(planet: MagneticPlanet, bodyToIcrs: Mat3, jde: number): Mat3 {
  return multiplyMat3(bodyToIcrs, planetFieldToBody(planet, jde));
}
