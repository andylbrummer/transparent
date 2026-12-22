import { describe, it, expect } from 'vitest';
import { EARTH_RADIUS_M } from '@transparent-earth/core';
import { BOUNDARY_RADII_M, floorIndex, layerAt, openedRadiusM, takenOff } from './earth-layers';

describe('layerAt', () => {
  it('names the layer at a depth, and none over the ground', () => {
    const at = [1.6, -10_000, -35_000, -550_000, -800_000, -2_600_000, -3_200_000, -4_900_000, -5_400_000, 1 - EARTH_RADIUS_M].map(layerAt);
    const core = ['Outer core', 'Outer core', 'Inner core', 'Inner core'];
    expect(at).toEqual([null, 'Crust', 'Upper mantle', 'Upper mantle', 'Lower mantle', 'Lower mantle', ...core]);
  });
});

describe('openedRadiusM', () => {
  it('leaves the ball under the eye, and nothing from the inner core', () => {
    expect(openedRadiusM(-2_600_000)).toBe(3_480_000);
    expect(openedRadiusM(-4_900_000)).toBe(1_221_500);
    expect(openedRadiusM(-5_400_000)).toBe(0);
    for (const boundary of BOUNDARY_RADII_M) expect(BOUNDARY_RADII_M[floorIndex(boundary + 1)]).toBe(boundary);
  });
});

describe('takenOff', () => {
  const quakes = { section: 'Inside the Earth', deepestKm: 700, target: { interior: 'quakes' } } as const;
  const deep = { section: 'Inside the Earth', target: { lazy: 'waves' } } as const;
  const coasts = { section: 'Surface lines', target: { lazy: 'coasts' } } as const;
  const sky = { section: 'Sky', target: { lazy: 'stars' } } as const;

  it('takes nothing while the Earth is whole', () => {
    for (const layer of [quakes, deep, coasts, sky]) expect(takenOff(layer as never, EARTH_RADIUS_M)).toBe(false);
  });

  it('takes the surface always, and what is inside once all of it is over the ball left', () => {
    expect([quakes, deep, coasts, sky].map((layer) => takenOff(layer as never, 5_701_000))).toEqual([false, false, true, false]);
    expect([quakes, deep, coasts, sky].map((layer) => takenOff(layer as never, 3_480_000))).toEqual([true, false, true, false]);
  });
});
