import { describe, expect, it } from 'vitest';
import { bowShockNose } from '../../../src/layers/magnetosphere/solar-wind';
import { dynamicPressureNPa } from '../../../src/layers/magnetosphere/space-weather';
import { BODIES, SECONDS, STAND_KM, SUN_KM, add, curve, earthHeight, pose, toSpot, toWind, type Keys } from './course';
import { radiusKm, turned } from './planet';
import { SHELLS, WIND_KM_S, press } from './shell';

const between = (from: number, to: number, step: number): number[] => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

describe('the way through', () => {
  it('goes smoothly through its keys without passing any', () => {
    const keys: Keys = [[0, 5], [1, 1], [4, 0.9], [5, 3]];
    for (const [t, value] of keys) expect(curve(keys, t)).toBeCloseTo(value, 9);
    for (const t of between(0, 5, 0.01)) expect(curve(keys, t)).toBeGreaterThanOrEqual(0.9 - 1e-9);
  });

  it('never goes under the surface of the Sun or into a planet', () => {
    for (const t of between(0, SECONDS, 0.05)) {
      const { eye } = pose(t);
      const [e, n, u] = toSpot(eye, earthHeight(t));
      expect(Math.hypot(e, n, u + SUN_KM) - SUN_KM).toBeGreaterThan(1000);
      for (const id of BODIES) expect(Math.hypot(...add(eye, [0, -STAND_KM[id], 0], -1))).toBeGreaterThan(radiusKm(id) * 1.3);
    }
  });

  it('has no cut in it, not where it changes hands either', () => {
    for (const t of between(0.01, SECONDS, 0.01)) {
      const [a, b] = [pose(t - 0.01), pose(t)];
      expect(Math.hypot(...add(b.look, a.look, -1))).toBeLessThan(0.05);
      expect(Math.hypot(...add(b.up, a.up, -1))).toBeLessThan(0.05);
    }
    for (const t of [17, 21]) {
      const step = (s: number): number => Math.hypot(...add(pose(s + 1e-3).eye, pose(s - 1e-3).eye, -1));
      expect(step(t)).toBeLessThan(2 * (step(t - 0.01) + step(t + 0.01)));
    }
  });

  it('turns the axes of the Sun into the wind and back', () => {
    const back = toSpot(toWind([3, -4, 5], 9800), 9800);
    [3, -4, 5].forEach((v, i) => expect(back[i]).toBeCloseTo(v, 9));
  });
});

describe('the magnetospheres', () => {
  it('stand clear of one another: no bow shock reaches the next planet', () => {
    for (let i = 1; i < BODIES.length; i++) {
      const gap = STAND_KM[BODIES[i]] - STAND_KM[BODIES[i - 1]];
      const noses = [BODIES[i - 1], BODIES[i]].map((id) => SHELLS[id].nose * radiusKm(id) * 1.4);
      expect(gap).toBeGreaterThan(noses[0]);
      expect(gap).toBeGreaterThan(noses[1]);
    }
  });

  it('keep the field near the planet as it is, and all of it ahead of the terminator inside the magnetopause', () => {
    for (const id of BODIES) {
      const shell = SHELLS[id];
      press([0.6, 0.5, 0.9], shell).forEach((v, i) => expect(v).toBeCloseTo([0.6, 0.5, 0.9][i], 3));
      for (const angle of between(0, 1.57, 0.1)) {
        for (const r of [0.5, 1, 3, 20]) {
          const [x, , z] = press([r * shell.nose * Math.cos(angle), 0, r * shell.nose * Math.sin(angle)], shell);
          expect(Math.hypot(x, z)).toBeLessThan(shell.nose * (2 / (1 + Math.cos(angle))) ** shell.flare);
        }
      }
    }
  });

  it('put the bow shock about where spacecraft find it: the simulation has it at 1.28 noses', () => {
    const measured = bowShockNose(dynamicPressureNPa(5, WIND_KM_S)) / SHELLS.earth.nose;
    expect(Math.abs(1.28 / measured - 1)).toBeLessThan(0.08);
  });

  it('turn the planets by turnings only', () => {
    for (const id of BODIES) {
      for (const m of Object.values(turned(id, 5000))) {
        for (const [i, j] of [[0, 0], [1, 1], [2, 2], [0, 1], [0, 2], [1, 2]]) {
          expect(m[i * 3] * m[j * 3] + m[i * 3 + 1] * m[j * 3 + 1] + m[i * 3 + 2] * m[j * 3 + 2]).toBeCloseTo(i === j ? 1 : 0, 6);
        }
      }
    }
  });
});
