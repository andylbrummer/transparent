import type { Credit, LayerDefinition, LayerParams } from '../types';
import { CLOUD_KEYS, SHIELD_KEYS, SUN_PICTURE_KEYS } from './data';

const SDO: Credit = {
  what: 'The Sun on 9 May 2024 in white light, its magnetism, and nine bands of ultraviolet (SDO HMI and AIA)',
  source: 'Courtesy of NASA/SDO and the AIA, EVE, and HMI science teams',
  licence: 'not copyrighted; free for non-commercial and educational use, credit requested',
  url: 'https://sdo.gsfc.nasa.gov/data/rules.php',
};

const LASCO: Credit = {
  what: 'Coronagraph images of 9 May 2024 (LASCO C3), each less the one of 09:18 UT',
  source: 'Courtesy of SOHO/LASCO consortium. SOHO is a project of international cooperation between ESA and NASA',
  licence: 'free for public education and non-commercial use, credit requested',
  url: 'https://soho.nascom.nasa.gov/data/summary/copyright.html',
};

const OMNI: Credit = {
  what: 'Solar wind at the Earth, 10 and 11 May 2024, every five minutes (OMNI)',
  source: 'NASA/GSFC Space Physics Data Facility, OMNIWeb; Papitashvili & King (2020), doi:10.48322/gbpg-5r77',
  licence: 'public domain (NASA), acknowledgement requested',
  url: 'https://doi.org/10.48322/gbpg-5r77',
};

const SHUE: Credit = {
  what: 'Magnetopause model',
  source: 'Shue et al. (1998), “Magnetopause location under extreme solar wind conditions”, J. Geophys. Res. 103, 17691',
  licence: 'published formula',
  url: 'https://doi.org/10.1029/98JA01103',
};

const TSURUTANI: Credit = {
  what: 'Speed and magnetic field of the storm cloud of 1859, reckoned from its travel time',
  source: 'Tsurutani et al. (2003), “The extreme magnetic storm of 1–2 September 1859”, J. Geophys. Res. 108, 1268',
  licence: 'published figures',
  url: 'https://doi.org/10.1029/2002JA009504',
};

const ARCTICS: Credit = {
  what: 'Reports of the aurora of 10 and 11 May 2024',
  source:
    'Grandin, M. and the ARCTICS collaboration (2024): Citizen Science Reports on Aurora Sighting and Technological Disruptions during the 10 May 2024 Geomagnetic Storm – ARCTICS Survey, Zenodo, doi:10.5281/zenodo.12732615',
  licence: 'CC BY 4.0',
  url: 'https://doi.org/10.5281/zenodo.12732615',
};

const layers: LayerDefinition[] = [
  {
    id: 'storm-sun-2024',
    label: 'Flare of May 2024, in every light',
    section: 'The Sun',
    order: 50,
    exclusiveGroup: 'sun-euv',
    caption:
      'the Sun on 9 May 2024 as a great flare went off, in eleven kinds of light: visible, its magnetism, and ultraviolet from the surface up to 10 million °C · false colour, true size · a past day, not today’s Sun',
    credits: [SDO],
    params: {
      picture: { type: 'string', description: 'Which light, by ångström, or which moment of the flare at 131 Å.', values: SUN_PICTURE_KEYS },
    } satisfies LayerParams,
    load: async (context) => (await import('./pictures')).createStormSunLayer(context),
  },
  {
    id: 'storm-cloud-2024',
    label: 'Cloud thrown out by that flare',
    section: 'The Sun',
    order: 51,
    exclusiveGroup: 'sun-corona',
    caption:
      'how much brighter the space round the Sun grew after the flare of 9 May 2024, out to 27 solar radii: a cloud of gas spreading on all sides, as one that comes our way does · colour is ours; the middle is the disc that hides the Sun',
    credits: [LASCO],
    params: {
      frame: { type: 'string', description: 'Which picture, by its time on 9 May 2024, UT.', values: CLOUD_KEYS },
    } satisfies LayerParams,
    load: async (context) => (await import('./pictures')).createStormCloudLayer(context),
  },
  {
    id: 'storm-shield',
    label: 'Magnetic shield in a storm (model)',
    section: 'Near space',
    order: 43,
    caption:
      'MODEL: how far the solar wind pushes in the edge of the Earth’s field (Shue et al. 1998), for a quiet day, for the wind measured in May 2024 and for 1859, when nobody measured it: three edges, for three densities · green, the ring geostationary satellites stand in',
    credits: [SHUE, OMNI, TSURUTANI],
    params: {
      storm: { type: 'string', description: 'Which storm. That of May 2024 follows the clock, and away from it shows its strongest moment.', values: SHIELD_KEYS },
    } satisfies LayerParams,
    load: async (context) => (await import('./shield')).createStormShieldLayer(context),
  },
  {
    id: 'storm-aurora-2024',
    label: 'Aurora of May 2024, as people saw it',
    section: 'Near space',
    order: 44,
    legend: 'linear-gradient(to right, #ff5a50 0 25%, #ff8ae0 25% 50%, #66ff8c 50% 75%, #d8dcee 75% 100%)',
    caption:
      'reports from the public, 10 and 11 May 2024 · red was seen / pink or violet, no red / green alone / no colour given · more reports come from where more people were asked, so gaps are not places without aurora',
    credits: [ARCTICS],
    load: async (context) => (await import('./sightings')).createStormSightingsLayer(context),
  },
];

export default layers;
