import { describe, it, expect } from 'vitest';
import { LAYER_DEFINITIONS } from '../layers/registry';
import { loadLayerVisibility, switchesWithLazyLayers } from './layers-panel';
import { LAYER_PRESETS, PRESET_GROUPS, defaultPreset, matchesPreset, presetVisibility } from './presets';

const switches = switchesWithLazyLayers(LAYER_DEFINITIONS);

describe('LAYER_PRESETS', () => {
  it('names only switches that exist, each once, under unique ids', () => {
    const ids = new Set(switches.map((s) => s.id));
    for (const preset of LAYER_PRESETS) {
      expect(preset.on.filter((id) => !ids.has(id)), preset.id).toEqual([]);
      expect(new Set(preset.on).size, preset.id).toBe(preset.on.length);
    }
    const presetIds = [...LAYER_PRESETS.map((p) => p.id), defaultPreset(switches).id];
    expect(new Set(presetIds).size).toBe(presetIds.length);
  });

  it('never turns on two switches of one exclusive group', () => {
    const group = new Map(switches.map((s) => [s.id, s.exclusiveGroup]));
    for (const preset of LAYER_PRESETS) {
      const groups = preset.on.map((id) => group.get(id)).filter((g): g is string => g !== undefined);
      expect(new Set(groups).size, preset.id).toBe(groups.length);
    }
  });

  it('leaves the interior view with no surface or sky, and the sky views with no Earth in the way', () => {
    const preset = (id: string) => LAYER_PRESETS.find((p) => p.id === id)!;
    expect(preset('inside').on).not.toContain('globe-surface');
    expect(preset('inside').on).not.toContain('political');
    expect(preset('inside').on).not.toContain('stars');
    expect(preset('inside').on).toEqual(expect.arrayContaining(['shell-core', 'shell-inner-core', 'depth-ladder']));
    for (const id of ['solar-system', 'deep-space', 'enhanced-sky', 'stars-and-dust', 'through-the-dust', 'glowing-gas', 'high-energy', 'cosmology', 'oldest-light']) {
      expect(preset(id).on.filter((on) => on === 'globe-surface' || on.startsWith('shell-')), id).toEqual([]);
      // Exactly one of the below-horizon switches: they set the same brightness.
      expect(preset(id).on.filter((on) => on === 'sky-below-horizon' || on === 'sky-whole'), id).toHaveLength(1);
    }
    expect(preset('enhanced-sky').on).toContain('sky-whole');
  });
});

describe('the presets by subject', () => {
  it('puts every preset but the blank one under a subject, and leaves no subject empty', () => {
    expect(LAYER_PRESETS.filter((preset) => preset.group === undefined).map((preset) => preset.id)).toEqual(['nothing']);
    for (const group of PRESET_GROUPS) expect(LAYER_PRESETS.filter((preset) => preset.group === group).length, group).toBeGreaterThan(0);
  });

  it('shows the Sun in every band there is, each looking at it with nothing in the way', () => {
    const suns = LAYER_PRESETS.filter((preset) => preset.group === 'The Sun');
    const bands = LAYER_DEFINITIONS.filter((layer) => layer.exclusiveGroup === 'sun-euv').map((layer) => layer.id);
    expect(bands).toHaveLength(6);
    expect(suns.flatMap((preset) => preset.on.filter((id) => id.startsWith('sun-euv-')))).toEqual(bands);
    for (const preset of suns) {
      expect(preset.look?.body, preset.id).toBe('sun');
      expect(preset.on, preset.id).toEqual(expect.arrayContaining(['sun', 'sky-below-horizon']));
      expect(preset.on, preset.id).not.toContain('globe-surface');
    }
  });
});

describe('a preset tells one story', () => {
  it('turns on few layers beyond the map, the shells and the sky they are drawn on', () => {
    const context = new Set(['globe-surface', 'political', 'place-labels', 'stars', 'sky-below-horizon', 'sky-whole', 'ecliptic', 'sun', 'moon']);
    for (const preset of LAYER_PRESETS) {
      const subjects = preset.on.filter((id) => !context.has(id) && !id.startsWith('shell-'));
      expect(subjects.length, `${preset.id}: ${subjects.join(' ')}`).toBeLessThanOrEqual(5);
    }
  });
});

describe('presets', () => {
  it('the default preset is the view the app opens with', () => {
    const preset = defaultPreset(switches);
    expect(presetVisibility(preset, switches)).toEqual(loadLayerVisibility(null, switches));
    expect(matchesPreset(preset, loadLayerVisibility(null, switches), switches)).toBe(true);
    expect(preset.on).toEqual(expect.arrayContaining(['globe-surface', 'shell-core', 'shell-inner-core']));
  });

  it('turns everything it does not name off', () => {
    const visibility = presetVisibility({ on: ['stars'] }, switches);
    expect(Object.entries(visibility).filter(([, on]) => on)).toEqual([['stars', true]]);
  });
});
