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

## The earthquakes' clock

Each earthquake appears at its own minute, as ComCat gives it. The clock runs
at different speeds, and the counter shows the local date it has got to:

| part of the film | what passes | speed |
|---|---|---|
| 7 to 15.5 s | 1981 to the morning of 17 January 1994 | about 1.5 years a second |
| 15.5 to 17.5 s | the ten minutes before the Northridge earthquake | 5 minutes a second |
| 17.5 to 29.5 s | the 24 hours after it began, 04:30 local time | 2 hours a second |
| 29.5 to 36 s | the month after that | about 4.5 days a second |
| 36 to 44 s | 1994 to December 2026 | about 4 years a second |

The list holds magnitude 2 and up: 543 in the 24 hours from the Northridge
earthquake, itself among them. Many small ones of its first hours are missing
from any catalogue, hidden in the shaking of the larger. An earthquake flashes
as it comes, a large one for longer; the flash is drawing, not shaking.

No wave is drawn. One was simulated in the crust and basins of two published
models of southern California (SCEC CVM-S4.26 and CVM-H 15.1) and held against
the 1994 recordings: it came out too weak (0.6 of what was measured) and its
shape did not match at the stations near the fault, so it is not shown.

## What is a model

**The lights' sparks.** The satellite measured how much light there is in
each patch, not each lamp. The page deals it out as points, more of them
where it saw more. No point is a real lamp.

**Dusk and glass** are drawing: colours, the low sun and the contour lines.

## Checked

- The fault meshes meet the land: off the model's own surface traces by
  1.6 m (median), at most 5.7 m, over 11,678 points.
- Mount Baldy, Fuji and Everest stand where they should and within 150 m of
  their height, never over it (`pack.test.ts`); the grid smooths a sharp top.
- The Northridge earthquake comes at its minute, the first day runs at two hours
  a second, and all come in the order they happened (`pack.test.ts`).
