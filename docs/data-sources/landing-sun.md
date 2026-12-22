# Landing page: the Sun and the magnetospheres

The chapter `sun` of the landing page (`app/site/scene/sun`): 55 seconds from the Sun's corona to its surface, then the
Earth, Jupiter, Saturn, Uranus and Neptune inside their magnetospheres. `tools/pipeline/generate_landing_sun.py` makes
the files in `app/site/public/scene/sun` (789 KB). The maps of Jupiter, Saturn and Neptune are the app's own.

## What was observed

| file | what | source and licence |
|---|---|---|
| `disc.jpg` | the corona in front of the Sun in extreme ultraviolet, 171 Å, 9 May 2024 09:17:10 UT | SDO/AIA. NASA, not copyrighted: "Courtesy of NASA/SDO and the AIA, EVE, and HMI science teams." |
| `surface.jpg`, `spots.jpg` | the surface in white light, whole and close to the spots of region 13664 | SDO/HMI, as above |
| `corona-0` to `-5.jpg` | the outer corona from 09:12 to 11:12 UT, six moments | SOHO/LASCO C2 and C3, ESA and NASA: free for education and non-commercial use, credit asked for |
| `earth.jpg` | the Earth without clouds | Blue Marble, NASA, public domain |
| `stars.bin` | the 2,200 brightest stars where they are | Hipparcos, ESA 1997, CDS I/239 |
| the app's `sky/planets` | Jupiter, Saturn, Neptune | NASA/JPL-Caltech |

The flare of the pictures is the X2.2 of 08:45 to 09:36 UT, peak 09:13 UT, from region 13664 (`storm-2024.md`).

What was done to the pictures:

- The colours are not the Sun's. 171 Å is outside sight and is drawn in the usual gold; the coronagraphs are grey and are
  tinted from gold to pale blue outward; white light is drawn as glowing coal, where the real surface is white.
- The coronagraph pictures are stretched ring by ring to the range each ring has in the first pair, and only part of the
  real fall of brightness outward is put back. The cloud thrown out by the flare is drawn 2.4 times as strong as it was.
- **Between 1.2 and 2.45 solar radii nothing was observed.** The gap is filled by blurred continuations of what
  lies on either side, and the telescope's own picture is blended in from there to 3.3 radii.
- Between the six moments one picture fades into the next.

## What is simulated

**Granulation** (`granules.ts`). Convection in three dimensions, worked out on the graphics card: gas in a square of
12.3 Mm, 1.5 Mm deep, in cells of 64 km, falling at the Sun's gravity, losing its heat at the top, hot at the bottom. It
is anelastic (no sound waves), and has no magnetic field, no real radiation and no changing state of the gas, all of
which the research codes have (Stein and Nordlund 1998, doi:10.1086/305678). Measured in the
simulation, its cells have a median width of 1,100 to 1,370 km and stand about 1,400 km apart; the pattern is a third like itself (correlation
0.33) after five minutes and a sixth after ten. Real granules are usually put at about 1,500 km and 8 to 20 minutes, one by one. It runs
at 100 times real speed. The square is repeated over the surface, turned and shifted. The heights of the granules, 110 km,
the softening of the lanes and the red edge above the horizon are for looks. In the spots there are no granules drawn.

**The solar wind round each planet** (`wind.ts`). The gasdynamic model of Spreiter, Summers and Alksne (1966, "Hydromagnetic
flow around the magnetosphere", Planetary and Space Science 14, 223, doi:10.1016/0032-0633(66)90124-3): Euler's equations round the line to the Sun, gas of 5/3
at Mach 8, against a magnetopause of given shape. The bow shock and the slowed, heated gas behind it come out of the
flow. It stands 1.28 times as far out as the magnetopause; the fit to spacecraft crossings in `solar-wind.ts` (Jelínek
et al. 2012, doi:10.1029/2011JA017252) gives 1.34 for the same wind. The wind's own magnetic field is left out, and so is
all that gets in. The Earth's shock is seen forming from nothing, as if the field had just been switched on;
the others have settled. One Mach number serves all five planets, though the wind's differs with distance.
The streaks are markers carried by the flow, not protons. Violet and rose show the density and pressure of the gas, which nobody would see.

The streaks between the Sun and the Earth (21 to 29 s) are no simulation, only a sign of the wind's direction.

**Speeds.** Wind 400 km/s everywhere. The Earth is seen at 200 times real speed, the four giants at 5,400 (1.5 hours in a second), turning included.

## What is drawn from models

- **Fields**, from `packages/core`: the Earth's WMM2025; Jupiter's JRM33 (doi:10.1029/2021JE007055); Saturn's Cassini 11+
  (doi:10.1016/j.icarus.2019.113541); Uranus's AH5 (doi:10.1029/2009JA014394) with the rotation of Lamy et al.
  (doi:10.1038/s41550-025-02492-z); Neptune's O8 (doi:10.1029/91JA01165). Tilts from the spin: Uranus 59°, Neptune 47°.
  The scene is set on 9 May 2024; WMM2025 is used at its start, 2025.0. Which way Neptune's field faces on a given day is not known.
- **Magnetopauses.** The Earth's: Shue et al. 1998 (doi:10.1029/98JA01103) at 5 protons/cm³, 400 km/s and no field north or south.
  Jupiter's: Rutala et al. 2025 (arXiv:2502.09186). Saturn's: Pilkington et al. 2015 (doi:10.1002/2015JA021290). Uranus and
  Neptune were each crossed once, by Voyager 2, at 18.0 and 26.5 radii (doi:10.1126/science.233.4759.85,
  doi:10.1126/science.246.4936.1473): the distance is that, **the shape round it is the Earth's, an assumption**.
- **The squeeze and the tail** (`shell.ts`). The models hold only the field made inside each planet. Its lines are moved to lie
  inside the magnetopause and drawn out behind, a bending of space of the kind reviewed by Stern (1994,
  doi:10.1029/94JA01239), chosen for its shape and fitted to nothing. Close to the planet they are the model's own. The currents
  of Jupiter's and Saturn's discs, which flatten the real fields, are not in it.

## Sizes and distances

- The Earth over the granules is at true size, 9,800 km up: it was never there. It is lit from below by the surface.
- The planets and their magnetospheres are at one true scale throughout. **Their distances are not**: they stand side by
  side, square to the line to the Sun, 5 to 23 million km apart, where the real gaps are hundreds of millions to billions.
  The counter gives each one's own mean distance from the Sun.
- Sunlight is as bright on Neptune as on the Earth here; it is really about 900 times weaker.
- Uranus is a plain colour: there is no map of it. Saturn's rings are the app's (`SATURN_RINGS`), at the angle of the day.
