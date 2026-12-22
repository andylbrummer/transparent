import { describe, expect, it } from 'vitest';
import {
  DIPOLE,
  LIGHTS,
  SECONDS,
  TRAPEZIUM,
  backgroundAt,
  captionAt,
  cross,
  dot,
  fromIcrs,
  horizon,
  lightAt,
  lonLat,
  lookAt,
  pinned,
  tangent,
  widthAt,
} from './path';

const FUJI = 35.41;
const degrees = (a: ReturnType<typeof lonLat>, b: ReturnType<typeof lonLat>): number => (Math.acos(Math.min(1, dot(a, b))) * 180) / Math.PI;

describe('sky chapter', () => {
  it('puts known places where the galactic maps have them', () => {
    expect(degrees(fromIcrs(266.405, -28.936), lonLat(0, 0))).toBeLessThan(0.02);
    expect(degrees(fromIcrs(83.8186, -5.3897), lonLat(209.01, -19.38))).toBeLessThan(0.02);
    // The dipole's place in Planck 2018 results I, in both frames: 11h 11m 46s, -6.944 degrees.
    expect(degrees(fromIcrs(167.942, -6.944), DIPOLE)).toBeLessThan(0.02);
  });

  it('has east to the left of north, as the sky is seen from inside', () => {
    const { at, east, north } = tangent(83.8, -5.4);
    expect(dot(cross(at, north), east)).toBeCloseTo(-1, 6);
    expect(dot(north, fromIcrs(83.8, -4.4))).toBeGreaterThan(0);
  });

  it('has Orion rise from behind Fuji, in the east-south-east', () => {
    const { up, east, north } = horizon(FUJI, 13);
    const orion = fromIcrs(83.6, 0);
    expect((Math.asin(dot(orion, up)) * 180) / Math.PI).toBeCloseTo((Math.asin(Math.cos((FUJI * Math.PI) / 180) * Math.cos((70.6 * Math.PI) / 180)) * 180) / Math.PI, 3);
    expect(dot(orion, east)).toBeGreaterThan(0.9);
    expect(dot(orion, north)).toBeLessThan(0);
  });

  it('moves without a jump', () => {
    const step = 1 / 60;
    for (let t = 0; t < SECONDS; t += step) {
      const [a, b] = [lookAt(t, FUJI, 1.7), lookAt(t + step, FUJI, 1.7)];
      const across = widthAt(t);
      expect(Math.abs(Math.log(widthAt(t + step) / across)), `width at ${t.toFixed(2)}`).toBeLessThan(0.03);
      expect(degrees(a.ahead, b.ahead) / across, `turn at ${t.toFixed(2)}`).toBeLessThan(0.02);
      expect(degrees(a.up, b.up), `roll at ${t.toFixed(2)}`).toBeLessThan(1.5);
    }
  });

  it('holds the Trapezium in the middle at the closest', () => {
    const spot = pinned(lookAt(21, FUJI, 1.7), TRAPEZIUM, 1.7);
    expect(spot?.x).toBeCloseTo(0.5, 1);
    expect(spot?.y).toBeCloseTo(0.5, 1);
  });

  it('sweeps from each kind of light to the next, and then raises the contrast', () => {
    LIGHTS.slice(1).forEach(({ from, light }, i) => {
      expect(lightAt(from)).toMatchObject({ under: LIGHTS[i].light, over: light, swept: 0 });
      expect(lightAt(from + 2)).toMatchObject({ over: light, swept: 1 });
    });
    // All of it, as it is, before anything is raised.
    expect(backgroundAt(45.3)).toMatchObject({ shown: 1, contrast: 1 });
    expect(backgroundAt(49).contrast).toBeCloseTo(600);
    expect(backgroundAt(SECONDS)).toMatchObject({ dipole: 0, galaxy: 0 });
    expect(captionAt(SECONDS)).toBe('background-planck');
  });
});
