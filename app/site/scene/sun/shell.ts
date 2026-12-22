/**
 * How the solar wind shapes a planet's field. The models in packages/core hold only the field made inside the planet;
 * in space it is squeezed on the side toward the Sun and drawn out behind. Here each traced line is moved, not traced
 * anew: a deformation of space that leaves the field near the planet alone and keeps every line inside the magnetopause.
 * Bending a field by bending the space it is in is an old way to model a magnetosphere (reviewed by Stern 1994,
 * doi:10.1029/94JA01239); this particular bend is chosen for its shape, not fitted to spacecraft.
 */

import type { Vec3 } from '../flight';
import type { BodyId } from './course';
import { BOUNDARIES } from '../../../src/layers/planet-magnetospheres/boundaries';
import { dynamicPressureNPa, shueMagnetopause } from '../../../src/layers/magnetosphere/space-weather';

/** The solar wind's ordinary state at the Earth: 5 protons in a cubic centimetre at 400 km/s, no field north or south. */
export const WIND_KM_S = 400;
const EARTH = shueMagnetopause(0, dynamicPressureNPa(5, WIND_KM_S));

export interface Shell {
  /** How far the magnetopause is from the planet's middle toward the Sun, planet radii. */
  readonly nose: number;
  /** How fast it opens toward the tail: r = nose (2 / (1 + cos))^flare. */
  readonly flare: number;
}

const surface = (id: 'jupiter' | 'saturn'): Shell => {
  const radius = BOUNDARIES[id].surface?.radius ?? ((): number => 0);
  // At the terminator (2 / (1 + 0))^flare is 2^flare.
  return { nose: radius(0), flare: Math.log2(radius(Math.PI / 2) / radius(0)) };
};

/**
 * The magnetopause of each. The Earth's, Jupiter's and Saturn's are fitted to many crossings. Voyager 2 is the only
 * craft to have been to Uranus and Neptune: the distance is where it crossed, the shape round it is the Earth's.
 */
export const SHELLS: Readonly<Record<BodyId, Shell>> = {
  earth: { nose: EARTH.r0, flare: EARTH.alpha },
  jupiter: surface('jupiter'),
  saturn: surface('saturn'),
  uranus: { nose: BOUNDARIES.uranus.nose ?? 0, flare: EARTH.alpha },
  neptune: { nose: BOUNDARIES.neptune.nose ?? 0, flare: EARTH.alpha },
};

/** How much longer the tail's lines are made, per nose behind the planet. */
export const DRAW_OUT = 0.55;

/** Where a point of the planet's own field goes, x toward the Sun, planet radii. The shader below does the same. */
export function press([x, y, z]: Vec3, { nose, flare }: Shell): Vec3 {
  const r = Math.hypot(x, y, z);
  const pause = nose * (2 / Math.max(0.03, 1 + x / r)) ** flare;
  const k = (1 + (r / pause) ** 4) ** -0.25;
  const back = Math.max(0, -x * k) / nose;
  return [x * k * (1 + (DRAW_OUT * back * back) / (1 + back)), y * k, z * k];
}

export const PRESS_GLSL = `
  uniform vec2 uShell;
  vec3 press(vec3 p) {
    float r = length(p);
    float pause = uShell.x * pow(2.0 / max(0.03, 1.0 + p.x / r), uShell.y);
    float q = r / pause;
    q *= q;
    p *= pow(1.0 + q * q, -0.25);
    float back = max(0.0, -p.x) / uShell.x;
    p.x *= 1.0 + ${DRAW_OUT.toFixed(2)} * back * back / (1.0 + back);
    return p;
  }
`;
