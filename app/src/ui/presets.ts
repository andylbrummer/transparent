/**
 * Layer presets: named views of the app, one tap each in the layers panel.
 *
 * A preset is the whole set of switches it turns on; every other switch
 * goes off, so a preset gives the same view whatever was on before. The
 * Earth's own surface and shells are switches like the rest, so the sky
 * presets can take the planet out of the way and the interior one can
 * leave only what is inside.
 */

import type { LayerSwitch, LayerVisibility } from './layers-panel';

export interface LayerPreset {
  readonly id: string;
  readonly label: string;
  /** One line under the presets, for whoever hovers or focuses one. */
  readonly description: string;
  /** Switch ids turned on; every other switch is off. */
  readonly on: readonly string[];
}

const SHELLS = ['shell-moho', 'shell-670', 'shell-core', 'shell-inner-core'];
/** The sky seen through the planet: without it the sky presets show only the half above the horizon. */
const SKY_THROUGH = ['sky-below-horizon'];

/*
 * One preset, one story: what its name promises is the first thing seen.
 * A second good story is a second preset, not more switches on this one.
 */
export const LAYER_PRESETS: readonly LayerPreset[] = [
  {
    id: 'inside',
    label: 'Inside the Earth',
    description: 'the planet’s interior alone: crust to core by depth, with the two giant slow bodies on the core',
    on: [...SHELLS, 'tomography-slow-bodies', 'depth-ladder'],
  },
  {
    id: 'countries',
    label: 'Countries',
    description: 'the political map: every country coloured, with its borders, its name and its cities',
    on: ['globe-surface', 'countries', 'political', 'place-labels', 'terrain'],
  },
  {
    id: 'surface',
    label: 'Surface',
    description: 'the far side’s land and sea floor: coasts, volcanoes, trenches and ridges',
    on: ['globe-surface', 'terrain', 'political', 'volcanoes', 'undersea-features', 'place-labels'],
  },
  {
    id: 'tectonics',
    label: 'Tectonics',
    description: 'the plates: their edges, their names, and which way they move',
    on: ['globe-surface', 'terrain', 'political', 'boundaries', 'plate-motion', 'plate-labels'],
  },
  {
    id: 'sinking-plates',
    label: 'Sinking plates',
    description: 'where the sea floor goes: slabs of old plate sinking into the mantle, coloured by depth',
    on: ['globe-surface', 'terrain', 'political', 'slabs'],
  },
  {
    id: 'underground',
    label: 'Under your feet',
    description: 'the ground around you from below: its earthquakes, its faults and the layers and the water of its rock; go down with ▼',
    on: ['globe-surface', 'terrain', 'political', 'quakes-local', 'fault-planes', 'aquifers', 'rock-layers'],
  },
  {
    id: 'weather',
    label: 'Weather now',
    description: 'the atmosphere today: clouds, the rain under them, and storms',
    on: ['globe-surface', 'terrain', 'political', 'clouds', 'precipitation', 'cyclones-live'],
  },
  {
    id: 'near-space',
    label: 'Near space',
    description: 'what goes round the Earth: space stations, navigation and television satellites, and the Moon',
    on: ['globe-surface', 'sat-stations', 'sat-gnss', 'sat-geo', 'moon-orbit', 'moon', 'stars', ...SKY_THROUGH],
  },
  {
    id: 'magnetic-shield',
    label: 'Magnetic shield',
    description: 'the Earth’s magnetic field, its edge against the solar wind, and the aurora where the two meet the air',
    on: ['globe-surface', 'magnetic-field', 'magnetopause', 'aurora', 'stars', ...SKY_THROUGH],
  },
  {
    id: 'solar-system',
    label: 'Solar system',
    description: 'the Sun, Moon, planets, comets and probes along the path they share, with the Earth out of the way',
    on: [
      ...SKY_THROUGH,
      'stars',
      'ecliptic',
      'sun',
      'moon',
      'planets',
      'planet-discs',
      'comets',
      'spacecraft-deep',
    ],
  },
  {
    id: 'deep-space',
    label: 'Deep space',
    description: 'the Milky Way, and the brightest clusters, nebulae and galaxies in and beyond it',
    on: [...SKY_THROUGH, 'stars', 'milky-way', 'deep-sky-objects'],
  },
  {
    id: 'enhanced-sky',
    label: 'Enhanced sky',
    description:
      'the whole sphere of the sky as an astronomy book prints it: the Milky Way finished for looks, with glowing nebulae, and Hubble’s pictures to zoom into',
    // Not Webb: its patches are too small to find without the rings it draws, and the rings clutter the plates.
    on: ['sky-whole', 'stars', 'milky-way-enhanced', 'survey-hst'],
  },
  {
    id: 'stars-and-dust',
    label: 'Stars and dust',
    description: 'the Galaxy’s starlight with the far-infrared glow of the dust that hides it: the dark lanes light up',
    on: [...SKY_THROUGH, 'stars', 'milky-way', 'map-dust-100um'],
  },
  {
    id: 'through-the-dust',
    label: 'Through the dust',
    description: 'near-infrared light passes the dust: the Galaxy’s bulge and centre, hidden from the eye, in full',
    on: [...SKY_THROUGH, 'stars', 'survey-2mass'],
  },
  {
    id: 'glowing-gas',
    label: 'Glowing gas',
    description: 'hydrogen lit by hot young stars over the starlight: Orion, the Gum Nebula and the star-forming arms',
    on: [...SKY_THROUGH, 'stars', 'milky-way', 'map-h-alpha'],
  },
  {
    id: 'high-energy',
    label: 'High-energy sky',
    description: 'gamma rays from the Galaxy’s plane and beyond, with the pulsars and supernova remnants that make them',
    on: [...SKY_THROUGH, 'stars', 'map-gamma-fermi', 'pulsars', 'supernova-remnants'],
  },
  {
    id: 'cosmology',
    label: 'Cosmic web',
    description: 'the universe at large: 43,000 galaxies strung in walls and clusters, coloured by distance',
    on: [...SKY_THROUGH, 'galaxy-survey', 'galaxy-clusters'],
  },
  {
    id: 'oldest-light',
    label: 'Oldest light',
    description: 'the microwave background: the glow of the Big Bang 380,000 years on, over the whole sky',
    on: [...SKY_THROUGH, 'stars', 'map-cmb-planck'],
  },
  {
    id: 'nothing',
    label: 'Clear all',
    description: 'every layer off, the Earth included: a blank view to build from',
    on: [],
  },
];

/** The view the app opens with: each switch at its own default. */
export function defaultPreset(switches: readonly LayerSwitch[]): LayerPreset {
  return {
    id: 'default',
    label: 'Default',
    description: 'the view the app opens with',
    on: switches.filter((s) => !s.defaultOff).map((s) => s.id),
  };
}

/** Every switch on or off as `preset` has it. */
export function presetVisibility(preset: Pick<LayerPreset, 'on'>, switches: readonly LayerSwitch[]): LayerVisibility {
  const on = new Set(preset.on);
  return Object.fromEntries(switches.map((s) => [s.id, on.has(s.id)]));
}

/** Whether the switches stand exactly as `preset` sets them. */
export function matchesPreset(preset: LayerPreset, visibility: LayerVisibility, switches: readonly LayerSwitch[]): boolean {
  const on = new Set(preset.on);
  return switches.every((s) => visibility[s.id] === on.has(s.id));
}
