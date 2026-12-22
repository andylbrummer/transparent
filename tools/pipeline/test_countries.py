#!/usr/bin/env python3
"""
Checks for the political map: app/public/geo/countries.png against known places, and that countries which share a
land border were given different colours.

Usage:
    python3 tools/pipeline/generate_countries.py
    python3 tools/pipeline/test_countries.py
"""

import numpy as np
from PIL import Image

from generate_countries import COLORS, HEIGHT, WIDTH
from generate_geo import OUTPUT_DIR
from geo_test_support import check, finish

path = OUTPUT_DIR / "countries.png"
picture = np.asarray(Image.open(path))
check(picture.shape == (HEIGHT, WIDTH, 3), f"{WIDTH}x{HEIGHT} RGB")
check(path.stat().st_size < 400_000, f"{path.stat().st_size / 1024:.0f} KiB, within 400 kB")

covered = picture[..., 2] >= 128
check(set(np.unique(picture[..., 0][covered])) <= set(range(1, COLORS + 1)), f"colour classes 1 to {COLORS} only")
weight = np.cos(np.radians(90 - (np.arange(HEIGHT) + 0.5) * 180 / HEIGHT))[:, None]
share = float((covered * weight).sum() / (weight.sum() * WIDTH))
check(0.27 < share < 0.31, f"land with Antarctica covers {share:.1%} of the surface, 29 % measured")


def color_at(lon: float, lat: float) -> int:
    r, _, b = picture[int((90 - lat) / 180 * HEIGHT), int((lon + 180) / 360 * WIDTH)]
    return int(r) if b >= 128 else 0


for name, lon, lat in [("mid-Pacific", -150, 0), ("mid-Atlantic", -35, 30), ("the Gulf of Mexico", -90, 25), ("the Bay of Bengal", 88, 14)]:
    check(color_at(lon, lat) == 0, f"{name} is no country's")

PAIRS = [
    ("United States", (-98, 38), "Mexico", (-103, 24)),
    ("United States", (-98, 38), "Canada", (-106, 55)),
    ("France", (2.5, 47), "Germany", (10, 51)),
    ("Spain", (-4, 40), "Portugal", (-8, 39.7)),
    ("India", (78, 22), "China", (103, 35)),
    ("Brazil", (-52, -10), "Argentina", (-65, -35)),
    ("South Africa", (22, -31), "Lesotho", (28.3, -29.6)),
]
for a, at_a, b, at_b in PAIRS:
    ca, cb = color_at(*at_a), color_at(*at_b)
    check(ca > 0 and cb > 0 and ca != cb, f"{a} ({ca}) and {b} ({cb}) differ")
check(color_at(-98, 38) == color_at(-152, 65), "Alaska is the colour of the United States")

finish()
