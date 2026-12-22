import { bandsLegend } from '../geologic-provinces/drape';
import type { LayerDefinition } from '../types';

/** The seven colours of the political map, class 1 first: soft, alike in weight, told apart by hue. */
export const COUNTRY_COLORS: readonly number[] = [0xd98a7b, 0xe0b567, 0xb9bf62, 0x74b387, 0x6aa9b8, 0x8794cf, 0xb985b5];

const countries: LayerDefinition = {
  id: 'countries',
  label: 'Countries',
  section: 'Surface',
  order: 1,
  legend: bandsLegend(COUNTRY_COLORS),
  caption:
    'the political map: every country a colour of its own beside its neighbours’, and nothing more in the colours · ' +
    'de facto boundaries, who controls the land rather than who claims it, as Natural Earth draws them · ' +
    'the borders and the names are the Coastlines and borders and the Places switches',
  credits: [
    {
      what: 'Countries (1:50m Admin 0, seven map colours)',
      source: 'Natural Earth',
      licence: 'public domain',
      url: 'https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/',
    },
  ],
  load: async (context) => (await import('./countries')).createCountriesLayer(context),
};

export default countries;
