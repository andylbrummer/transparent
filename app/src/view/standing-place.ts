/**
 * Where the view stands: the point in the world the camera sits at, and
 * the place on the ground under it. The camera is placed with it and a
 * guide's pointer aims from it, so the two cannot drift apart.
 *
 * The place is the sensor fix unless an action has set another. It lives
 * here and not in sensors/, which keep the real fix: the declination that
 * turns the real compass to true north belongs to where the phone really
 * is, wherever the view stands.
 */

import * as THREE from 'three';
import { EARTH_RADIUS_M } from '@transparent-earth/core';
import type { SurfacePosition } from '../sensors';
import type { Place } from './actions';

/** Eye height of someone standing on the ground: metres above the surface shell. */
export const GROUND_EYE_M = 1.5;

/**
 * Highest the eye is raised, in metres. Seen from the ground, everything within a few hundred kilometres is crushed
 * into the few pixels under the horizon; at height h the ground within about h spreads over the view below. Above a
 * few thousand kilometres the Earth is a ball seen from outside, and what lies under the viewer is no longer the view.
 */
export const MAX_EYE_M = 3_000_000;

/**
 * The world point the view stands at: `heightM` above the drawn sphere, along `up`, the local up as a unit vector.
 * It takes the up, not a position, because the camera works out its local frame every frame and must not do so
 * twice. Written into `out`.
 */
export function standingPoint(up: THREE.Vector3, heightM = GROUND_EYE_M, out = new THREE.Vector3()): THREE.Vector3 {
  return out.copy(up).multiplyScalar(EARTH_RADIUS_M + heightM);
}

/** The point straight through the Earth's centre from `position`. Longitude in -180 to 180, as the sensors give it. */
export function antipodeOf(position: SurfacePosition): SurfacePosition {
  return { lat: -position.lat, lon: position.lon > 0 ? position.lon - 180 : position.lon + 180 };
}

export interface StandingPlace {
  /** The place as set: `here` until an action sets another. */
  place(): Place;
  /**
   * Where the view stands now; null while it stands here, or at the far side from here, and there is no fix yet.
   * Read every frame, so it builds nothing: the same object until the place or the fix changes.
   */
  position(): SurfacePosition | null;
  /** Stand somewhere else. A place out of range throws: actions are checked before they get here. */
  set(place: Place): void;
  /** Where `place` is now, without standing there: to check a view before moving to it. Builds a new object. */
  positionOf(place: Place): SurfacePosition | null;
  /** How high the eye is over the place now, in metres: GROUND_EYE_M until the viewer raises it. */
  height(): number;
  /** The height the eye is moving to: the one last asked for. */
  heightTarget(): number;
  /** Put the eye at `heightM` at once. A height outside GROUND_EYE_M..MAX_EYE_M throws: the control keeps within it. */
  setHeight(heightM: number): void;
  /** Send the eye to `heightM`, eased there by update. Throws as setHeight does. */
  moveHeightTo(heightM: number): void;
  /** Ease the eye on toward its target height: call once a frame. */
  update(deltaMs: number): void;
}

/** Time constant of the eye's climb and descent, in log-height: a thousandfold change takes about a second. */
const HEIGHT_EASE_MS = 220;

function checkedHeight(heightM: number): number {
  if (!(heightM >= GROUND_EYE_M && heightM <= MAX_EYE_M)) throw new RangeError(`no eye height ${heightM} m`);
  return heightM;
}

/**
 * One frame of the climb from `fromM` toward `toM`: eased in the logarithm of the height, so the last metres of a
 * descent take as long as the first thousand kilometres, and the ground does not rush up at the end. Arrives exactly.
 */
export function easedHeight(fromM: number, toM: number, deltaMs: number): number {
  const gap = Math.log(toM / fromM);
  if (Math.abs(gap) < 0.002) return toM;
  return fromM * Math.exp(gap * (1 - Math.exp(-deltaMs / HEIGHT_EASE_MS)));
}

/** Whether two places are the one place: standing at it again changes nothing. */
export function samePlace(a: Place, b: Place): boolean {
  if (a.kind !== 'at' || b.kind !== 'at') return a.kind === b.kind;
  return a.lat === b.lat && a.lon === b.lon && a.name === b.name;
}

/** `here()` is the sensors' position, the fix or its stand-in; it is read, never copied, so a new fix moves `here` at once. */
export function createStandingPlace(here: () => SurfacePosition | null): StandingPlace {
  let place: Place = { kind: 'here' };
  let heightM = GROUND_EYE_M;
  let heightTargetM = GROUND_EYE_M;
  let at: SurfacePosition | null = null;
  // The far side, worked out again only when the fix it is the far side of changes.
  let antipodeFrom: SurfacePosition | null = null;
  let antipode: SurfacePosition | null = null;

  return {
    place: () => place,
    position() {
      switch (place.kind) {
        case 'here':
          return here();
        case 'antipode': {
          const from = here();
          if (from !== antipodeFrom) {
            antipodeFrom = from;
            antipode = from === null ? null : antipodeOf(from);
          }
          return antipode;
        }
        case 'at':
          return at;
      }
    },
    set(next) {
      if (next.kind === 'at') {
        const { lat, lon } = next;
        if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) throw new RangeError(`no place at ${lat}, ${lon}`);
        at = { lat, lon };
      }
      place = next;
    },
    height: () => heightM,
    heightTarget: () => heightTargetM,
    setHeight(next) {
      heightM = heightTargetM = checkedHeight(next);
    },
    moveHeightTo(next) {
      heightTargetM = checkedHeight(next);
    },
    update(deltaMs) {
      if (heightM !== heightTargetM) heightM = easedHeight(heightM, heightTargetM, deltaMs);
    },
    positionOf(other) {
      const from = here();
      switch (other.kind) {
        case 'here':
          return from;
        case 'antipode':
          return from === null ? null : antipodeOf(from);
        case 'at':
          return { lat: other.lat, lon: other.lon };
      }
    },
  };
}
