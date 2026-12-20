import { describe, it, expect } from 'vitest';
import type { LayerContext } from '../types';
import switches, { BELOW_HORIZON_BRIGHTNESS, WHOLE_SKY_BRIGHTNESS, belowHorizonLight } from './layer';

const contextWith = (sky: { brightness: number }) => ({ skyBelowHorizon: sky }) as unknown as LayerContext;

describe('below-horizon switches', () => {
  it('set the shared brightness while on and clear it while off', async () => {
    const expected: Record<string, number> = { 'sky-below-horizon': BELOW_HORIZON_BRIGHTNESS, 'sky-whole': WHOLE_SKY_BRIGHTNESS };
    for (const definition of switches) {
      const sky = { brightness: 0 };
      const layer = await definition.load(contextWith(sky));
      layer.setVisible(true);
      expect(sky.brightness, definition.id).toBe(expected[definition.id]);
      layer.setVisible(false);
      expect(sky.brightness, definition.id).toBe(0);
    }
  });

  it('are one at a time, since both write the same brightness', () => {
    expect(new Set(switches.map((s) => s.exclusiveGroup)).size).toBe(1);
    expect(switches[0].exclusiveGroup).toBeTruthy();
  });
});

describe('belowHorizonLight', () => {
  it('dims the sky only by as much of the Earth as is drawn', () => {
    expect(belowHorizonLight(BELOW_HORIZON_BRIGHTNESS, 1)).toBe(BELOW_HORIZON_BRIGHTNESS);
    expect(belowHorizonLight(BELOW_HORIZON_BRIGHTNESS, 0)).toBe(1);
    const half = belowHorizonLight(BELOW_HORIZON_BRIGHTNESS, 0.5);
    expect(half).toBeGreaterThan(BELOW_HORIZON_BRIGHTNESS);
    expect(half).toBeLessThan(1);
    expect(belowHorizonLight(WHOLE_SKY_BRIGHTNESS, 1)).toBe(1);
  });

  it('keeps that half of the sky hidden while its switch is off, Earth or no Earth', () => {
    expect(belowHorizonLight(0, 1)).toBe(0);
    expect(belowHorizonLight(0, 0)).toBe(0);
  });
});
