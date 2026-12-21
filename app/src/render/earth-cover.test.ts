import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { EARTH_RADIUS_M } from '@transparent-earth/core';
import { UNDERGROUND_HORIZON_SIN, earthCoverC, horizonSin, inSight } from './earth-cover';

const R = EARTH_RADIUS_M;
const eyeAt = (heightM: number): THREE.Vector3 => new THREE.Vector3(0, 0, R + heightM);

describe('horizonSin', () => {
  it('is level on the surface and dips as the eye rises', () => {
    expect(horizonSin(R)).toBeCloseTo(0, 12);
    expect(horizonSin(R + 1.5)).toBeCloseTo(-Math.sqrt(3 / R), 6);
    expect(Math.asin(horizonSin(R + 1_000_000)) * (180 / Math.PI)).toBeCloseTo(-30.2, 1);
  });

  it('under the ground covers the whole sky: above the sine of straight up', () => {
    expect(horizonSin(R - 10_000)).toBe(UNDERGROUND_HORIZON_SIN);
    expect(UNDERGROUND_HORIZON_SIN).toBeGreaterThan(1);
  });
});

describe('earthCoverC', () => {
  it('is |eye|^2 - R^2 without losing the small difference on the ground', () => {
    expect(earthCoverC(R + 1.5)).toBeCloseTo(2 * R * 1.5 + 2.25, 0);
  });
});

describe('inSight', () => {
  it('on the ground: above level is in sight, the far side of the Earth is not', () => {
    const eye = eyeAt(1.5);
    expect(inSight(new THREE.Vector3(1e7, 0, R + 1e5), eye)).toBe(true);
    expect(inSight(new THREE.Vector3(0, 0, -R - 1e6), eye)).toBe(false);
  });

  it('raised: a satellite below level but in front of the Earth is in sight, one behind it is not', () => {
    const eye = eyeAt(1_000_000);
    // 600 km up, 300 km to the side: below the eye, above the ground under it.
    expect(inSight(new THREE.Vector3(300_000, 0, R + 600_000), eye)).toBe(true);
    // 600 km up on the far side of the Earth.
    expect(inSight(new THREE.Vector3(0, 0, -R - 600_000), eye)).toBe(false);
  });

  it('raised: the sky just under level, above the dipped horizon, is open', () => {
    const eye = eyeAt(1_000_000);
    const tenDegreesDown = new THREE.Vector3(Math.cos(0.1745), 0, -Math.sin(0.1745)).multiplyScalar(1e12).add(eye);
    expect(inSight(tenDegreesDown, eye)).toBe(true);
    const fortyDown = new THREE.Vector3(Math.cos(0.698), 0, -Math.sin(0.698)).multiplyScalar(1e12).add(eye);
    expect(inSight(fortyDown, eye)).toBe(false);
  });

  it('under the ground: what is inside the Earth is in sight, the sky and the far side are not', () => {
    const eye = eyeAt(-10_000);
    // A slab 100 km down and 300 km off, and the ground 5 km overhead.
    expect(inSight(new THREE.Vector3(300_000, 0, R - 100_000), eye)).toBe(true);
    expect(inSight(new THREE.Vector3(0, 0, R - 5_000), eye)).toBe(true);
    // A satellite overhead, the far side's sky, a star straight up.
    expect(inSight(new THREE.Vector3(0, 0, R + 500_000), eye)).toBe(false);
    expect(inSight(new THREE.Vector3(0, 0, -R - 600_000), eye)).toBe(false);
    expect(inSight(new THREE.Vector3(0, 0, 1e15), eye)).toBe(false);
    // The ground's far side, on the way out through it: covered by nothing.
    expect(inSight(new THREE.Vector3(0, 0, -R + 100), eye)).toBe(true);
  });
});
