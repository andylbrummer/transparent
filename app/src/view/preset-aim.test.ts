import { describe, it, expect } from 'vitest';
import type { LayerPreset } from '../ui/presets';
import { LAYER_PRESETS } from '../ui/presets';
import type { ActionOutcome, ViewAction } from './actions';
import { createPresetAim } from './preset-aim';

const named = (id: string): LayerPreset => LAYER_PRESETS.find((preset) => preset.id === id)!;

function setup(outcome: ActionOutcome = { ok: true }) {
  const done: ViewAction[] = [];
  const failures: string[] = [];
  const view = { fovDeg: 60 };
  const aim = createPresetAim({
    perform: (action) => {
      done.push(action);
      if ('fovDeg' in action && action.fovDeg !== undefined) view.fovDeg = action.fovDeg;
      return Promise.resolve(outcome);
    },
    fovDeg: () => view.fovDeg,
    failed: (message) => failures.push(message),
  });
  return { aim, done, failures, view };
}

describe('createPresetAim', () => {
  it('turns to the Sun for a Sun preset, and widens again for the next that has no subject of its own', async () => {
    const { aim, done } = setup();
    await aim(named('sun-171'));
    await aim(named('sun-corona'));
    await aim(named('tectonics'));
    await aim(named('weather'));
    expect(done).toEqual([
      { do: 'look', target: { kind: 'body', body: 'sun' }, fovDeg: 0.95 },
      { do: 'look', target: { kind: 'body', body: 'sun' }, fovDeg: 16 },
      { do: 'fov', fovDeg: 60 },
    ]);
  });

  it('leaves a view someone zoomed by hand as it is', async () => {
    const { aim, done, view } = setup();
    view.fovDeg = 2;
    await aim(named('glowing-gas'));
    await aim(named('sun'));
    view.fovDeg = 30;
    await aim(named('glowing-gas'));
    expect(done).toHaveLength(1);
  });

  it('says what stopped it', async () => {
    const { aim, failures } = setup({ ok: false, code: 'target-unresolved', message: 'no Sun' });
    await aim(named('sun'));
    expect(failures).toEqual(['sun: no Sun']);
  });
});
