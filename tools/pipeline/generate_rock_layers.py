#!/usr/bin/env python3
"""
Content pipeline for Transparent Earth: the great surfaces in the crust under the United States.

Writes
    app/public/geo/rock-layers/index.json  the grid and its surfaces
    app/public/geo/rock-layers/<id>.bin    int16 little-endian, tens of metres over the sea, rows from the south, columns
                                           from the west; -32768 where the surface is not there or the model ends

Source
    Boyd, O.S. & Sweetkind, D.S. (2019), 3D Geologic Framework for use with the U.S. Geological Survey National Crustal
    Model for Seismic Hazard Studies (ver. 2.0, September 2025), U.S. Geological Survey data release,
    doi:10.5066/P9SBQENM. A work of the US Government. NCM_GeologicFrameworkGrids.nc: elevations in metres every
    kilometre, on a transverse Mercator grid.

Each point is the source's nearest, not an average. Where the crust has no layers, under the deep Gulf and the Pacific
plate as it goes down, the model lays its surfaces on each other: a surface that lies on the basement is left out there.

Usage (needs numpy, h5py, pyproj: tools/pipeline/.cache/venv):
    python3 tools/pipeline/generate_rock_layers.py
"""

import json

import h5py
import numpy as np
from pyproj import CRS, Transformer

from fetch_cache import cached_fetch
from generate_geo import OUTPUT_DIR

URL = (
    "https://www.sciencebase.gov/catalog/file/get/673e2b98d34e6b795de6c66f"
    "?f=__disk__9d%2Fb3%2Fe7%2F9db3e77bbaf3f077475c925d2c1cd23488e74813"
)
SURFACES = {
    "basement": "Bottom Phanerozoic Elevation",
    "mid-crust": "Upper Mid Crustal Elevation",
    "moho": "Moho Elevation",
}
MODEL_CRS = "+proj=tmerc +lat_0=24 +lon_0=-95 +k=0.9996 +x_0=0 +y_0=0 +ellps=WGS84"
MODEL_WEST_M = -2_600_000
MODEL_STEP_M = 1_000
WEST, SOUTH, STEP_DEG, COLS, ROWS = -125.0, 24.0, 0.1, 591, 261
UNIT_M = 10
NONE = -32768
LEAST_APART_M = 1_000


def main() -> None:
    lon, lat = np.meshgrid(WEST + STEP_DEG * np.arange(COLS), SOUTH + STEP_DEG * np.arange(ROWS))
    x, y = Transformer.from_crs(CRS.from_epsg(4326), CRS.from_proj4(MODEL_CRS), always_xy=True).transform(lon, lat)
    i = np.round((x - MODEL_WEST_M) / MODEL_STEP_M).astype(int)
    j = np.round(y / MODEL_STEP_M).astype(int)
    out = OUTPUT_DIR / "rock-layers"
    out.mkdir(parents=True, exist_ok=True)
    with h5py.File(cached_fetch(URL, "ncm-v2-grids.nc")) as source:
        shape = source["Moho Elevation"].shape
        if shape != (4901, 3201):
            raise SystemExit(f"not the grid this was written for: {shape}")
        inside = (i >= 0) & (i < shape[0]) & (j >= 0) & (j < shape[1])
        surfaces = {name: source[key][:][i.clip(0, shape[0] - 1), j.clip(0, shape[1] - 1)] for name, key in SURFACES.items()}
    for name, metres in surfaces.items():
        there = inside if name == "basement" else inside & (surfaces["basement"] - metres > LEAST_APART_M)
        np.where(there, np.round(metres / UNIT_M), NONE).astype("<i2").tofile(out / f"{name}.bin")
        print(f"{name}: {there.mean():.0%} of the grid, {metres[there].min():.0f} to {metres[there].max():.0f} m")
    grid = {"west": WEST, "south": SOUTH, "stepDeg": STEP_DEG, "cols": COLS, "rows": ROWS, "unitM": UNIT_M}
    (out / "index.json").write_text(json.dumps({**grid, "surfaces": list(SURFACES)}, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
