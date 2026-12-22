import { describe, it, expect } from 'vitest';
import { EARTH_RADIUS_M } from '@transparent-earth/core';
import { GROUND_EYE_M } from '../../view/standing-place';
import { buildRelief, ringDistanceM } from './relief';
import { shadingGain, terrainShown } from './terrain';

const SMALL = { rings: 12, spokes: 16, nearestM: 100, radiusM: 50_000 };
const build = (sample: (lat: number, lon: number) => number, lat = 0, lon = 0) => buildRelief(sample, lat, lon, undefined, SMALL);

/** Distance of a vertex from the Earth's centre, less the radius. The place is at latitude and longitude 0: +X is up. */
const heightOf = (positions: Float32Array, i: number): number =>
  Math.hypot(positions[i * 3] + EARTH_RADIUS_M, positions[i * 3 + 1], positions[i * 3 + 2]) - EARTH_RADIUS_M;

describe('buildRelief', () => {
  it('stands level ground on the sphere, whatever its height over the sea', async () => {
    const relief = (await build(() => 1_500))!;
    expect(relief.groundM).toBe(1_500);
    for (let i = 0; i < relief.positions.length / 3; i++) expect(Math.abs(heightOf(relief.positions, i))).toBeLessThan(0.1);
  });

  it('puts a point at its height over the ground at the place, and at its distance', async () => {
    const relief = (await build((lat) => (lat > 0.1 ? 900 : 200)))!;
    // The outermost ring, due north.
    const north = 1 + (SMALL.rings - 1) * SMALL.spokes;
    expect(heightOf(relief.positions, north)).toBeCloseTo(700, 0);
    expect(relief.positions[north * 3 + 2]).toBeGreaterThan(49_000);
    expect(relief.land[north * 4 + 3]).toBeCloseTo(ringDistanceM(SMALL.rings - 1, SMALL), 0);
  });

  it('measures the slope to the east and to the north', async () => {
    const metresPerDegree = (EARTH_RADIUS_M * Math.PI) / 180;
    const relief = (await build((lat, lon) => 5_000 + 0.05 * lon * metresPerDegree - 0.02 * lat * metresPerDegree))!;
    for (const spoke of [0, 3, 8, 13]) {
      const i = 1 + 5 * SMALL.spokes + spoke;
      expect(relief.land[i * 4 + 1]).toBeCloseTo(0.05, 2);
      expect(relief.land[i * 4 + 2]).toBeCloseTo(-0.02, 2);
    }
  });

  it('draws the sea flat at its surface, keeping its depth for the colour', async () => {
    const relief = (await build((_lat, lon) => (lon > 0.01 ? -3_000 : 0)))!;
    const east = 1 + (SMALL.rings - 1) * SMALL.spokes + SMALL.spokes / 4;
    expect(heightOf(relief.positions, east)).toBeCloseTo(0, 0);
    expect(relief.land[east * 4]).toBe(-3_000);
  });

  it('carries the land on level across a missing tile, and makes none where the place itself has no height', async () => {
    const relief = (await build((lat) => (lat > 0.1 ? NaN : 400)))!;
    expect(heightOf(relief.positions, 1 + (SMALL.rings - 1) * SMALL.spokes)).toBeCloseTo(0, 0);
    expect(await build(() => NaN)).toBeNull();
  });
});

describe('terrainShown', () => {
  it('shows from a few kilometres up, and not on the ground, under it or from far above', () => {
    for (const heightM of [GROUND_EYE_M, 100, -3_000, 150_000, 1_000_000]) expect(terrainShown(heightM)).toBe(0);
    for (const heightM of [1_000, 3_000, 40_000]) expect(terrainShown(heightM)).toBeCloseTo(1, 12);
  });

  it('shades a plain more strongly than mountains', () => {
    expect(shadingGain(100)).toBeGreaterThan(shadingGain(1_000));
    expect(shadingGain(4_000)).toBe(1);
  });
});
