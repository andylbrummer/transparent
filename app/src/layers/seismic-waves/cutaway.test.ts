import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { loadBakedWaves } from './baked.testdata';
import { SLOWEST, keyMoments, paceAt, speedAt, stageAt, type Ak135Profile } from './cutaway';

const data = loadBakedWaves();
// Held in a variable, as in baked.testdata.ts: Vite rewrites the literal form into an asset URL.
const here = import.meta.url;
const profile = JSON.parse(readFileSync(new URL('../../../public/geo/ak135-profile.json', here), 'utf8')) as Ak135Profile;
const { cmbRadiusKm, icbRadiusKm } = data.manifest;

describe('speedAt', () => {
  it('drops P from 13.7 to 8.0 km/s into the outer core, and stops S', () => {
    expect(speedAt(profile, cmbRadiusKm + 1, 'P')).toBeCloseTo(13.66, 1);
    expect(speedAt(profile, cmbRadiusKm - 1, 'P')).toBeCloseTo(8.0, 1);
    expect(speedAt(profile, cmbRadiusKm - 1, 'S')).toBe(0);
  });

  it('speeds P up again in the solid inner core, where S can travel', () => {
    expect(speedAt(profile, icbRadiusKm - 1, 'P')).toBeGreaterThan(speedAt(profile, icbRadiusKm + 1, 'P') + 0.5);
    expect(speedAt(profile, 0, 'S')).toBeGreaterThan(3);
  });

  it('holds the end values past the ends of the table', () => {
    expect(speedAt(profile, profile.earthRadiusKm + 50, 'P')).toBe(speedAt(profile, profile.earthRadiusKm, 'P'));
  });
});

describe('keyMoments', () => {
  it('has a shallow earthquake’s P at the outer core in about 4 minutes, at the inner core in about 8, then out the far side', () => {
    const moments = keyMoments(data, data.slices[0]);
    // ak135: PcP straight down and back takes 511 s, half of it each way; the inner core is 229 s further on.
    expect(moments.outerCoreS).toBeGreaterThan(250);
    expect(moments.outerCoreS).toBeLessThan(262);
    expect(moments.innerCoreS).toBeGreaterThan(475);
    expect(moments.innerCoreS).toBeLessThan(500);
    expect(moments.farSideS).toBeGreaterThan(moments.innerCoreS);
    expect(['mantle', 'outer-core', 'inner-core', 'far-side']).toEqual(
      [0, moments.outerCoreS, moments.innerCoreS, moments.farSideS].map((t) => stageAt(t, moments)),
    );
  });

  it('is sooner for a deep earthquake', () => {
    expect(keyMoments(data, data.slices.at(-1)!).outerCoreS).toBeLessThan(keyMoments(data, data.slices[0]).outerCoreS);
  });
});

describe('paceAt', () => {
  const moments = { outerCoreS: 255, innerCoreS: 484, farSideS: Infinity };

  it('slows to its slowest on a boundary and runs at full speed away from one, never stopping', () => {
    expect(paceAt(255, moments)).toBeCloseTo(SLOWEST, 6);
    expect(paceAt(0, moments)).toBeCloseTo(1, 6);
    expect(paceAt(3_000, moments)).toBeCloseTo(1, 6);
    for (let t = 0; t < 2_000; t += 5) expect(paceAt(t, moments)).toBeGreaterThan(SLOWEST - 1e-9);
  });
});
