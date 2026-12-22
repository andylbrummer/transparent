/**
 * Whether the Earth stands between the eye and something: the horizon test for the sky and for what is in space,
 * true at any eye height. On the ground the horizon is level to within a few hundredths of a degree, and "below
 * level" did; with the eye raised, the Earth covers only the directions inside its own disc, below the dipped
 * horizon, and a satellite below level may still be in front of it.
 */

import * as THREE from 'three';
import { EARTH_RADIUS_M } from '@transparent-earth/core';

/**
 * What horizonSin gives under the ground, where the Earth covers every direction: more than the sine of any
 * elevation, so the whole sky counts as below the horizon, and nothing above it hangs on a hairline at the zenith.
 */
export const UNDERGROUND_HORIZON_SIN = 2;

/**
 * Sine of the horizon's elevation seen from `distanceM` from the Earth's centre: 0 on the surface, negative above it;
 * UNDERGROUND_HORIZON_SIN under it. `radiusM` is the Earth's, or what is left of it with the layers over the eye taken off.
 */
export function horizonSin(distanceM: number, radiusM = EARTH_RADIUS_M): number {
  if (distanceM < radiusM) return UNDERGROUND_HORIZON_SIN;
  return -Math.sqrt(1 - (radiusM * radiusM) / (distanceM * distanceM));
}

/**
 * |eye|^2 - R^2, worked out here in double precision: in float32 both terms are ~4e13 and their difference on the
 * ground (~2e7) is lost to cancellation.
 */
export function earthCoverC(distanceM: number, radiusM = EARTH_RADIUS_M): number {
  return distanceM * distanceM - radiusM * radiusM;
}

/**
 * GLSL: how much of `world` is in sight from `eye`, 1 in front of the Earth or beside it, 0 behind it, eased over
 * `ease` metres either side of the surface along the line of sight. `earthC` is earthCoverC of the eye. Under the
 * ground (earthC < 0) what is inside the Earth is in sight and everything past the surface overhead is not.
 */
export const EARTH_COVER_GLSL = `
  float inSight(vec3 world, vec3 eye, float earthC, float ease) {
    vec3 toward = world - eye;
    float far = length(toward);
    toward /= far;
    float b = dot(eye, toward);
    float disc = b * b - earthC;
    if (earthC < 0.0) {
      // Inside: the way out through the surface, the positive root, without cancellation when b > 0.
      float outward = b > 0.0 ? -earthC / (b + sqrt(disc)) : -b + sqrt(disc);
      return smoothstep(-ease, ease, outward - far);
    }
    // Missed, or the Earth is behind the eye.
    if (disc <= 0.0 || b >= 0.0) return 1.0;
    // The nearer root as the product of the roots over the larger one: no cancellation.
    float near = earthC / (-b + sqrt(disc));
    return smoothstep(-ease, ease, near - far);
  }
`;

/** inSight on the CPU, stepped: true when nothing of the Earth's surface lies between `eye` and `point`, as above. */
export function inSight(point: THREE.Vector3, eye: THREE.Vector3, radiusM = EARTH_RADIUS_M): boolean {
  const dx = point.x - eye.x;
  const dy = point.y - eye.y;
  const dz = point.z - eye.z;
  const far = Math.hypot(dx, dy, dz);
  if (far === 0) return true;
  const b = (eye.x * dx + eye.y * dy + eye.z * dz) / far;
  const c = earthCoverC(eye.length(), radiusM);
  const disc = b * b - c;
  if (c < 0) return far <= (b > 0 ? -c / (b + Math.sqrt(disc)) : -b + Math.sqrt(disc));
  if (disc <= 0 || b >= 0) return true;
  return far <= c / (-b + Math.sqrt(disc));
}
