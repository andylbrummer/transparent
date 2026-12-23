import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../flight';
import { pinned } from '../sky/path';
import { GIANTS, NIGHT_FROM, SECONDS, add, dot } from './course';
import { NIGHT, between, heightAt, nightAt, nightLook, widthInSky, type Lit } from './night';

const DEG = 180 / Math.PI;
const night = nightAt(NIGHT);
/** JPL Horizons from 35.41 N, 138.565 E, 900 m, at 13:00 UT: degrees round from north, degrees up without the air's bending, and AU. */
const HORIZONS: Readonly<Record<Lit, readonly [az: number, alt: number, au: number]>> = {
  jupiter: [122.303793, 38.015088, 3.98436167], saturn: [181.599419, 38.490938, 8.96934303], uranus: [80.108594, 15.887409, 19.16371554],
  neptune: [136.601107, 41.475532, 28.91281321], moon: [125.471447, 36.251024, 0.00247248],
};

describe('the sky over the Asagiri Highland', () => {
  it('has the Moon and the giants where JPL has them', () => {
    for (const [id, [az, alt, au]] of Object.entries(HORIZONS) as [Lit, readonly [number, number, number]][]) {
      const way = night.way[id];
      const [e, n, u] = [night.east, night.north, night.up].map((axis) => dot(way, axis));
      const want: Vec3 = [Math.sin(az / DEG) * Math.cos(alt / DEG), Math.cos(az / DEG) * Math.cos(alt / DEG), Math.sin(alt / DEG)];
      expect(between([e, n, u], want) * DEG).toBeLessThan(0.05);
      expect(night.away[id] / 149597870.7 / au).toBeCloseTo(1, 3);
    }
  });

  it('gives the magnetospheres the widths the words say, in Moons', () => {
    const moon = (2 * Math.asin(1737.4 / night.away.moon));
    const moons = GIANTS.map((id) => widthInSky(id, night) / moon);
    [2.41, 0.41, 1 / 20, 1 / 21].forEach((want, i) => expect(Math.abs(moons[i] / want - 1)).toBeLessThan(0.04));
    expect(between(night.way.moon, night.way.jupiter) * DEG).toBeCloseTo(3.08, 1);
  });

  it('keeps in the picture what it is turned to', () => {
    const inside = (id: Lit, t: number, aspect: number): void => {
      const at = pinned(nightLook(t, aspect, night), night.way[id], aspect);
      expect(at && Math.min(at.x, 1 - at.x, at.y, 1 - at.y), `${id} at ${t}, ${aspect}`).toBeGreaterThan(0.04);
    };
    for (const id of [...GIANTS, 'moon'] as const) for (const t of [NIGHT_FROM, 38, 40]) inside(id, t, 16 / 9);
    for (const aspect of [16 / 9, 0.5]) {
      for (const t of [44, 46, 48, 58, SECONDS]) for (const id of ['moon', 'jupiter'] as const) inside(id, t, aspect);
      for (const t of [51.5, 53, 54]) inside('saturn', t, aspect);
    }
  });

  it('keeps the Moon, the bubbles and Fuji clear of the words at the foot of the picture', () => {
    for (const aspect of [16 / 9, 0.46]) {
      for (const [t, ways] of [[38, [night.fuji]], [45, [night.way.jupiter, night.way.moon]], [53, [night.way.saturn]], [SECONDS, [night.fuji, night.way.moon]]] as const) {
        for (const way of ways) expect(pinned(nightLook(t, aspect, night), way, aspect)?.y, `${t}, ${aspect}`).toBeLessThan(0.65);
      }
    }
  });

  it('turns and draws nearer without a jump', () => {
    for (const aspect of [16 / 9, 0.5]) {
      for (let t = NIGHT_FROM + 0.02; t < SECONDS; t += 0.02) {
        const [a, b] = [nightLook(t - 0.02, aspect, night), nightLook(t, aspect, night)];
        // Never more than a picture's height, or a little over, goes by in a second.
        expect(Math.hypot(...add(a.ahead, b.ahead, -1)) * DEG, `${t}, ${aspect}`).toBeLessThan(0.02 * 1.2 * heightAt(t, aspect));
      }
    }
  });
});
