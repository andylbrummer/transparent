# The landing page's flights: data sources and verification

What the film on the landing page shows at Los Angeles, Mount Fuji and
Everest (`app/site/scene`), where it comes from and what was checked, as of
2026-12-22. `tools/pipeline/generate_landing_scenes.py` bakes it into
`app/site/public/scene/*.bin`; the page fetches nothing from anyone else.

## What is drawn from data

| Drawn | Source | Licence |
| --- | --- | --- |
| Land and sea floor | [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen; SRTM, NED, GMTED2010, ETOPO1 and others) | attribution, see the registry |
| City lights | NASA Black Marble 2016, by way of GIBS | public domain |
| Faults under Los Angeles | SCEC Community Fault Model 7.0, preferred faults, 2 km meshes, doi:10.5281/zenodo.13685611 (Plesch et al. 2007, doi:10.1785/0120050211) | BSD-3-Clause |
| Plates under Japan and the Himalaya | Slab2, Hayes et al. 2018, doi:10.1126/science.aat4723 | public domain |
| Earthquakes | USGS ComCat | public domain |

Everything is at true scale in a flat frame around each place, heights not
exaggerated. The Earth's curve is left out: 4 km at the widest edge.

An earthquake is drawn as wide as the stretch of fault that breaks at its
magnitude (Wells and Coppersmith 1994, doi:10.1785/BSSA0840040974), and no
smaller than can be seen.

## What is a model

**The wave.** `app/site/scene/los-angeles/wave.ts` solves the scalar wave
equation on a grid of 192 x 192 x 48 cells of about 1 km, live on the
visitor's graphics card, at shear speed in the layered crust of Hadley and
Kanamori (1977), in a block 200 km a side and 50 km deep. It has one kind of wave, not three; each earthquake is a
point pushing alike every way; and the basins, which slow and trap shaking,
are not in it. It shows how a wave travels, not how hard the ground shook.

**The spheres and the rings.** The blue shells (`shells.ts`) are the crest of
that wave, its light added up along each line of sight through the block, so
that a sphere is brightest at its edge. The orange ring is the same crest where
it meets the land. A real wave weakens as it spreads; the drawing gives that
back, or only its start would be seen. The rock bends the wave and the surface
sends it back, so the shells are not quite spheres, and echoes follow them.

**Its earthquakes** are real: the Northridge earthquake of 17 January 1994
(magnitude 6.7) and three of the largest that followed, where ComCat puts
them. They came over two months and are played seconds apart. The smaller
ones are pushed up to be seen. The land is not drawn moving: it moved less than a
metre. The wave runs at 1.8 times its real speed.

**The lights' sparks.** The satellite measured how much light there is in
each patch, not each lamp. The page deals it out as points, more of them
where it saw more. No point is a real lamp.

**Dusk and glass** are drawing: colours, the low sun and the contour lines.

## Checked

- The fault meshes meet the land: off the model's own surface traces by
  1.6 m (median), at most 5.7 m, over 11,678 points.
- Mount Baldy, Fuji and Everest stand where they should and within 150 m of
  their height, never over it (`pack.test.ts`); the grid smooths a sharp top.
- The simulation's step is under the grid's stability limit.
