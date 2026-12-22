# Rocks from space: data sources and verification

What the two layers of `app/src/layers/close-calls/` draw, where it comes
from and what was checked, as of 2026-12-22.

| Layer | Data | Terms |
| --- | --- | --- |
| `apophis-2029` | JPL Horizons, asteroid 99942, orbit solution JPL#220: geocentric ICRF vectors every 5 minutes, 2029-04-13 06:00 to 04-14 12:00 UT. Baked: `tools/pipeline/generate_apophis.py` → `app/public/space/apophis-2029.json` (8 KB) | free use with acknowledgement |
| `airbursts`, Chelyabinsk | Place and height of peak brightness: CNEOS (54.8 N, 61.1 E, 23.3 km). Height first seen (97 km), slope (18.3°) and direction: Popova et al. 2013, doi:10.1126/science.1242642 | public domain; published figures |
| `airbursts`, Tunguska | 60°53′ N, 101°54′ E, and 2,150 km² of fallen trees: Ol'khovatov 2025, arXiv:2505.05484 | published figures |

## What was checked

- Apophis comes nearest at 21:45 UT, 38,011 km from the Earth's centre,
  moving at 7.42 km/s. A test holds the table to that.
- Between samples the path is a straight line, 3 km from the curve at most.

## What is ours

- Popova et al. put the peak at 29.7 km, CNEOS at 23.3 km. The line ends at
  the CNEOS point, which the fireballs layer also uses. It is drawn straight;
  the real path bent and slowed near its end, and is not drawn past the peak.
- Tunguska's ring has the area over which trees fell, not its shape, which was
  irregular. Not every tree inside that area fell. There is no agreed path, so
  none is drawn.
