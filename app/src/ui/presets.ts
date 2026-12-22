/**
 * Layer presets: named views of the app, one tap each in the layers panel.
 *
 * A preset is the whole set of switches it turns on; every other switch
 * goes off, so a preset gives the same view whatever was on before. The
 * Earth's own surface and shells are switches like the rest, so the sky
 * presets can take the planet out of the way and the interior one can
 * leave only what is inside.
 */

import type { PlanetName } from '@transparent-earth/core';
import { EUV_BANDS, type EuvBand } from '../layers/sun/products';
import type { LayerSwitch, LayerVisibility } from './layers-panel';

/** The presets by subject, in the order the panel lists them: from the centre of the Earth outwards. */
export const PRESET_GROUPS = ['Inside the Earth', 'On the Earth', 'Near the Earth', 'The Sun', 'Planets', 'The Galaxy', 'The universe'] as const;
export type PresetGroup = (typeof PRESET_GROUPS)[number];

/** Where a preset's subject is, for one that is a single small thing in the sky. */
export interface PresetLook {
  readonly body: PlanetName | 'sun' | 'moon';
  readonly fovDeg: number;
}

export interface LayerPreset {
  readonly id: string;
  readonly label: string;
  /** One line under the presets, for whoever hovers or focuses one. */
  readonly description: string;
  /** Switch ids turned on; every other switch is off. */
  readonly on: readonly string[];
  /** Its subject; absent for the default view and the blank one, which stand above the subjects. */
  readonly group?: PresetGroup;
  /**
   * Turn and zoom to its subject when someone picks it by hand or by voice.
   * A guide or a link says itself where to look, so there it is not used.
   */
  readonly look?: PresetLook;
}

const SHELLS = ['shell-moho', 'shell-670', 'shell-core', 'shell-inner-core'];
/** The sky seen through the planet: without it the sky presets show only the half above the horizon. */
const SKY_THROUGH = ['sky-below-horizon'];

/** The Sun wherever it is, below the horizon too, with the stars behind it. */
const SUN_ALONE = ['stars', 'sun', ...SKY_THROUGH];
/** The Sun is half a degree across; its ultraviolet corona reaches half a radius further out. */
const SUN_DISC: PresetLook = { body: 'sun', fovDeg: 0.95 };

/** What a band shows, for its preset. The layer's caption says which ion and how hot. */
const BAND_SHOWS: Readonly<Record<EuvBand, string>> = {
  '094': 'flares, at 6 million °C',
  '131': 'the hottest flares, at 10 million °C',
  '171': 'the quiet corona, at 600,000 °C',
  '195': 'the corona, above 1 million °C',
  '284': 'the hotter corona, at 2 million °C',
  '304': 'the low atmosphere, at 50,000 °C',
};
const sunInBand = (band: EuvBand): LayerPreset => ({
  id: `sun-${band}`,
  group: 'The Sun',
  label: `Ultraviolet ${Number(band)} Å`,
  description: `the Sun now in extreme ultraviolet: ${BAND_SHOWS[band]}`,
  on: [...SUN_ALONE, `sun-euv-${band}`],
  look: SUN_DISC,
});

/** The planets' magnetospheres, drawn 40 times life size, each in a view wide enough to hold it. */
const magnetosphere = (body: PlanetName, fovDeg: number, description: string): LayerPreset => ({
  id: `magnetosphere-${body}`,
  group: 'Planets',
  label: `${body[0].toUpperCase()}${body.slice(1)}’s magnetosphere`,
  description,
  on: [...SKY_THROUGH, 'stars', 'planets', 'planet-discs', 'planet-magnetospheres'],
  look: { body, fovDeg },
});

/*
 * One preset, one story: what its name promises is the first thing seen.
 * A second good story is a second preset, not more switches on this one.
 */
export const LAYER_PRESETS: readonly LayerPreset[] = [
  {
    id: 'nothing',
    label: 'Clear all',
    description: 'every layer off, the Earth included: a blank view to build from',
    on: [],
  },
  {
    id: 'inside',
    group: 'Inside the Earth',
    label: 'Inside the Earth',
    description: 'the planet’s interior alone: crust to core by depth, with the two giant slow bodies on the core',
    on: [...SHELLS, 'tomography-slow-bodies', 'depth-ladder'],
  },
  {
    id: 'sinking-plates',
    group: 'Inside the Earth',
    label: 'Sinking plates',
    description: 'where the sea floor goes: slabs of old plate sinking into the mantle, coloured by depth',
    on: ['globe-surface', 'terrain', 'political', 'slabs'],
  },
  {
    id: 'underground',
    group: 'Inside the Earth',
    label: 'Under your feet',
    description: 'the ground around you from below: its earthquakes, its faults and the layers and the water of its rock; go down with ▼',
    on: ['globe-surface', 'terrain', 'political', 'quakes-local', 'fault-planes', 'aquifers', 'rock-layers'],
  },
  {
    id: 'countries',
    group: 'On the Earth',
    label: 'Countries',
    description: 'the political map: every country coloured, with its borders, its name and its cities',
    on: ['globe-surface', 'countries', 'political', 'place-labels', 'terrain'],
  },
  {
    id: 'surface',
    group: 'On the Earth',
    label: 'Surface',
    description: 'the far side’s land and sea floor: coasts, volcanoes, trenches and ridges',
    on: ['globe-surface', 'terrain', 'political', 'volcanoes', 'undersea-features', 'place-labels'],
  },
  {
    id: 'tectonics',
    group: 'On the Earth',
    label: 'Tectonics',
    description: 'the plates: their edges, their names, and which way they move',
    on: ['globe-surface', 'terrain', 'political', 'boundaries', 'plate-motion', 'plate-labels'],
  },
  {
    id: 'weather',
    group: 'On the Earth',
    label: 'Weather now',
    description: 'the atmosphere today: clouds, the rain under them, and storms',
    on: ['globe-surface', 'terrain', 'political', 'clouds', 'precipitation', 'cyclones-live'],
  },
  {
    id: 'near-space',
    group: 'Near the Earth',
    label: 'Near space',
    description: 'what goes round the Earth: space stations, navigation and television satellites, and the Moon',
    on: ['globe-surface', 'sat-stations', 'sat-gnss', 'sat-geo', 'moon-orbit', 'moon', 'stars', ...SKY_THROUGH],
  },
  {
    id: 'magnetic-shield',
    group: 'Near the Earth',
    label: 'Magnetic shield',
    description: 'the Earth’s magnetic field, its edge against the solar wind, and the aurora where the two meet the air',
    on: ['globe-surface', 'magnetic-field', 'magnetopause', 'aurora', 'stars', ...SKY_THROUGH],
  },
  {
    id: 'storm-shield',
    group: 'Near the Earth',
    label: 'The shield in a solar storm',
    description: 'how far the storm of May 2024 pushed in the edge of the Earth’s magnetic field: inside the ring of the television satellites',
    on: ['globe-surface', 'storm-shield', 'stars', ...SKY_THROUGH],
    look: { body: 'sun', fovDeg: 70 },
  },
  {
    id: 'storm-aurora',
    group: 'Near the Earth',
    label: 'The aurora of May 2024',
    description: 'where people saw the northern and southern lights in the strongest solar storm in twenty years',
    on: ['globe-surface', 'terrain', 'political', 'storm-aurora-2024'],
  },
  {
    id: 'rocks-from-space',
    group: 'Near the Earth',
    label: 'Rocks from space',
    description: 'every proven crater, the fireballs seen since 1988, and the two rocks that blew up over Russia in 1908 and 2013',
    on: ['globe-surface', 'terrain', 'political', 'impact-craters', 'fireballs', 'airbursts'],
  },
  {
    id: 'apophis',
    group: 'Near the Earth',
    label: 'Apophis, April 2029',
    description: 'a 340 m asteroid that will pass closer than the television satellites, bright enough to see, and miss',
    on: ['globe-surface', 'apophis-2029', 'stars', ...SKY_THROUGH],
  },
  {
    id: 'sun',
    group: 'The Sun',
    label: 'Visible light',
    description: 'the Sun’s face today in ordinary light, with its sunspots and the numbers of its active regions',
    on: [...SUN_ALONE, 'sun-activity'],
    look: SUN_DISC,
  },
  ...EUV_BANDS.map(sunInBand),
  {
    id: 'sun-corona',
    group: 'The Sun',
    label: 'Corona',
    description: 'the Sun’s outer atmosphere streaming away, with the glare of the disc blocked: SOHO’s coronagraphs, out to 27 Sun radii',
    on: [...SUN_ALONE, 'sun-corona-lasco'],
    look: { body: 'sun', fovDeg: 16 },
  },
  {
    id: 'solar-wind',
    group: 'The Sun',
    label: 'Solar wind',
    description: 'the wind from the Sun as it is now, streaming at you and stopped short at the bow shock, ahead of the Earth’s magnetic field',
    on: [...SUN_ALONE, 'solar-wind'],
    look: { body: 'sun', fovDeg: 75 },
  },
  {
    id: 'sun-flare-2024',
    group: 'The Sun',
    label: 'The great flare of May 2024',
    description: 'one flare in eleven kinds of light, from the sunspots under it to gas at 10 million °C',
    on: [...SUN_ALONE, 'storm-sun-2024'],
    look: SUN_DISC,
  },
  {
    id: 'sun-cloud-2024',
    group: 'The Sun',
    label: 'The cloud it threw at us',
    description: 'the gas thrown out by the flare of 9 May 2024, spreading past the Sun on all sides because it came our way',
    on: [...SUN_ALONE, 'storm-cloud-2024'],
    look: { body: 'sun', fovDeg: 16 },
  },
  {
    id: 'sun-red-giant',
    group: 'The Sun',
    label: 'The Sun as a red giant',
    description: 'how much of the sky the Sun will fill as it swells, billions of years from now',
    on: [...SKY_THROUGH, 'stars', 'sun', 'sun-red-giant'],
    look: { body: 'sun', fovDeg: 100 },
  },
  {
    id: 'solar-system',
    group: 'Planets',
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
  magnetosphere('jupiter', 45, 'the largest thing the Sun’s wind meets: Jupiter’s magnetic field, and the bubble it holds open'),
  magnetosphere('saturn', 5, 'a field lined up with the planet’s spin as no other is'),
  magnetosphere('uranus', 0.8, 'a field tipped 60° from the spin, on a planet that is itself on its side'),
  magnetosphere('neptune', 0.55, 'a field tipped 47° and thrown off centre, from Voyager 2’s one visit'),
  magnetosphere('mercury', 0.3, 'a field a hundredth as strong as the Earth’s, and barely enough to stop the solar wind'),
  magnetosphere('venus', 1.3, 'no field of its own: the solar wind parts round the air'),
  magnetosphere('mars', 0.7, 'no global field left, only magnetised patches of crust: the solar wind parts close above'),
  {
    id: 'deep-space',
    group: 'The Galaxy',
    label: 'Deep space',
    description: 'the Milky Way, and the brightest clusters, nebulae and galaxies in and beyond it',
    on: [...SKY_THROUGH, 'stars', 'milky-way', 'deep-sky-objects'],
  },
  {
    id: 'enhanced-sky',
    group: 'The Galaxy',
    label: 'Enhanced sky',
    description:
      'the whole sphere of the sky as an astronomy book prints it: the Milky Way finished for looks, with glowing nebulae, and Hubble’s pictures to zoom into',
    // Not Webb: its patches are too small to find without the rings it draws, and the rings clutter the plates.
    on: ['sky-whole', 'stars', 'milky-way-enhanced', 'survey-hst'],
  },
  {
    id: 'stars-and-dust',
    group: 'The Galaxy',
    label: 'Stars and dust',
    description: 'the Galaxy’s starlight with the far-infrared glow of the dust that hides it: the dark lanes light up',
    on: [...SKY_THROUGH, 'stars', 'milky-way', 'map-dust-100um'],
  },
  {
    id: 'through-the-dust',
    group: 'The Galaxy',
    label: 'Through the dust',
    description: 'near-infrared light passes the dust: the Galaxy’s bulge and centre, hidden from the eye, in full',
    on: [...SKY_THROUGH, 'stars', 'survey-2mass'],
  },
  {
    id: 'glowing-gas',
    group: 'The Galaxy',
    label: 'Glowing gas',
    description: 'hydrogen lit by hot young stars over the starlight: Orion, the Gum Nebula and the star-forming arms',
    on: [...SKY_THROUGH, 'stars', 'milky-way', 'map-h-alpha'],
  },
  {
    id: 'high-energy',
    group: 'The Galaxy',
    label: 'High-energy sky',
    description: 'gamma rays from the Galaxy’s plane and beyond, with the pulsars and supernova remnants that make them',
    on: [...SKY_THROUGH, 'stars', 'map-gamma-fermi', 'pulsars', 'supernova-remnants'],
  },
  {
    id: 'star-blasts',
    group: 'The Galaxy',
    label: 'Star blasts',
    description: 'exploding stars: two that dusted the Earth with iron, the flare of 2004, bright supernovae since 1895 and thousands of gamma-ray bursts',
    on: [...SKY_THROUGH, 'stars', 'near-blasts', 'supernovae', 'gamma-ray-bursts'],
  },
  {
    id: 'cosmology',
    group: 'The universe',
    label: 'Cosmic web',
    description: 'the universe at large: 43,000 galaxies strung in walls and clusters, coloured by distance',
    on: [...SKY_THROUGH, 'galaxy-survey', 'galaxy-clusters'],
  },
  {
    id: 'oldest-light',
    group: 'The universe',
    label: 'Oldest light',
    description: 'the microwave background: the glow of the Big Bang 380,000 years on, over the whole sky',
    on: [...SKY_THROUGH, 'stars', 'map-cmb-planck'],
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
