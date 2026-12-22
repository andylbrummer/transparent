/** The countries as a political map (tools/pipeline/generate_countries.py), draped under every other map of the surface. */

import { createDrape } from '../geologic-provinces/drape';
import type { LayerContext, LayerInstance } from '../types';
import { COUNTRY_COLORS } from './layer';

const FILL = 0.62;

export function createCountriesLayer(context: LayerContext): Promise<LayerInstance> {
  return createDrape(context, {
    name: 'countries',
    picture: 'geo/countries.png',
    palette: COUNTRY_COLORS.map((color, i) => [i + 1, color, FILL] as const),
    orderOffset: -0.05,
  });
}
