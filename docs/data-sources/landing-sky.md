# Landing page: the sky chapter

`app/site/scene/sky/`, from the files in `app/site/public/scene/sky/`, baked by
`tools/pipeline/generate_landing_sky.py`.

## Sources

| Files | What it is | Source and credit | Licence |
|---|---|---|---|
| `sky.bin` stars | 8,874 stars to V 6.5: place, V magnitude, B−V | The Hipparcos and Tycho Catalogues, ESA SP-1200 (1997), CDS I/239 | Free use with acknowledgement |
| `sky.bin` lines | Constellation figures | d3-celestial, © 2015 Olaf Frohn | BSD 3-Clause (notice in `sky.md`) |
| `sky.bin` skyline, `ground.webp` | Fuji from the Asagiri Highland (35.41 N, 138.565 E) | Terrain Tiles on AWS (as in the landing scenes) | See https://registry.opendata.aws/terrain-tiles/ |
| `visible.webp`, `orion-wide.webp` | Milky Way with hydrogen glow | Deep Star Maps 2020, NASA/GSFC Scientific Visualization Studio, Gaia DR2: ESA/Gaia/DPAC; H-alpha: Finkbeiner 2003, ApJS 146, 407 (WHAM, VTSS, SHASSA); nebula and galaxy cut-outs from DSS. Taken from `app/public/sky/milkyway-enhanced` | NASA: public domain, credit requested; DSS: with acknowledgement |
| `orion-sword.webp` | 4.6° about the sword | Digitized Sky Survey colour, HiPS `DSSColor` at ESAC | Copyright of the plates' owners; use with acknowledgement |
| `orion-nebula.webp` | 1.0° × 0.78°, VLT Survey Telescope | ESO/G. Beccari, https://www.eso.org/public/images/eso1723a/ | CC BY 4.0: credit must be visible |
| `orion-heart.webp` | 0.5°, Hubble | NASA, ESA, M. Robberto (Space Telescope Science Institute/ESA) and the Hubble Space Telescope Orion Treasury Project Team, https://esahubble.org/images/heic0601a/ | CC BY 4.0: credit must be visible |
| `radio.webp` | 408 MHz (73 cm) | Haslam et al. 1982, A&AS 47, 1; Remazeilles et al. 2015, MNRAS 451, 4311; NASA LAMBDA | Public archive, citation requested |
| `hydrogen.webp` | 21 cm, column of neutral hydrogen | HI4PI Collaboration 2016, A&A 594, A116; NASA LAMBDA | Public archive, citation requested |
| `dust.webp` | 100 µm | IRIS (IRAS): Miville-Deschênes & Lagache 2005, ApJS 157, 302; NASA LAMBDA | Public archive, citation requested |
| `near-infrared.webp` | 1.25, 2.2, 3.5 µm | COBE DIRBE, Hauser et al. 1998, ApJ 508, 25; NASA LAMBDA | Public domain |
| `x-ray.webp` | ¼, ¾ and 1.5 keV | ROSAT All-Sky Survey: Snowden et al. 1997, ApJ 485, 125 (MPE), by NASA SkyView | "Permitted for scientific purposes with reference": see below |
| `gamma.webp` | Above 1 GeV | Fermi LAT team, NASA GSFC, by NASA SkyView | Public domain |
| `microwave.webp` | 61 GHz, the Milky Way left in, no dipole | WMAP nine-year V band, smoothed to 1°: Bennett et al. 2013, ApJS 208, 20; NASA LAMBDA | Public archive, citation requested |
| `planck.webp` | The background, the Milky Way removed | Planck 2018 SMICA: Planck Collaboration 2020, A&A 641, A4. Based on observations obtained with Planck, an ESA science mission with instruments and contributions directly funded by ESA Member States, NASA, and Canada | Public, acknowledgement required |

**ROSAT's terms** name scientific purposes only. The app already carries the
same map; whether the front page may is a decision for the owner. To leave it
out, drop the `x-ray` entries from `LIGHTS`, `LIGHT` and `CAPTIONS`.

## Colour

- **False everywhere outside visible light.** Radio, hydrogen, dust and gamma
  are one brightness each on a made-up ramp; near-infrared and X-ray are three
  bands as red, green and blue. Scalings: `generate_skymaps.py`.
- The visible map is an enhanced photograph-like map: saturation and local
  contrast raised, hydrogen laid over it in red. No eye sees it so.
- ESO's and Hubble's pictures are filters given colours by their makers.
- Star colours are black-body tints from B−V.

## The microwave background

Colour = mean + contrast × (T − 2.7255 K), on one ramp: ink and blue colder,
the ember in the middle the mean, gold and white warmer. The picture is at full
colour where contrast × difference reaches 2.7255 K.

| Seconds | Contrast | Full colour at | What is in it |
|---|---|---|---|
| 45.4–46.3 | 1 | - | All of the below: nothing of it shows |
| 48.3–50 | 600 | ±4.5 mK | Dipole + WMAP V band |
| 50–52.4 | to 8,000 | ±0.34 mK | Dipole taken off, then the contrast raised |
| 54.4 on | 8,000 | ±0.34 mK | Planck SMICA, the Milky Way taken off |

- The mean is 2.7255 K (Fixsen 2009, ApJ 707, 916). Microwaves have no colour;
  the ember is chosen.
- The dipole is a formula, not a map: 3,362.08 µK toward l 264.021°, b 48.253°
  (Planck 2018 results I, A&A 641, A1), 369.8 km/s of the Sun.
- WMAP's maps carry no mean of their own: zero is the median beyond 30° from
  the plane. Kept as asinh, linear below 150 µK, in 8 bits.
- SMICA is shown at half a millikelvin over 127 grey steps (4 µK a step),
  2048 × 1024. Its rms here is 106 µK, 1 part in 26,000. A faint seam
  along the Milky Way is left from the cleaning, and is in the source map.

## What is modelled

- The sky over Fuji: real stars at a real sidereal time and place, turning
  1.7 degrees (7 minutes) a second. Precession since 2000 (0.4°) is left out.
  The air's dimming and glow are a simple formula.
- The land: real heights, 4,096 azimuths, the Earth's curve and refraction
  allowed for. Snow (above about 2.3 km), haze and light are invented.

## Checks

- Tycho-2 stars (CDS I/259) against each picture's own astrometry: Hubble, 17
  stars, median miss 0.9″; ESO, 34 stars, 3.9″ (its turn is 0.18° from north
  *away* from east).
- `app/site/scene/sky/sky.test.ts`: the galactic centre, the Trapezium and the
  dipole in both frames, handedness, and that the camera never jumps.
