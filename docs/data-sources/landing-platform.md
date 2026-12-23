# The landing page's oil platform: data sources and verification

The film's chapter at the Bullwinkle platform (`app/site/scene/platform`):
where it comes from, as of 2026-12-22.
`tools/pipeline/generate_landing_platform.py` bakes the wells and the bowl of
sand into `app/site/public/scene/platform.json` (66 kB) and the sea floor into
`platform-floor.bin` (75 kB); the page fetches nothing from anyone else.

## What is drawn from data

The platform and its wells are from the Bureau of Safety and Environmental
Enforcement, [data.bsee.gov](https://www.data.bsee.gov/), and the sea floor from
NOAA: works of the United States government, in the public domain.

| Drawn | File |
| --- | --- |
| The platform's place (27.8831 N, 90.9015 W, NAD 27) and depth of water, 1,353 ft; complex 23552, Green Canyon 65, structure A (Bullwinkle), set in 1988 | Platform structures |
| The paths of 68 bores, 1988 to 2014 | Directional surveys |
| Their slots, names, dates and the height of the drill floor | Boreholes |
| Casing sizes and depths of 19 of them | Weekly activity reports |
| 48 intervals in 25 of them reported to bear oil (30), gas (10) or both (8) | End of operations reports |
| The depths at which 20 bores met the top of the J1 or J2 sand | End of operations reports |
| The sea floor for 16 km each way, a point every 80 m | NOAA NCEI, [DEM Global Mosaic](https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_global_mosaic/ImageServer) |

- A path is straight between two survey stations, and stations within 0.3 m
  of a straight line are left out. Above the first station it is one line
  from the slot.
- A bore drilled out of the side of an older one is kept from where it leaves
  it. Three of the 71 surveyed bores lie wholly along older ones and are not
  drawn: A008 BP01, A032 ST01 and A033 ST01.
- Heights are the drill floor's, less the surveyed vertical depth. A034 ST01
  has its drill floor recorded at 43 ft where the first wells have 122 ft; it is
  used as recorded.
- **The sea floor** is moved down as a whole by some 8 m, to lie at the platform's
  recorded depth where the platform stands. Heights are not exaggerated. The mound beside
  the platform rises to 236 m under the sea, some 180 m over the floor at the platform, 2.2 km
  east and 3 km north of it; the basin behind it lies about 430 m deep, 10 km to the
  northeast. The Bureau of Ocean Energy Management puts such shapes in these waters down to
  salt moving below:
  ["a mound created from the interplay of basin subsidence and vertical migration of salt"](https://www.boem.gov/oil-gas-energy/mapping-and-data/map-gallery/northern-goa-deepwater-bathymetry-grid-3d-seismic).
  It says so of the region, not of this mound.
- Deepest: A036 (1990), 3,932 m under the sea. Farthest out: A040 (1990),
  3,162 m from the platform's position and 5,279 m along the hole.

## The steel is a schematic

It keeps to these published figures:

| Figure | Source |
| --- | --- |
| Plan 135 x 158 ft at 15 ft over the sea, 400 x 480 ft at the sea floor; 28 skirt piles 84 in across | Abstract of OTC-6054-MS, "Installation of the Bullwinkle Platform", 1989 |
| Two separate deck sections; 60 well slots | Abstract of OTC-6051, 1989 |
| Piles driven up to 437 ft into the floor | "Jacket Platform" overview, ScienceDirect Topics (secondary) |
| 1,736 ft from the sea floor to the tip of the flare boom | Offshore Magazine, 1996 (article 16759232); offshore-technology.com, Manatee project |
| A helicopter deck | BSEE platform structures |

The OTC papers and the overview were read only as abstracts and extracts
quoted by a search engine: onepetro.org refused the page itself. Check them against
the papers before leaning on them for more than this picture.

Everything else about the steel is made up to look like a platform of its
kind: twelve legs, twelve bays of bracing and all pipe sizes, seven piles to a
corner and how high they stand, the decks, derrick, cranes, lamps and
helicopter. Which way it faces, 25 degrees east of north, is read off the
rows of its slots. No size was found for the conductors; they are drawn
26 in across, the size of hole reported for the surface casing. The derrick
stands for the drilling years, and is not a claim about the platform today.

## What else is a model

- **The sea** is a sum of 30 waves from the Pierson-Moskowitz spectrum for a
  wind of 7 m/s, about 1 m high; no day's weather. The hole in the water, 340 m
  in radius, and its light are drawn for the film.
- **The sea floor's** mud, its light and its contour lines are drawn.
- **The bowl of sand** is a model: the round bowl, four numbers, that passes nearest to
  the 20 reported tops of the J1 or J2 sand (3,376 to 3,833 m under the sea). It misses
  them by 50 m (rms), 125 m at worst. It is lowest 1.8 km east and 1.9 km south of the
  platform. It is drawn only inside the ground those wells stand round, as one
  sheet with no thickness; faults, the sand's edges and where the oil ends are not in it.
  Swanston et al. (2000) mapped the real sand; their maps carry no open licence and are
  not used, only cited. Flemings and Lupa (2004,
  [abstract](https://www.osti.gov/etdeweb/biblio/20612768)) write of the "bowl-shape of the
  basin" and of "an underlying salt body".
- **No salt is drawn.** No open source gives its shape here.
- **Otherwise below the floor** there are only level circles each kilometre under the sea.
  The amber lengths are the reported intervals along the wells.
- **Pipe sizes.** Where no casing was reported, 18 5/8, 13 3/8 and 9 5/8 in
  stand in. All lengths and places are to one scale, but a pipe too thin to see is
  drawn about two pixels wide: from kilometres away the wells look far
  thicker than they are, and the reported intervals thicker still.
- **Drilling** runs all the wells down together, by length along the hole. They
  were drilled over 26 years.
- **The people** are 1.75 m tall.

## Checked

`app/site/scene/platform/platform.test.ts` holds the wells to the survey's
deepest and farthest points, no bore to covering more ground than its own
length, the steel to the published figures, the sea to the height its
wind raises, the sea floor to the platform's depth and to its mound and basin, and the bowl
to the depths it was fitted to.
