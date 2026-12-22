import type { LayerPreset } from '../ui/presets';
import { DEFAULT_FOV_DEG } from '../input/look';
import type { ActionOutcome, ViewAction } from './actions';

export interface PresetAimDeps {
  perform(action: ViewAction): Promise<ActionOutcome>;
  /** The field of view now, degrees. */
  fovDeg(): number;
  /** Told what stopped the view from turning. */
  failed(message: string): void;
}

/**
 * Turns the view to a picked preset's subject. The Sun is half a degree
 * across: its presets show nothing unless the view goes there. The next
 * preset without a subject of its own widens the view again, and only then:
 * someone who zoomed in by hand to compare two pictures of one place keeps
 * their view.
 */
export function createPresetAim(deps: PresetAimDeps): (preset: LayerPreset) => Promise<void> {
  let narrowedTo: number | null = null;
  return async (preset) => {
    let action: ViewAction;
    if (preset.look) {
      narrowedTo = preset.look.fovDeg;
      action = { do: 'look', target: { kind: 'body', body: preset.look.body }, fovDeg: preset.look.fovDeg };
    } else {
      const stillNarrow = narrowedTo !== null && deps.fovDeg() <= narrowedTo * 1.5;
      narrowedTo = null;
      if (!stillNarrow) return;
      action = { do: 'fov', fovDeg: DEFAULT_FOV_DEG };
    }
    const outcome = await deps.perform(action);
    if (!outcome.ok) deps.failed(`${preset.id}: ${outcome.message}`);
  };
}
