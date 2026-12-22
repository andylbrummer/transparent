import { depthRampGradient } from '../../render/interior';
import type { LayerDefinition } from '../types';

const layers: LayerDefinition[] = [
  {
    id: 'quakes-local',
    label: 'Earthquakes around you, M2.5+',
    section: 'Inside the Earth',
    order: 11,
    deepestKm: 300,
    legend: depthRampGradient(700),
    caption:
      'within 250 km, the 2,000 largest since 1973 · each ball as wide as the fault that broke · few small ones are listed outside the US · where the depth could not be measured it was set to 5, 10 or 33 km, so some lie in flat sheets · asks the USGS for your region, to the nearest half degree',
    credits: [
      {
        what: 'Earthquakes around the viewer',
        source: 'USGS ANSS Comprehensive Earthquake Catalog (ComCat)',
        licence: 'public domain',
        url: 'https://earthquake.usgs.gov/fdsnws/event/1/',
      },
      {
        what: 'Length of fault broken by an earthquake of a given magnitude',
        source: 'Wells, D.L. & Coppersmith, K.J. (1994), Bull. Seismol. Soc. Am. 84, 974–1002',
        licence: 'facts from the literature',
        url: 'https://doi.org/10.1785/BSSA0840040974',
      },
    ],
    load: async (context) => (await import('./quakes')).createLocalQuakesLayer(context),
  },
  {
    id: 'fault-planes',
    label: 'Faults around you, in depth',
    section: 'Inside the Earth',
    order: 12,
    deepestKm: 100,
    legend: 'linear-gradient(to right, #ff5fa2, #ffc06b)',
    caption:
      'pink lies flat, amber stands upright · a line every 5 km down · western US, Europe, and elsewhere where the dip is known; many dips and depths are typical values, not measurements · the other active faults are lines on the surface',
    credits: [
      {
        what: 'Fault planes, western United States',
        source: 'U.S. Geological Survey, NSHM23 fault sections database, version 3',
        licence: 'public domain',
        url: 'https://www.sciencebase.gov/catalog/item/655bebe7d34ee4b6e05cc19f',
      },
      {
        what: 'Fault planes, Europe',
        source: 'Basili, R. et al. (2022), European Fault-Source Model 2020 (EFSM20), INGV',
        licence: 'CC BY 4.0',
        url: 'https://doi.org/10.13127/efsm20',
      },
      {
        what: 'Fault planes, elsewhere',
        source: 'Styron, R. & Pagani, M. (2020), The GEM Global Active Faults Database',
        licence: 'CC BY-SA 4.0',
        url: 'https://github.com/GEMScienceTools/gem-global-active-faults',
      },
    ],
    load: async (context) => (await import('./faults')).createFaultPlanesLayer(context),
  },
  {
    id: 'aquifers',
    label: 'Aquifers around you',
    section: 'Inside the Earth',
    order: 13,
    deepestKm: 5,
    legend: 'linear-gradient(to right, #80deea, #40e0d0, #4aa3df, #5c8dff)',
    caption: 'the water-bearing rock, top to bottom, not the level of the water in it · a line every 100 m of height · Texas so far · for a region, not for a well',
    credits: [
      {
        what: 'Aquifers of Texas, top and bottom',
        source: 'Texas Water Development Board, Groundwater Availability Model frameworks',
        licence: 'no known use constraints',
        url: 'https://www.twdb.texas.gov/groundwater/models/gam/',
      },
    ],
    load: async (context) => (await import('./aquifers')).createAquifersLayer(context),
  },
  {
    id: 'sediment',
    label: 'Sediment under the sea around you',
    section: 'Inside the Earth',
    order: 14,
    deepestKm: 20,
    legend: 'linear-gradient(to right, #6b5b73, #d79a5b 25%, #ffe9a8)',
    caption:
      '0 – 3 – 12 km thick · the bottom of what rivers and the sea have laid on the sea floor, as deep under it as it is thick · a line every 1,000 m of depth · a value every 18 km: the lie of the whole, not its detail',
    credits: [
      {
        what: 'Thickness of the sediment under the sea',
        source: 'GlobSed v3: Straume, E.O. et al. (2019), Geochem. Geophys. Geosyst. 20, 1756–1772',
        licence: 'CC BY 4.0',
        url: 'https://doi.org/10.1029/2018GC008115',
      },
    ],
    load: async (context) => (await import('./sediment')).createSedimentLayer(context),
  },
  {
    id: 'rock-layers',
    label: 'Rock layers around you',
    section: 'Inside the Earth',
    order: 15,
    deepestKm: 55,
    legend: 'linear-gradient(to right, #c9b79c 0 33%, #c97b63 33% 66%, #7fb069 66%)',
    caption:
      'sand: the top of the old hard rock, under all that is younger than 540 million years · red: the middle of the crust · green: its base, where the mantle starts · a line every 1,000 m of height · the United States and just over its borders · a model from maps, wells and earthquake waves, smooth where nobody has measured',
    credits: [
      {
        what: 'Surfaces in the crust',
        source: 'Boyd, O.S. & Sweetkind, D.S. (2019), 3D Geologic Framework for the USGS National Crustal Model, version 2.0 (2025)',
        licence: 'public domain',
        url: 'https://doi.org/10.5066/P9SBQENM',
      },
    ],
    load: async (context) => (await import('./rock-layers')).createRockLayersLayer(context),
  },
];

export default layers;
