"""Checks of generate_chicxulub.py's surface on shapes whose answer is known. Run: python3 tools/pipeline/test_chicxulub.py"""

import numpy as np

from generate_chicxulub import surface
from geo_test_support import check, finish

x, y, z = np.meshgrid(*[np.arange(41.0)] * 3, indexing="ij")
radius = np.sqrt((x - 20) ** 2 + (y - 20) ** 2 + (z - 20) ** 2)
# A ball of rock, its edge one cell wide.
vertices, cells, quads = surface(np.clip(12.3 - radius + 0.5, 0, 1))
off = np.linalg.norm(vertices - 20, axis=1) - 12.3
check(abs(off).max() < 0.15, f"a ball's surface is where the ball ends (off by {abs(off).max():.3f} cells)")
check(quads.min() >= 0 and quads.max() < len(vertices), "every quad's corners exist")
a, b, c, d = (vertices[quads[:, i]] for i in range(4))
normal = np.cross(c - a, d - b)
check(bool((np.einsum("ij,ij->i", normal, (a + c) / 2 - 20) > 0).all()), "faces look out of the rock")
edges = np.sort(np.concatenate([quads[:, [i, (i + 1) % 4]] for i in range(4)]), axis=1)
check(bool((np.unique(edges, axis=0, return_counts=True)[1] % 2 == 0).all()), "a ball's surface has no holes")
check(bool(((vertices >= cells) & (vertices <= cells + 1)).all()), "each vertex is in its cell")

# A slope of filling two cells wide, so that no cell beside the surface is cut off at full or empty.
vertices, _, quads = surface(np.clip((10.25 - z) / 2 + 0.5, 0, 1))
check(np.allclose(vertices[:, 2], 10.25), "flat ground is flat, at its height")
check(len(quads) == 39 * 39, "flat ground has one quad for each inner grid point")
finish()
