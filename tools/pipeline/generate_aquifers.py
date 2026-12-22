#!/usr/bin/env python3
"""
Content pipeline for Transparent Earth: the aquifers of Texas, top and bottom.

Writes
    app/public/geo/aquifers/index.json   the grids: name, corner, size (see `main`)
    app/public/geo/aquifers/<id>.bin     int16 little-endian metres over the sea: every top, then every bottom, rows from
                                         the south, columns from the west; -32768 where there is none

Source
    Groundwater Availability Model frameworks, Texas Water Development Board: the grids of the state's groundwater
    models, with the top and bottom of each layer in feet over the sea. Their metadata: "There are no known use
    constraints". Made for regional work.
        https://www.twdb.texas.gov/groundwater/models/gam/

A cell counts where the model has it active inside the aquifer (IBND 1, or 11 in the High Plains) and its layer there.
What the layers are is from the models' reports: Gulf Coast 1 Chicot, 2 Evangeline, 3 Burkeville (which holds water back,
left out), 4 Jasper; Carrizo-Wilcox 5 Carrizo to 8 lower Wilcox; Hill Country 1 Edwards, 2 to 4 Trinity; Edwards-Trinity
(Plateau) 1 Edwards, 2 Trinity.

Usage (needs numpy, scipy, pyproj: tools/pipeline/.cache/venv):
    python3 tools/pipeline/generate_aquifers.py
"""

import json
import struct
import zipfile
from dataclasses import dataclass

import numpy as np
from pyproj import CRS, Transformer
from scipy.spatial import cKDTree

from fetch_cache import cached_fetch
from generate_geo import OUTPUT_DIR

URL = "https://gw-models.s3.amazonaws.com/Download_OtherProjects/GAM_Frameworks/3D_GAM_Frameworks.zipx"
FOOT_M = 0.3048
STEP_DEG = 0.02
NONE = -32768


@dataclass(frozen=True)
class Part:
    """One model's grid, and its first and last layers that belong to the aquifer (0: the Trinity's own columns)."""

    grid: str
    first: int
    last: int


AQUIFERS: dict[str, tuple[str, list[Part]]] = {
    "ogallala": ("Ogallala Aquifer", [Part("hpas_north", 1, 1), Part("hpas_south", 1, 1)]),
    "edwards": ("Edwards Aquifer", [Part(f"ebfz_{part}_grid_poly", 1, 1) for part in "bns"]),
    "edwards-trinity": ("Edwards–Trinity Aquifer", [Part("eddt_p_grid_poly", 1, 2)]),
    "trinity": ("Trinity Aquifer", [Part("trnt_h_grid_poly_top_bottom_v3", 2, 4), Part("trnt_n_tx_grid_poly", 0, 0)]),
    "carrizo-wilcox": ("Carrizo–Wilcox Aquifer", [Part(f"qcsp_{part}_grid_poly", 5, 8) for part in "cns"]),
    "chicot": ("Chicot Aquifer", [Part(f"glfc_{part}_grid_poly", 1, 1) for part in "cns"]),
    "evangeline": ("Evangeline Aquifer", [Part(f"glfc_{part}_grid_poly", 2, 2) for part in "cns"]),
    "jasper": ("Jasper Aquifer", [Part(f"glfc_{part}_grid_poly", 4, 4) for part in "cns"]),
    "seymour": ("Seymour Aquifer", [Part("symr_grid_poly", 1, 1)]),
    "pecos-valley": ("Pecos Valley Aquifer", [Part("pcva_grid_poly", 1, 1)]),
}


def read_dbf(data: bytes) -> dict[str, list[str]]:
    count, header, record = struct.unpack("<IHH", data[4:12])
    fields, at = [], 32
    while data[at] != 0x0D:
        fields.append((data[at : at + 11].split(b"\0")[0].decode(), data[at + 16]))
        at += 32
    columns: dict[str, list[str]] = {name: [] for name, _ in fields}
    for i in range(count):
        offset = header + i * record + 1
        for name, length in fields:
            columns[name].append(data[offset : offset + length].decode("latin1").strip())
            offset += length
    return columns


def read_boxes(data: bytes) -> np.ndarray:
    """The bounding box of every polygon of a shapefile: west, south, east, north in its own units."""
    boxes, at = [], 100
    while at < len(data):
        words = struct.unpack(">i", data[at + 4 : at + 8])[0]
        boxes.append(struct.unpack("<4d", data[at + 12 : at + 44]))
        at += 8 + 2 * words
    return np.array(boxes)


def numbers(column: list[str]) -> np.ndarray:
    """Metres; NaN for "Does not exist" and the models' -9999."""

    def one(text: str) -> float:
        try:
            value = float(text)
        except ValueError:
            return np.nan
        return value if -90_000 < value and value != -9999 else np.nan

    return np.array([one(text) for text in column]) * FOOT_M


def layer_span(table: dict[str, list[str]], part: Part) -> tuple[np.ndarray, np.ndarray]:
    """The top of the highest of the part's layers that is there and the bottom of the lowest, per cell."""
    if part.first == 0:
        top, bottom = numbers(table["TrinTop"]), numbers(table["TrinBot"])
    else:
        top = np.full(len(next(iter(table.values()))), np.nan)
        bottom = top.copy()
        for layer in range(part.first, part.last + 1):
            bound = table.get(f"IBND{layer:02d}") or table.get(f"IBOUND{layer:02d}") or table[f"IBND{layer}"]
            active = np.isin(np.array(bound), ["1", "11"])
            t, b = numbers(table[f"Lay{layer}Top_1"]), numbers(table[f"Lay{layer}Bot_1"])
            there = active & np.isfinite(t) & np.isfinite(b) & (t > b)
            top = np.where(there & np.isnan(top), t, top)
            bottom = np.where(there, b, bottom)
    there = np.isfinite(top) & np.isfinite(bottom) & (top > bottom)
    return np.where(there, top, np.nan), np.where(there, bottom, np.nan)


def main() -> None:
    archive = zipfile.ZipFile(cached_fetch(URL, "twdb-gam-frameworks.zipx"))
    folder = OUTPUT_DIR / "aquifers"
    folder.mkdir(exist_ok=True)
    index = []
    for id_, (name, parts) in AQUIFERS.items():
        loaded = []
        for part in parts:
            boxes = read_boxes(archive.read(f"{part.grid}.shp"))
            table = read_dbf(archive.read(f"{part.grid}.dbf"))
            assert len(boxes) == len(next(iter(table.values()))), part.grid
            top, bottom = layer_span(table, part)
            there = np.isfinite(top)
            crs = CRS.from_wkt(archive.read(f"{part.grid}.prj").decode())
            centres = np.column_stack([(boxes[there, 0] + boxes[there, 2]) / 2, (boxes[there, 1] + boxes[there, 3]) / 2])
            cell = float(np.median(boxes[there, 2] - boxes[there, 0]))
            lon, lat = Transformer.from_crs(crs, 4326, always_xy=True).transform(centres[:, 0], centres[:, 1])
            loaded.append((crs, cKDTree(centres), cell, top[there], bottom[there], lon, lat))
        west = np.floor(min(part[5].min() for part in loaded) / STEP_DEG) * STEP_DEG
        south = np.floor(min(part[6].min() for part in loaded) / STEP_DEG) * STEP_DEG
        cols = int(np.ceil((max(part[5].max() for part in loaded) - west) / STEP_DEG)) + 1
        rows = int(np.ceil((max(part[6].max() for part in loaded) - south) / STEP_DEG)) + 1
        lons, lats = np.meshgrid(west + np.arange(cols) * STEP_DEG, south + np.arange(rows) * STEP_DEG)
        tops, bottoms = np.full(lons.shape, np.nan), np.full(lons.shape, np.nan)
        for crs, tree, cell, top, bottom, _, _ in loaded:
            x, y = Transformer.from_crs(4326, crs, always_xy=True).transform(lons, lats)
            # In the cell or on its edge: the nearest centre no further than half its diagonal.
            distance, nearest = tree.query(np.stack([x, y], axis=-1), distance_upper_bound=0.72 * cell)
            hit = np.isfinite(distance) & np.isnan(tops)
            tops[hit], bottoms[hit] = top[nearest[hit]], bottom[nearest[hit]]
        grids = [np.where(np.isnan(grid), NONE, np.round(grid)).astype("<i2") for grid in (tops, bottoms)]
        (folder / f"{id_}.bin").write_bytes(b"".join(grid.tobytes() for grid in grids))
        index.append({"id": id_, "name": name, "west": round(west, 2), "south": round(south, 2), "stepDeg": STEP_DEG, "cols": cols, "rows": rows})
        thick = tops - bottoms
        print(f"{name}: {cols}x{rows}, {np.isfinite(tops).sum()} cells, top {np.nanmin(tops):.0f} to {np.nanmax(tops):.0f} m, median {np.nanmedian(thick):.0f} m thick")
    (folder / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
