import { ICRS_TO_GALACTIC, separationDeg, raDecToUnit } from '@transparent-earth/core';
import { describe, expect, it } from 'vitest';
import { MAGNETAR, galacticToIcrs } from './near-blasts';
import { PEAK_SIZE, SIZES, angularRadius } from './red-giant';

describe('star deaths', () => {
  it('turns galactic places into sky directions', () => {
    // The galactic centre, and the north galactic pole.
    expect(separationDeg(galacticToIcrs(0, 0), raDecToUnit(266.405, -28.936))).toBeLessThan(0.01);
    expect(separationDeg(galacticToIcrs(0, 90), raDecToUnit(192.859, 27.128))).toBeLessThan(0.01);
  });

  it('puts the magnetar near the plane of the Galaxy, ten degrees from its centre', () => {
    const v = raDecToUnit(MAGNETAR.raDeg, MAGNETAR.decDeg);
    const m = ICRS_TO_GALACTIC;
    expect(Math.asin(m[6] * v[0] + m[7] * v[1] + m[8] * v[2]) * (180 / Math.PI)).toBeCloseTo(-0.24, 1);
    expect(separationDeg(v, galacticToIcrs(10, -0.24))).toBeLessThan(0.1);
  });

  it('draws the swelling Sun at its true angle, and knows when it would hold the Earth', () => {
    expect((angularRadius(1) as number) * 2 * (180 / Math.PI)).toBeCloseTo(0.533, 3);
    expect((angularRadius(100) as number) * (180 / Math.PI)).toBeCloseTo(27.7, 1);
    for (const times of SIZES) expect(angularRadius(times)).not.toBeNull();
    expect(angularRadius(PEAK_SIZE)).toBeNull();
  });
});
