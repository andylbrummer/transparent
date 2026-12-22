import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { EARTH_RADIUS_M, enuBasis } from '@transparent-earth/core';
import { createLookController } from '../input/look';
import type { SurfacePosition } from '../sensors';
import { GROUND_EYE_M, MAX_EYE_M, MIN_EYE_M, antipodeOf, createStandingPlace, easedHeight, standingPoint } from './standing-place';

const austin = { lat: 30.27, lon: -97.74 };
const austinUp = (): THREE.Vector3 => {
  const { u } = enuBasis({ ...austin, alt: 0 });
  return new THREE.Vector3(u.x, u.y, u.z);
};

describe('standingPoint', () => {
  it('stands at eye height above the sphere along the up it is given', () => {
    expect(standingPoint(new THREE.Vector3(1, 0, 0)).toArray()).toEqual([EARTH_RADIUS_M + GROUND_EYE_M, 0, 0]);
    const up = austinUp();
    const point = standingPoint(up);
    expect(point.length()).toBeCloseTo(EARTH_RADIUS_M + GROUND_EYE_M, 6);
    expect(point.clone().normalize().distanceTo(up)).toBeLessThan(1e-12);
    expect(up.toArray()).toEqual(austinUp().toArray());
  });

  it('writes into the vector it is given and returns it', () => {
    const out = new THREE.Vector3();
    expect(standingPoint(austinUp(), GROUND_EYE_M, out)).toBe(out);
    expect(out.toArray()).toEqual(standingPoint(austinUp()).toArray());
  });

  it('is where the camera stands', () => {
    const camera = new THREE.PerspectiveCamera();
    createLookController().updateCamera(camera, austin, null, 0);
    expect(camera.position.toArray()).toEqual(standingPoint(austinUp()).toArray());
  });

  it('raises the camera by the eye height it is given, straight up', () => {
    const camera = new THREE.PerspectiveCamera();
    createLookController().updateCamera(camera, austin, null, 0, 300_000);
    expect(camera.position.toArray()).toEqual(standingPoint(austinUp(), 300_000).toArray());
    expect(camera.position.length()).toBeCloseTo(EARTH_RADIUS_M + 300_000, 3);
  });
});

describe('eye height', () => {
  it('starts on the ground and keeps what it is set to', () => {
    const standing = createStandingPlace(() => austin);
    expect(standing.height()).toBe(GROUND_EYE_M);
    standing.setHeight(1_000_000);
    expect(standing.height()).toBe(1_000_000);
    standing.setHeight(MAX_EYE_M);
    expect(standing.height()).toBe(MAX_EYE_M);
    standing.setHeight(MIN_EYE_M);
    expect(standing.height()).toBe(MIN_EYE_M);
  });

  it('stays with the viewer when the place changes', () => {
    const standing = createStandingPlace(() => austin);
    standing.setHeight(100_000);
    standing.set({ kind: 'at', lat: 19.41, lon: -155.28, name: 'Kilauea' });
    expect(standing.height()).toBe(100_000);
  });

  it('refuses a height past the deepest or the highest and stays where it was', () => {
    const standing = createStandingPlace(() => austin);
    standing.setHeight(10_000);
    for (const bad of [MIN_EYE_M - 1, MAX_EYE_M + 1, NaN, Infinity, -Infinity]) {
      expect(() => standing.setHeight(bad)).toThrow(RangeError);
      expect(() => standing.moveHeightTo(bad)).toThrow(RangeError);
    }
    expect(standing.height()).toBe(10_000);
    expect(standing.heightTarget()).toBe(10_000);
  });

  it('eases to a height it is sent to, frame by frame, and arrives exactly', () => {
    const standing = createStandingPlace(() => austin);
    standing.moveHeightTo(1_000_000);
    expect(standing.height()).toBe(GROUND_EYE_M);
    expect(standing.heightTarget()).toBe(1_000_000);
    let last = standing.height();
    for (let frame = 0; frame < 30; frame++) {
      standing.update(16);
      expect(standing.height()).toBeGreaterThan(last);
      last = standing.height();
    }
    expect(last).toBeLessThan(1_000_000);
    for (let frame = 0; frame < 600 && standing.height() !== 1_000_000; frame++) standing.update(16);
    expect(standing.height()).toBe(1_000_000);
  });

  it('climbs in the logarithm: a frame covers the same share of a thousandfold climb from any start, up or down', () => {
    const share = (from: number, to: number): number => Math.log(easedHeight(from, to, 100) / from) / Math.log(to / from);
    expect(share(300, 300_000)).toBeCloseTo(share(1000, 1_000_000), 5);
    expect(share(-1000, -1_000_000)).toBeCloseTo(share(1000, 1_000_000), 12);
    expect(easedHeight(1000, 1, 100)).toBeLessThan(1000);
    expect(easedHeight(1000, 1000.5, 16)).toBe(1000.5);
  });

  it('goes down through the ground without a jump, and arrives exactly', () => {
    let height = GROUND_EYE_M;
    const path: number[] = [];
    for (let frame = 0; frame < 600 && height !== -30_000; frame++) path.push((height = easedHeight(height, -30_000, 16)));
    expect(height).toBe(-30_000);
    for (let i = 1; i < path.length; i++) expect(path[i]).toBeLessThan(path[i - 1]);
    // Crossing the ground takes frames of a few metres, not one frame of kilometres.
    const crossing = path.findIndex((h) => h < 0);
    expect(path[crossing - 1] - path[crossing]).toBeLessThan(10);
  });
});

describe('antipodeOf', () => {
  it('goes through the centre: latitude mirrored, longitude half way round, kept in -180 to 180', () => {
    expect(antipodeOf(austin)).toEqual({ lat: -30.27, lon: 82.26 });
    expect(antipodeOf({ lat: 0, lon: 0 })).toEqual({ lat: -0, lon: 180 });
    expect(antipodeOf({ lat: 10, lon: 180 })).toEqual({ lat: -10, lon: 0 });
    expect(antipodeOf({ lat: 10, lon: -180 })).toEqual({ lat: -10, lon: 0 });
  });
});

describe('createStandingPlace', () => {
  it('stands here, on the fix as it is now, until set elsewhere', () => {
    let fix: SurfacePosition | null = null;
    const standing = createStandingPlace(() => fix);
    expect(standing.place()).toEqual({ kind: 'here' });
    expect(standing.position()).toBeNull();
    fix = austin;
    expect(standing.position()).toBe(austin);
  });

  it('stands at a named place whatever the fix does', () => {
    let fix: SurfacePosition | null = austin;
    const standing = createStandingPlace(() => fix);
    standing.set({ kind: 'at', lat: 90, lon: 0, name: 'North Pole' });
    expect(standing.place()).toEqual({ kind: 'at', lat: 90, lon: 0, name: 'North Pole' });
    expect(standing.position()).toEqual({ lat: 90, lon: 0 });
    fix = null;
    expect(standing.position()).toEqual({ lat: 90, lon: 0 });
    standing.set({ kind: 'here' });
    expect(standing.position()).toBeNull();
  });

  it('stands at the far side of the fix, following it, and builds it again only when the fix changes', () => {
    let fix: SurfacePosition | null = austin;
    const standing = createStandingPlace(() => fix);
    standing.set({ kind: 'antipode' });
    const first = standing.position();
    expect(first).toEqual(antipodeOf(austin));
    expect(standing.position()).toBe(first);
    fix = { lat: 0, lon: 0 };
    expect(standing.position()).toEqual({ lat: -0, lon: 180 });
    fix = null;
    expect(standing.position()).toBeNull();
  });

  it('says when it is known where a place is: at once for a named one, with the fix for here and the far side', async () => {
    let fix: typeof austin | null = null;
    const standing = createStandingPlace(() => fix);
    const known: string[] = [];
    void standing.whenKnown({ kind: 'here' }).then(() => known.push('here'));
    void standing.whenKnown({ kind: 'antipode' }).then(() => known.push('antipode'));
    await standing.whenKnown({ kind: 'at', lat: 0, lon: 0, name: 'Null Island' });
    standing.update(16);
    await Promise.resolve();
    expect(known).toEqual([]);
    fix = austin;
    standing.update(16);
    await Promise.resolve();
    expect(known).toEqual(['here', 'antipode']);
    await standing.whenKnown({ kind: 'here' });
  });

  it('gives the same object every read at a named place', () => {
    const standing = createStandingPlace(() => austin);
    standing.set({ kind: 'at', lat: -77.85, lon: 166.67, name: 'McMurdo Station' });
    expect(standing.position()).toBe(standing.position());
  });

  it('refuses a place off the globe and stays where it was', () => {
    const standing = createStandingPlace(() => austin);
    expect(() => standing.set({ kind: 'at', lat: 91, lon: 0, name: 'Nowhere' })).toThrow(RangeError);
    expect(() => standing.set({ kind: 'at', lat: 0, lon: NaN, name: 'Nowhere' })).toThrow(RangeError);
    expect(standing.place()).toEqual({ kind: 'here' });
    expect(standing.position()).toBe(austin);
  });
});
