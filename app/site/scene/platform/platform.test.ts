import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { placeAt } from '../flight';
import { buildPlatform, FLOOR_PEOPLE, FLOOR_Y, halfPlan, levels, Finish, TIP_Y } from './jacket';
import { DRILLED, KEYS, PIT_R, SECONDS, waterAt } from './shots';
import { alongBore, bearingPieces, pipes, readWells, type WellFile } from './wells';
import { makeWaves, seaAt } from './waves';

const bores = readWells(JSON.parse(readFileSync('site/public/scene/platform.json', 'utf8')) as WellFile);
const stations = bores.flatMap((bore) => bore.path);

describe('the wells', () => {
  it('reach as far as the surveys say', () => {
    expect(bores).toHaveLength(68);
    expect(Math.min(...stations.map((s) => s.at[1]))).toBeCloseTo(-3932, -1);
    expect(Math.max(...stations.map((s) => Math.hypot(s.at[0], s.at[2])))).toBeCloseTo(3162, -1);
  });

  it('never cover more ground than they have pipe', () => {
    for (const { path } of bores) {
      for (let i = 1; i < path.length; i++) {
        const [a, b] = [path[i - 1]!, path[i]!];
        expect(b.md).toBeGreaterThan(a.md);
        expect(Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1], b.at[2] - a.at[2])).toBeLessThan((b.md - a.md) * 1.02 + 0.5);
      }
    }
  });

  it('are drawn whole, from the sea floor down', () => {
    const last = DRILLED[DRILLED.length - 1]![1];
    for (const bore of bores) {
      const pieces = pipes(bore, FLOOR_Y);
      expect(pieces.length).toBeGreaterThan(0);
      for (const piece of pieces) expect(Math.max(piece.a.at[1], piece.b.at[1])).toBeLessThan(FLOOR_Y + 0.5);
      const end = bore.path[bore.path.length - 1]!;
      expect(end.md).toBeLessThan(last);
      expect(pieces[pieces.length - 1]!.b.at).toEqual(end.at);
      for (const piece of bearingPieces(bore)) expect(piece.md).toBeLessThanOrEqual(end.md + 1);
    }
  });

  it('are followed in a straight line between two stations', () => {
    const [a, b] = bores[0]!.path as [(typeof stations)[0], (typeof stations)[0]];
    expect(alongBore(bores[0]!, (a.md + b.md) / 2)![1]).toBeCloseTo((a.at[1] + b.at[1]) / 2, 5);
  });
});

describe('the steel', () => {
  it('has the published size at the sea and at the floor', () => {
    expect(halfPlan(15 * 0.3048).map((v) => Math.round((v * 2) / 0.3048)).sort()).toEqual([135, 158]);
    expect(halfPlan(FLOOR_Y).map((v) => Math.round((v * 2) / 0.3048)).sort()).toEqual([400, 480]);
    expect(TIP_Y - FLOOR_Y).toBeCloseTo(1736 * 0.3048, 0);
    expect(Math.min(...levels())).toBeCloseTo(FLOOR_Y, 0);
  });

  it('has twenty-eight piles and nothing above its highest point', () => {
    const built = buildPlatform([[0, 0, 0]]);
    const steel = [...built.pipes, ...built.rounds];
    for (const pipe of steel) for (const at of [pipe.a, pipe.b]) for (const v of at) expect(Number.isFinite(v)).toBe(true);
    expect(Math.max(...steel.flatMap((p) => [p.a[1], p.b[1]]))).toBeLessThan(TIP_Y + 1);
    expect(built.pipes.filter((p) => p.finish === Finish.Pile)).toHaveLength(28);
  });
});

describe('the film', () => {
  it('stirs the sea as high as a 7 m/s wind does', () => {
    const waves = makeWaves();
    expect(4 * Math.sqrt(waves.reduce((sum, w) => sum + w.height ** 2 / 2, 0))).toBeCloseTo((0.21 * 49) / 9.81, 1);
    expect(seaAt(waves, 10, 20, 3)).toBe(seaAt(makeWaves(), 10, 20, 3));
  });

  it('takes the water all the way down and never puts it back', () => {
    expect(waterAt(0)).toBeCloseTo(0);
    for (let t = 0.1; t < SECONDS; t += 0.1) expect(waterAt(t)).toBeLessThanOrEqual(waterAt(t - 0.1));
    expect(waterAt(17)).toBeLessThan(FLOOR_Y);
  });

  it('keeps the eye inside the wall of water and clear of the people, and never looks at its own feet', () => {
    for (let t = 0; t < 24; t += 0.1) {
      const [eye, look] = [placeAt(KEYS, t, 'eye'), placeAt(KEYS, t, 'look')];
      expect(Math.hypot(eye[0], eye[2])).toBeLessThan(PIT_R - 60);
      expect(Math.hypot(eye[0] - look[0], eye[2] - look[2])).toBeGreaterThan(30);
      expect(Math.hypot(...eye.map((v, axis) => v - FLOOR_PEOPLE[axis]!))).toBeGreaterThan(8);
    }
  });
});
