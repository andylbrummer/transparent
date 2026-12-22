import type { Credit, LayerDefinition } from '../types';

const HORIZONS: Credit = {
  what: 'Path of the asteroid Apophis past the Earth, 13 and 14 April 2029 (baked table, every five minutes)',
  source: 'NASA/JPL Horizons On-Line Ephemeris System, orbit solution 220',
  licence: 'free use with acknowledgement',
  url: 'https://ssd.jpl.nasa.gov/horizons/',
};

const CNEOS: Credit = {
  what: 'Where the Chelyabinsk fireball was brightest',
  source: 'NASA/JPL Center for Near Earth Object Studies, fireball data',
  licence: 'public domain',
  url: 'https://cneos.jpl.nasa.gov/fireballs/',
};

const POPOVA: Credit = {
  what: 'The Chelyabinsk fireball’s height when first seen, its slope and its direction',
  source: 'Popova et al. (2013), “Chelyabinsk airburst, damage assessment, meteorite recovery, and characterization”, Science 342, 1069',
  licence: 'published figures',
  url: 'https://doi.org/10.1126/science.1242642',
};

const TUNGUSKA: Credit = {
  what: 'Tunguska: the place, and the area over which trees fell',
  source: 'Ol’khovatov (2025), arXiv:2505.05484',
  licence: 'published figures',
  url: 'https://arxiv.org/abs/2505.05484',
};

const layers: LayerDefinition[] = [
  {
    id: 'apophis-2029',
    label: 'Apophis passes the Earth, April 2029',
    section: 'Near space',
    order: 45,
    caption:
      'the path of a 340 m asteroid on 13 and 14 April 2029, at true distance, with its place each hour in UT · it will not hit · green, the ring geostationary satellites stand in; it comes nearer to us than that, but passes north of the ring, not through it · away from those two days, the point where it comes nearest',
    credits: [HORIZONS],
    load: async (context) => (await import('./apophis')).createApophisLayer(context),
  },
  {
    id: 'airbursts',
    label: 'Chelyabinsk and Tunguska',
    section: 'Near space',
    order: 46,
    caption:
      'two rocks from space that blew up in the air · Chelyabinsk, 2013: a straight line at the measured slope, from where it was first seen, 97 km up, to where it was brightest · Tunguska, 1908: a ring as large as the area where trees fell, not its shape; its path is not known',
    credits: [CNEOS, POPOVA, TUNGUSKA],
    load: async (context) => (await import('./airbursts')).createAirburstsLayer(context),
  },
];

export default layers;
