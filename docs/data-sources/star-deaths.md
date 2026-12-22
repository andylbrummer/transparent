# When stars die: data sources and verification

What the two layers of `app/src/layers/star-deaths/` draw, where it comes
from and what was checked, as of 2026-12-22. Both are written in the code as
published figures; there is no data file.

| Layer | Data | Terms |
| --- | --- | --- |
| `near-blasts`, supernovae | Galactic l 327, b +11, 2.3 million years ago, and l 343, b +25, 1.5 million years ago, both 90 to 100 pc away: Breitschwerdt et al. 2016, doi:10.1038/nature17424 | published figures |
| `near-blasts`, magnetar | SGR 1806-20 at 18h 08m 39.34s, -20° 24′ 39.7″: arXiv:0706.0989. The flare: Palmer et al. 2005, doi:10.1038/nature03525 | published figures |
| `sun-red-giant` | 256 solar radii (1.2 au) at the peak, 12.17 billion years old against 4.58 today: Schröder & Smith 2008, Table 1, doi:10.1111/j.1365-2966.2008.13022.x | published figures |

## What is ours

- The two supernovae are a model's places, in today's coordinates. They are
  labelled as a model. Nothing is left to see there.
- The red giant's discs are at the angle a ball 10, 50, 100 and 150 times
  the Sun's radius fills from 1 au: plain geometry. The paper has the Sun lose
  a third of its mass, which moves the Earth's orbit outwards before the Sun
  drags it back in; the discs leave that out.
- The magnetar's distance is disputed, 9 to 15 kpc, so the layer gives none.
