import type { Credit, LayerDefinition } from '../types';

const BREITSCHWERDT: Credit = {
  what: 'Where the two nearest supernovae of the last few million years went off (a model)',
  source: 'Breitschwerdt et al. (2016), “The locations of recent supernovae near the Sun from modelling 60Fe transport”, Nature 532, 73',
  licence: 'published figures',
  url: 'https://doi.org/10.1038/nature17424',
};

const PALMER: Credit = {
  what: 'The flare of the magnetar SGR 1806-20 on 27 December 2004',
  source: 'Palmer et al. (2005), “A giant γ-ray flare from the magnetar SGR 1806–20”, Nature 434, 1107',
  licence: 'published figures',
  url: 'https://doi.org/10.1038/nature03525',
};

const MAGNETAR_PLACE: Credit = {
  what: 'The place of SGR 1806-20 in the sky',
  source: 'Pierre Auger Collaboration, “Search for Coincidences in Time and Arrival Direction of Auger Data with Astrophysical Transients”, arXiv:0706.0989',
  licence: 'published figures',
  url: 'https://arxiv.org/abs/0706.0989',
};

const SCHRODER: Credit = {
  what: 'The Sun’s size as a red giant (a model)',
  source: 'Schröder & Smith (2008), “Distant future of the Sun and Earth revisited”, MNRAS 386, 155',
  licence: 'published figures',
  url: 'https://doi.org/10.1111/j.1365-2966.2008.13022.x',
};

const layers: LayerDefinition[] = [
  {
    id: 'near-blasts',
    label: 'Star blasts that reached the Earth',
    section: 'Deep sky',
    order: 75,
    caption:
      'orange: where a model puts the two nearest stars that exploded in the last few million years, about 300 light-years away, as the sky stands today; iron from such blasts lies on the sea floor · blue: the magnetar whose flare of 27 December 2004 was brighter than the full Moon for a fifth of a second, in gamma rays',
    credits: [BREITSCHWERDT, PALMER, MAGNETAR_PLACE],
    load: async (context) => (await import('./near-blasts')).createNearBlastsLayer(context),
  },
  {
    id: 'sun-red-giant',
    label: 'The Sun as a red giant',
    section: 'The Sun',
    order: 90,
    caption:
      'how large the Sun would look from where the Earth is now, when it is 10, 50, 100 and 150 times as wide as today, billions of years from now · at its peak, 7.6 billion years away, it is 256 times as wide and reaches past the Earth’s present orbit · a model',
    credits: [SCHRODER],
    load: async (context) => (await import('./red-giant')).createRedGiantLayer(context),
  },
];

export default layers;
