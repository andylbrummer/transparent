import { describe, it, expect } from 'vitest';
import { PROMINENT_COUNT, THINNING_FOV_DEG, markerTangents } from './thinning';

const tanHalf = (fovDeg: number): number => Math.tan((fovDeg * Math.PI) / 360);
const shown = (tangents: Float32Array, fovDeg: number): number => tangents.filter((t) => t >= tanHalf(fovDeg)).length;

describe('markerTangents', () => {
  it('leaves a small catalogue whole in any view', () => {
    expect(shown(markerTangents(new Float32Array(PROMINENT_COUNT)), 150)).toBe(PROMINENT_COUNT);
  });

  it('keeps the most prominent in a wide view, and brings up the rest with zoom', () => {
    const tangents = markerTangents(Float32Array.from({ length: 5000 }, (_, i) => i));
    const wide = shown(tangents, THINNING_FOV_DEG);
    expect(wide).toBe(PROMINENT_COUNT);
    expect(tangents[4999]).toBeGreaterThan(tangents[0]);
    expect(shown(tangents, 30)).toBeGreaterThan(wide * 5);
    expect(shown(tangents, 10)).toBe(5000);
  });

  it('spreads equals over the catalogue, the same way every time', () => {
    const tangents = markerTangents(new Float32Array(4000).fill(1));
    expect(markerTangents(new Float32Array(4000).fill(1))).toEqual(tangents);
    const prominent = [...tangents.keys()].filter((i) => tangents[i] >= tanHalf(THINNING_FOV_DEG));
    const firstHalf = prominent.filter((i) => i < 2000).length;
    expect(firstHalf).toBeGreaterThan(PROMINENT_COUNT * 0.4);
    expect(firstHalf).toBeLessThan(PROMINENT_COUNT * 0.6);
  });
});
