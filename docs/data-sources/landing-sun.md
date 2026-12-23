# Landing page: the Sun and the magnetospheres

The chapter `sun` of the landing page (`app/site/scene/sun`): a minute from the Sun's corona to its surface, then the
Earth inside its magnetosphere, then the night sky from the ground, with the magnetospheres of Jupiter, Saturn, Uranus and
Neptune made visible where they were and as wide as they were from here. `tools/pipeline/generate_landing_sun.py` makes
the files in `app/site/public/scene/sun` (789 KB). The night's sky, stars, skyline and land are the sky chapter's (`landing-sky.md`).

## What was observed

| file | what | source and licence |
|---|---|---|
| `disc.jpg` | the corona in front of the Sun in extreme ultraviolet, 171 Å, 9 May 2024 09:17:10 UT | SDO/AIA. NASA, not copyrighted: "Courtesy of NASA/SDO and the AIA, EVE, and HMI science teams." |
| `surface.jpg`, `spots.jpg` | the surface in white light, whole and close to the spots of region 13664 | SDO/HMI, as above |
| `corona-0` to `-5.jpg` | the outer corona from 09:12 to 11:12 UT, six moments | SOHO/LASCO C2 and C3, ESA and NASA: free for education and non-commercial use, credit asked for |
| `earth.jpg` | the Earth without clouds | Blue Marble, NASA, public domain |
| `stars.bin` | the 2,200 brightest stars where they are | Hipparcos, ESA 1997, CDS I/239 |
| the app's `sky/moon.jpg` | the Moon | CGI Moon Kit, NASA's Scientific Visualization Studio, [svs.gsfc.nasa.gov/4720](https://svs.gsfc.nasa.gov/4720): public domain, credit asked for |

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

**The solar wind round the Earth** (`wind.ts`). The gasdynamic model of Spreiter, Summers and Alksne (1966, "Hydromagnetic
flow around the magnetosphere", Planetary and Space Science 14, 223, doi:10.1016/0032-0633(66)90124-3): Euler's equations round the line to the Sun, gas of 5/3
at Mach 8, against a magnetopause of given shape. The bow shock and the slowed, heated gas behind it come out of the
flow. It stands 1.28 times as far out as the magnetopause; the fit to spacecraft crossings in `solar-wind.ts` (Jelínek
et al. 2012, doi:10.1029/2011JA017252) gives 1.34 for the same wind. The wind's own magnetic field is left out, and so is
all that gets in. The shock is seen forming from nothing, as if the field had just been switched on.
The streaks are markers carried by the flow, not protons. Violet and rose show the density and pressure of the gas, which nobody would see.

The streaks between the Sun and the Earth (21 to 29 s) are no simulation, only a sign of the wind's direction.

**Speeds.** Wind 400 km/s everywhere. The Earth is seen at 200 times real speed. In the night sky everything stands still but the
fields of the four giants, which turn with their planets at 5,400 times (1.5 hours in a second).

## What is drawn from models

- **Fields**, from `packages/core`: the Earth's WMM2025; Jupiter's JRM33 (doi:10.1029/2021JE007055); Saturn's Cassini 11+
  (doi:10.1016/j.icarus.2019.113541); Uranus's AH5 (doi:10.1029/2009JA014394) with the rotation of Lamy et al.
  (doi:10.1038/s41550-025-02492-z); Neptune's O8 (doi:10.1029/91JA01165). Tilts from the spin: Uranus 59°, Neptune 47°.
  The Sun and the Earth are of 9 May 2024; WMM2025 is used at its start, 2025.0. Which way Neptune's field faces on a given day is not known.
- **Magnetopauses.** The Earth's: Shue et al. 1998 (doi:10.1029/98JA01103) at 5 protons/cm³, 400 km/s and no field north or south.
  Jupiter's: Rutala et al. 2025 (arXiv:2502.09186). Saturn's: Pilkington et al. 2015 (doi:10.1002/2015JA021290). Uranus and
  Neptune were each crossed once, by Voyager 2, at 18.0 and 26.5 radii (doi:10.1126/science.233.4759.85,
  doi:10.1126/science.246.4936.1473): the distance is that, **the shape round it is the Earth's, an assumption**.
- **The squeeze and the tail** (`shell.ts`). The models hold only the field made inside each planet. Its lines are moved to lie
  inside the magnetopause and drawn out behind, a bending of space of the kind reviewed by Stern (1994,
  doi:10.1029/94JA01239), chosen for its shape and fitted to nothing. Close to the planet they are the model's own. The currents
  of Jupiter's and Saturn's discs, which flatten the real fields, are not in it.

## The night

22:00 on 11 September 2022 in Japan (13:00 UT), from the Asagiri Highland west of Mount Fuji (35.41 N, 138.565 E, 900 m): the
nearly full Moon stood by Jupiter, and all four giants were up. The moment was chosen for that.

- **Places** (`night.ts`) are worked out by `packages/core`. JPL Horizons, asked for the same place and moment, has the Moon and
  the four planets within 0.05 degrees of them, and their distances within a thousandth. The air's bending is left out.
- **Brightness**: magnitudes from JPL Horizons, colours from Mallama et al. 2017 (doi:10.1016/j.icarus.2016.09.023). The glow
  round a planet stands for its light and not its size.
- **Widths.** A magnetosphere's width is taken at the planet's middle, square to the line to the Sun, from the magnetopause above.
  The tail behind is wider still, and is not drawn.

| | away, AU | width in the sky | in Moons |
|---|---|---|---|
| Moon | 0.0025 | 0.54° | 1 |
| Jupiter | 3.98 | 1.30° | 2.4 |
| Saturn | 8.97 | 0.22° | 0.41 |
| Uranus | 19.16 | 0.027° | 1/20 |
| Neptune | 28.91 | 0.026° | 1/21 |

These are the widths of models for an ordinary wind, not of what was there that night: a magnetosphere swells and shrinks as the
wind changes.

- **Nothing is brought nearer.** Every point is drawn in its direction from the eye; the close views are only a narrower field of
  view, given by the counter. The ring round Saturn's is the Moon's outline, moved there to compare.
- **No eye can see them.** Colours and brightness are made up. The rim is the magnetopause, the blue lines are the planet's own field.

## Sizes and distances

The Earth over the granules is at true size, 9,800 km up: it was never there. It is lit from below by the surface.

## Checked

`app/site/scene/sun/night.test.ts` holds the places to Horizons and the widths to the table, and the view to keeping in the picture
what it names.
