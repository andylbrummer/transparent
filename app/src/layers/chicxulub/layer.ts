import type { LayerDefinition, LayerParams } from '../types';

/** The times the authors published, by the key the baked files use. */
export const FRAME_KEYS = ['0', '20', '180', '300', 'final'] as const;
export type FrameKey = (typeof FRAME_KEYS)[number];

export const CHICXULUB_PARAMS = {
  frame: {
    type: 'string',
    description: 'Which of the simulation\'s published moments: seconds after the impact, or the end of the run.',
    values: FRAME_KEYS,
  },
} as const satisfies LayerParams;

const chicxulub: LayerDefinition = {
  id: 'chicxulub-impact',
  label: 'Chicxulub impact (simulation)',
  section: 'Inside the Earth',
  order: 90,
  legend:
    'linear-gradient(to right, #e8ce8c 0 17%, #968070 17% 33%, #4a6c4a 33% 50%, #5c9ee8 50% 67%, #ff6028 67% 83%, #f0f0f0 83% 100%)',
  caption:
    'The impact of 66 million years ago, cut open along the impactor\'s path, at true size on today\'s Yucatán · sediment / crust / mantle / rock that ends in the peak ring / rock that melts / impactor · a simulation, not a measurement: 17 km across, 12 km/s, 60° from the northeast, no sea · five published moments, nothing drawn between them',
  credits: [
    {
      what: 'Simulation of the Chicxulub impact (iSALE-3D, run A60_v12)',
      source:
        'Collins, G.S., Patel, N., Davison, T.M., Rae, A.S.P., Morgan, J.V., Gulick, S.P.S. (2020): A steeply-inclined trajectory for the Chicxulub impact, Nature Communications 11, 1480; output on Zenodo, doi:10.5281/zenodo.3667833',
      licence: 'CC BY 4.0',
      url: 'https://doi.org/10.5281/zenodo.3667833',
    },
  ],
  params: CHICXULUB_PARAMS,
  deepestKm: 60,
  load: async (context) => (await import('./chicxulub')).createChicxulubLayer(context),
};

export default chicxulub;
