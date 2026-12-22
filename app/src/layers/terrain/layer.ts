import type { LayerDefinition } from '../types';

const terrain: LayerDefinition = {
  id: 'terrain',
  label: 'Local terrain',
  section: 'Surface',
  order: 2,
  defaultOn: true,
  legend: 'linear-gradient(to right, #1f4f7a 0 12%, #4d7a4a 14%, #8f9a58 35%, #b08d5c 55%, #94735c 75%, #f2f2f2)',
  caption:
    'the hills and valleys within 400 km, and the sea floor with the water taken away, in true proportion, from the ground, from up to a hundred kilometres over it, and from under it, where they are the ceiling · ' +
    'coloured by height above the sea, or in flat country by the land’s own highs and lows, contour lines every 20, 100 and 500 m, the finer ones close by · slopes are shaded more strongly where the land is flat, and the sea floor’s everywhere alike, so that one coast can be compared with another · see-through, more so in Cardboard; switch it off for ground as clear as glass',
  // The elevation tiles are credited with the skyline, which is made from the same ones.
  credits: [],
  load: async (context) => (await import('./terrain')).createTerrainLayer(context),
};

export default terrain;
