import { describe, expect, it } from 'vitest';
import { MAGNETIC_PLANETS, PLANET_NAMES, planetField } from '@transparent-earth/core';
import { MAGNIFICATION } from '../planet-discs/discs';
import { BOUNDARIES } from './boundaries';
import definition from './layer';
import { ARCHES, boundarySegments, tracePlanet } from './magnetospheres';

describe('the planets’ field lines', () => {
  it('are a cage round every planet that has a field, reaching about as far as asked', async () => {
    for (const planet of MAGNETIC_PLANETS) {
      const lines = await tracePlanet(planet);
      const reach = Math.max(...ARCHES[planet]);
      let far = 0;
      for (const line of lines) {
        expect(line.end, planet).not.toBe('steps');
        for (let i = 0; i < line.points.length; i += 3) far = Math.max(far, Math.hypot(line.points[i], line.points[i + 1], line.points[i + 2]));
      }
      expect(lines.filter((line) => line.end === 'inner').length, planet).toBeGreaterThanOrEqual(12);
      // The feet are set for a pure dipole; Saturn's other terms pull its arches in by a quarter.
      expect(far, planet).toBeGreaterThan(reach * 0.7);
      expect(far, planet).toBeLessThan(reach * 1.2);
    }
  });

  it('stay inside the boundary the solar wind makes', () => {
    for (const planet of MAGNETIC_PLANETS) {
      const { surface, nose } = BOUNDARIES[planet];
      const limit = surface ? surface.radius(0) : nose!;
      expect(Math.max(...ARCHES[planet]) * 1.15, planet).toBeLessThan(limit);
    }
  });
});

describe('the boundaries', () => {
  it('stand off toward the Sun as far as their papers say', () => {
    expect(BOUNDARIES.mercury.surface!.radius(0)).toBeCloseTo(1.45, 6);
    expect(BOUNDARIES.saturn.surface!.radius(0)).toBeCloseTo(27.1, 6);
    // Rutala et al. say 71 ± 24 radii for their fuller model at the same wind.
    expect(BOUNDARIES.jupiter.surface!.radius(0)).toBeGreaterThan(70);
    expect(BOUNDARIES.jupiter.surface!.radius(0)).toBeLessThan(78);
    // Mars: the shock's nose at 1.63 radii from the centre (Trotignon et al. 2006).
    expect(0.6 + BOUNDARIES.mars.surface!.radius(0)).toBeCloseTo(1.63, 1);
  });

  it('open toward the tail, and are finite everywhere drawn', () => {
    for (const planet of PLANET_NAMES) {
      const { positions, colors, alphas } = boundarySegments(planet);
      expect(positions.length, planet).toBeGreaterThan(0);
      expect(positions.length).toBe(colors.length);
      expect(positions.length).toBe(alphas.length * 3);
      expect(positions.every(Number.isFinite), planet).toBe(true);
      const { surface } = BOUNDARIES[planet];
      if (surface) expect(surface.radius(surface.toAngle), planet).toBeGreaterThan(surface.radius(0));
    }
  });

  it('claim no field for Venus and Mars', () => {
    for (const planet of PLANET_NAMES) expect((MAGNETIC_PLANETS as string[]).includes(planet), planet).toBe(!['venus', 'mars'].includes(planet));
    expect(BOUNDARIES.venus.text).toContain('no field of its own');
    expect(BOUNDARIES.mars.text).toContain('no global field');
  });
});

describe('the layer', () => {
  it('says how much it is magnified, and names each model', () => {
    expect(definition.caption).toContain(`${MAGNIFICATION}×`);
    const credits = definition.credits.map((credit) => `${credit.what} ${credit.source}`).join(' ');
    for (const planet of MAGNETIC_PLANETS) expect(credits).toContain(planetField(planet).model.replace(' 2012', ''));
  });
});
