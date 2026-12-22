import { afterEach, describe, it, expect } from 'vitest';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { GROUND_EYE_M } from '../view/standing-place';
import {
  CEILING_MAX,
  EYE_LIFT,
  FAR_LIGHT_REGIONAL,
  GLOBE_M,
  NEAR_SURFACE_REGIONAL,
  REGIONAL_M,
  dimLinesOnFarSide,
  farLight,
  globeness,
  nearClear,
  nearSurfaceStrength,
  updateEyeLift,
} from './eye-lift';

afterEach(() => {
  EYE_LIFT.groundCover = 0;
  updateEyeLift(GROUND_EYE_M, 1);
});

describe('the eye leaving the ground', () => {
  it('changes nothing for someone standing on it', () => {
    expect(nearSurfaceStrength(GROUND_EYE_M)).toBeCloseTo(0, 12);
    expect(nearClear(GROUND_EYE_M)).toBe(1);
    expect(farLight(GROUND_EYE_M, 1)).toBe(1);
    expect(globeness(GROUND_EYE_M)).toBe(0);
  });

  it('fills the near side in as it climbs, to a closed globe', () => {
    expect(nearSurfaceStrength(REGIONAL_M)).toBeCloseTo(NEAR_SURFACE_REGIONAL, 12);
    expect(nearSurfaceStrength(GLOBE_M)).toBeCloseTo(1, 12);
    expect(nearClear(REGIONAL_M)).toBeCloseTo(0, 12);
    expect(globeness(GLOBE_M)).toBe(1);
  });

  it('draws the ground overhead as a ceiling, never closed', () => {
    expect(nearSurfaceStrength(-REGIONAL_M)).toBeCloseTo(CEILING_MAX, 12);
    expect(nearSurfaceStrength(-GLOBE_M)).toBeCloseTo(CEILING_MAX, 12);
    expect(nearClear(-REGIONAL_M)).toBeCloseTo(0, 12);
    expect(globeness(-REGIONAL_M)).toBe(globeness(REGIONAL_M));
  });

  it('takes the light off the far side steadily, to none behind a globe', () => {
    expect(farLight(REGIONAL_M, 1)).toBeCloseTo(FAR_LIGHT_REGIONAL, 12);
    expect(farLight(GLOBE_M, 1)).toBeCloseTo(0, 12);
    let last = 1;
    for (let heightM = 100; heightM < 2 * GLOBE_M; heightM *= 1.3) {
      expect(farLight(heightM, 1)).toBeLessThanOrEqual(last + 1e-12);
      last = farLight(heightM, 1);
    }
  });

  it('leaves the far side lit where no surface is shown to hide it, and from under the ground', () => {
    expect(farLight(GLOBE_M, 0)).toBe(1);
    expect(farLight(-REGIONAL_M, 1)).toBe(1);
  });

  it('hides the far side behind solid terrain', () => {
    EYE_LIFT.groundCover = 1;
    updateEyeLift(3_000, 1);
    expect(EYE_LIFT.uFarLight.value).toBe(0);
  });
});

describe('dimLinesOnFarSide', () => {
  it('finds its places in the shader three ships, and shares the one uniform', () => {
    const material = dimLinesOnFarSide(new LineMaterial({ color: 0xffffff }));
    expect(material.fragmentShader).toContain('opacity * vFarLight');
    expect(material.uniforms.uFarLight).toBe(EYE_LIFT.uFarLight);
    expect(material.transparent).toBe(true);
  });
});
