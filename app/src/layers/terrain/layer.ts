import type { LayerDefinition } from '../types';

const terrain: LayerDefinition = {
  id: 'terrain',
  label: 'Local terrain',
  section: 'Surface',
  order: 2,
  defaultOn: true,
  legend: 'linear-gradient(to right, #1f4f7a 0 12%, #4d7a4a 14%, #8f9a58 35%, #b08d5c 55%, #94735c 75%, #f2f2f2)',
  caption:
    'the hills and valleys within 150 km, in true proportion, seen by raising the eye a few hundred metres to some tens of kilometres · ' +
    'coloured by height above the sea, contour lines every 20, 100 and 500 m, the finer ones close by · slopes are shaded more strongly where the land is flat · it hides the far side of the planet while it shows',
  // The elevation tiles are credited with the skyline, which is made from the same ones.
  credits: [],
  load: async (context) => (await import('./terrain')).createTerrainLayer(context),
};

export default terrain;
