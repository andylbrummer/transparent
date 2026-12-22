/**
 * The in-app credits list: the always-loaded map's sources, then each lazy
 * layer's own. The full table, with citations, is docs/DATA-SOURCES.md.
 */

import type { Credit, LayerDefinition } from '../layers/types';

/** Sources of the always-loaded layers; mirrors app/public/geo/ATTRIBUTION.md. */
export const BUILTIN_CREDITS: readonly Credit[] = [
  {
    what: 'Surface imagery (Blue Marble)',
    source: 'NASA Global Imagery Browse Services (GIBS), NASA Earth Science Data and Information System',
    licence: 'public domain',
    url: 'https://earthdata.nasa.gov/gibs',
  },
  {
    what: 'The local skyline and terrain (elevation)',
    source:
      'Terrain Tiles (Tilezen/Joerd) on the AWS Registry of Open Data: USGS 3DEP, SRTM and GMTED2010; NOAA ETOPO1; Copernicus EU-DEM; ' +
      'Geoscience Australia; Open Government Licence – Canada; INEGI; LINZ; Kartverket; Environment Agency (UK); offene Daten Österreichs; ArcticDEM',
    licence: 'open data, attribution required',
    url: 'https://registry.opendata.aws/terrain-tiles/',
  },
  {
    what: 'Coastlines, borders, place names',
    source: 'Natural Earth',
    licence: 'public domain',
    url: 'https://www.naturalearthdata.com/',
  },
  {
    what: 'Plate boundaries, spreading rates and plate names',
    source: 'Bird (2003) PB2002; GIS conversion by H. Ahlenius, Nordpil',
    licence: 'ODC-By 1.0',
    url: 'https://github.com/fraxen/tectonicplates',
  },
  {
    what: 'Active faults',
    source: 'GEM Global Active Faults Database, Styron & Pagani (2020)',
    licence: 'CC BY-SA 4.0',
    url: 'https://github.com/GEMScienceTools/gem-global-active-faults',
  },
  {
    what: 'Hotspots and plume classes',
    source: 'Whittaker et al. (2015), via EarthByte',
    licence: 'CC BY 3.0',
    url: 'https://www.earthbyte.org/',
  },
  {
    what: 'Volcano locations',
    source: 'NOAA NCEI Volcano Locations Database',
    licence: 'public domain',
    url: 'https://www.ngdc.noaa.gov/hazel/view/hazards/volcano/loc-search',
  },
  {
    what: 'Subducting slabs',
    source: 'Hayes et al. (2018), Slab2, USGS',
    licence: 'public domain',
    url: 'https://www.sciencebase.gov/catalog/item/5aa1b00ee4b0b1c392e86467',
  },
  {
    what: 'Earthquake hypocentres',
    source: 'USGS ANSS Comprehensive Earthquake Catalog (ComCat)',
    licence: 'public domain',
    url: 'https://earthquake.usgs.gov/data/comcat/',
  },
  {
    what: 'Earthquake hypocentres, 333 early and re-located events within ComCat',
    source: 'ISC-GEM Global Instrumental Earthquake Catalogue, International Seismological Centre',
    licence: 'CC BY-SA 3.0',
    url: 'https://www.isc.ac.uk/iscgem/',
  },
  {
    what: 'Magnetic declination',
    source: 'World Magnetic Model 2025, NOAA NCEI / British Geological Survey',
    licence: 'public domain',
    url: 'https://www.ncei.noaa.gov/products/world-magnetic-model',
  },
];

/** Built-in credits, then the lazy layers' in panel order, without repeats. */
export function allCredits(definitions: readonly LayerDefinition[]): Credit[] {
  const seen = new Set<string>();
  const credits: Credit[] = [];
  for (const credit of [...BUILTIN_CREDITS, ...definitions.flatMap((d) => d.credits)]) {
    const key = `${credit.what}|${credit.source}`;
    if (seen.has(key)) continue;
    seen.add(key);
    credits.push(credit);
  }
  return credits;
}
