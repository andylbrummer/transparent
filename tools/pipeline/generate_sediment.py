#!/usr/bin/env python3
"""
Content pipeline for Transparent Earth: how thick the sediment on the sea floor is.

Writes
    app/public/geo/sediment/index.json      the tiles there are, their size and step
    app/public/geo/sediment/<lat>_<lon>.bin int16 little-endian metres, rows from the south, columns from the west, both
                                            edges included; -32768 where the source has none, which is the land

Source
    GlobSed v3: Straume, E.O. et al. (2019), GlobSed: Updated Total Sediment Thickness in the World's Oceans,
    Geochemistry, Geophysics, Geosystems 20, 1756-1772, doi:10.1029/2018GC008115. Creative Commons Attribution 4.0.
        https://doi.org/10.1594/PANGAEA.982339

The source's grid is 5 arc minutes; every second point of it is kept as it is, 18 km apart at the equator. Nothing is
averaged or filled in.

Usage (needs numpy, h5py: tools/pipeline/.cache/venv):
    python3 tools/pipeline/generate_sediment.py
"""

import io
import json
import zipfile

import h5py
import numpy as np

from fetch_cache import cached_fetch
from generate_geo import OUTPUT_DIR

URL = "https://download.pangaea.de/dataset/982339/files/GlobSed.zip"
MEMBER = "GlobSed/GlobSed_package3/GlobSed-v3.nc"
KEEP_EVERY = 2
TILE_DEG = 30
STEPS_PER_DEGREE = 6
NONE = -32768


def main() -> None:
    with zipfile.ZipFile(cached_fetch(URL, "globsed-v3.zip")) as archive, h5py.File(io.BytesIO(archive.read(MEMBER))) as source:
        lat, lon, thickness = source["lat"][:], source["lon"][:], source["z"][:]
    if thickness.shape != (2161, 4321) or lat[0] != -90 or lon[0] != -180:
        raise SystemExit(f"not the grid this was written for: {thickness.shape}, from {lat[0]}, {lon[0]}")
    metres = np.where(np.isfinite(thickness), np.round(thickness), NONE)[::KEEP_EVERY, ::KEEP_EVERY].astype("<i2")

    out = OUTPUT_DIR / "sediment"
    out.mkdir(parents=True, exist_ok=True)
    side = TILE_DEG * STEPS_PER_DEGREE + 1
    tiles = []
    for south in range(-90, 90, TILE_DEG):
        for west in range(-180, 180, TILE_DEG):
            row, col = (south + 90) * STEPS_PER_DEGREE, (west + 180) * STEPS_PER_DEGREE
            tile = metres[row : row + side, col : col + side]
            if (tile == NONE).all():
                continue
            (out / f"{south}_{west}.bin").write_bytes(tile.tobytes())
            tiles.append([south, west])
    index = {"tileDeg": TILE_DEG, "stepsPerDegree": STEPS_PER_DEGREE, "tiles": tiles}
    (out / "index.json").write_text(json.dumps(index, separators=(",", ":")) + "\n")
    print(f"{len(tiles)} tiles, {metres.max()} m at the thickest")


if __name__ == "__main__":
    main()
