import { describe, expect, it } from 'vitest';
import { applyMat3 } from '../astro';
import { julianEphemerisDate } from '../astro/ephemeris';
import { planetRotation } from '../astro/planet-discs';
import { MAGNETIC_PLANETS, planetField, planetFieldToBody } from './planet-fields';

const DEG = Math.PI / 180;
const westLonDeg = (v: readonly [number, number, number]): number => (360 - Math.atan2(v[1], v[0]) / DEG) % 360;

describe('the planets’ field models', () => {
  it('have the dipoles their papers give', () => {
    // Jupiter, JRM33: tilted 10.25° toward 196.4° west (Connerney et al. 2022).
    const jupiter = planetField('jupiter');
    expect(jupiter.tiltDeg).toBeCloseTo(10.25, 1);
    expect(westLonDeg(jupiter.dipole)).toBeCloseTo(196.4, 0);
    // Neptune, O8: 47° toward 72° west (Connerney et al. 1991).
    const neptune = planetField('neptune');
    expect(neptune.tiltDeg).toBeCloseTo(46.9, 0);
    expect(westLonDeg(neptune.dipole)).toBeCloseTo(72, 0);
    // Uranus: about 60° from the axis (Ness et al. 1986).
    expect(planetField('uranus').tiltDeg).toBeGreaterThan(57);
    expect(planetField('uranus').tiltDeg).toBeLessThan(62);
    // Saturn: no tilt that Cassini could find. Mercury: upside down against the others, as the Earth is.
    expect(planetField('saturn').tiltDeg).toBe(0);
    expect(planetField('mercury').tiltDeg).toBe(180);
  });

  it('add their terms up as a hand sum does, and put Mercury’s stronger pole in the north', () => {
    const b = [0, 0, 0];
    const strength = (planet: (typeof MAGNETIC_PLANETS)[number], x: number, y: number, z: number): number => {
      planetField(planet).at(x, y, z, b);
      return Math.hypot(b[0], b[1], b[2]);
    };
    // Saturn's equator from its first three terms: g10 - 3/2 g30 southward and 3/2 g20 outward. The other eleven are small.
    const byHand = Math.hypot(21141 - 1.5 * 2262, 1.5 * 1583);
    expect(Math.abs(strength('saturn', 1, 0, 0) / byHand - 1)).toBeLessThan(0.01);
    // Mercury: its field is that of a dipole 0.2 radii north of centre, so stronger in the north.
    expect(strength('mercury', 0, 0, 1)).toBeGreaterThan(2.5 * strength('mercury', 0, 0, -1));
  });

  it('are fields: without sources, so nothing flows out of a small box', () => {
    const h = 1e-3;
    for (const planet of MAGNETIC_PLANETS) {
      const { at } = planetField(planet);
      const [x, y, z] = [0.9, -0.8, 0.7];
      const a = [0, 0, 0];
      const b = [0, 0, 0];
      let flow = 0;
      for (let axis = 0; axis < 3; axis++) {
        const step = [0, 0, 0];
        step[axis] = h;
        at(x + step[0], y + step[1], z + step[2], a);
        at(x - step[0], y - step[1], z - step[2], b);
        flow += (a[axis] - b[axis]) / (2 * h);
      }
      at(x, y, z, a);
      expect(Math.abs(flow) / Math.hypot(a[0], a[1], a[2]), planet).toBeLessThan(1e-4);
    }
  });
});

describe('Uranus’s longitudes', () => {
  const flyby = julianEphemerisDate(new Date('1986-01-24T18:00:00Z'));

  it('put Voyager at 302° west at the flyby, with the axis the other way up from the IAU’s', () => {
    const toBody = planetFieldToBody('uranus', flyby);
    const voyager = applyMat3(toBody, [Math.cos(-302 * DEG), Math.sin(-302 * DEG), 0]);
    expect((Math.atan2(voyager[1], voyager[0]) / DEG + 360) % 360).toBeCloseTo(168.46, 6);
    expect(applyMat3(toBody, [0, 0, 1])[2]).toBe(-1);
  });

  it('come round again after 17 h 14 min 52.31 s', () => {
    const zeroAmongTheStars = (jde: number): number => {
      const x = applyMat3(planetFieldToBody('uranus', jde), [1, 0, 0]);
      return Math.atan2(x[1], x[0]) / DEG + planetRotation('uranus', jde).primeMeridianDeg;
    };
    const turns = 1000;
    const later = flyby + (turns * (17 * 3600 + 14 * 60 + 52.31)) / 86400;
    const drift = zeroAmongTheStars(later) - zeroAmongTheStars(flyby);
    expect(Math.abs(drift - Math.round(drift / 360) * 360)).toBeLessThan(0.01);
  });

  it('leave every other planet’s axes alone', () => {
    for (const planet of MAGNETIC_PLANETS) if (planet !== 'uranus') expect(planetFieldToBody(planet, flyby)).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  });
});
