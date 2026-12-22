#!/usr/bin/env python3
"""
Content pipeline for Transparent Earth: the three places the landing page flies through (app/site/scene).

Writes
    app/site/public/scene/<place>.bin   one gzip stream a place: see `pack`.

Each is a flat local frame, metres east, north and up of the sea level under its centre, all to one scale: nothing is
raised. The Earth's curve is left out (it drops the edge of the widest frame by 4 km).

Sources
    Land and sea floor: Terrain Tiles on AWS (Mapzen terrarium), of SRTM, NED/3DEP, GMTED and ETOPO1 among others.
        https://registry.opendata.aws/terrain-tiles/
    City lights: NASA Black Marble 2016 (VIIRS), through GIBS. Public domain.
    Faults of southern California: SCEC Community Fault Model 7.0, preferred, 2 km meshes, BSD 3-Clause.
        https://doi.org/10.5281/zenodo.13685611 (Plesch et al. 2007)
    Sinking plates: Slab2 (Hayes et al. 2018, USGS, public domain), as baked in app/public/geo/slabs.bin.
    Earthquakes: USGS ComCat, public domain. Depths are the catalogue's own.

Usage:
    python3 -m venv tools/pipeline/.cache/venv && tools/pipeline/.cache/venv/bin/pip install numpy pillow
    tools/pipeline/.cache/venv/bin/python tools/pipeline/generate_landing_scenes.py
"""

import csv
import gzip
import io
import json
import math
import re
import struct
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

from fetch_cache import cached_fetch
from slab_file import SlabFile

ROOT = Path(__file__).resolve().parents[2]
OUTPUT_DIR = ROOT / "app/site/public/scene"
TILE_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
LIGHTS_URL = (
    "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&SRS=EPSG:4326"
    "&LAYERS=VIIRS_Black_Marble&STYLES=&FORMAT=image/png&TIME=2016-01-01&WIDTH={n}&HEIGHT={n}&BBOX={w:.5f},{s:.5f},{e:.5f},{nn:.5f}"
)
QUAKE_URL = (
    "https://earthquake.usgs.gov/fdsnws/event/1/query?format=csv&orderby=time-asc&eventtype=earthquake"
    "&minlatitude={s:.3f}&maxlatitude={n:.3f}&minlongitude={w:.3f}&maxlongitude={e:.3f}&starttime={since}&endtime=2026-12-22&minmagnitude={mag}"
)
CFM_URL = "https://zenodo.org/api/records/13685611/files/CFM7.0_release_2024.zip/content"

EARTH_RADIUS_M = 6_371_000
M_PER_DEG = math.pi * EARTH_RADIUS_M / 180
HEIGHT_UNIT_M = 4
MESH_UNIT_M = 10

# `near` and `far` are half the width of the two height grids, metres, and their points a side; `quakes` half the width earthquakes are taken from.
PLACES = {
    "los-angeles": {"lat": 34.25, "lon": -117.9, "near": (36_000, 640, 11), "far": (150_000, 420, 9), "since": "1981-01-01", "mag": 2, "quakes": 100_000, "slabs": [], "cfm": True},
    "mount-fuji": {"lat": 35.3606, "lon": 138.7274, "near": (30_000, 560, 11), "far": (240_000, 480, 8), "since": "1973-01-01", "mag": 3.5, "quakes": 210_000, "slabs": ["kur", "izu", "ryu"], "cfm": False},
    "everest": {"lat": 27.9881, "lon": 86.9250, "near": (36_000, 640, 11), "far": (220_000, 480, 8), "since": "1973-01-01", "mag": 3, "quakes": 200_000, "slabs": ["him"], "cfm": False},
}


class Frame:
    def __init__(self, lat: float, lon: float):
        self.lat, self.lon = lat, lon
        self.east = M_PER_DEG * math.cos(math.radians(lat))

    def to_local(self, lat, lon):
        return (np.asarray(lon) - self.lon) * self.east, (np.asarray(lat) - self.lat) * M_PER_DEG

    def to_geo(self, x, y):
        return self.lat + np.asarray(y) / M_PER_DEG, self.lon + np.asarray(x) / self.east


def bilinear(grid: np.ndarray, row: np.ndarray, column: np.ndarray) -> np.ndarray:
    row, column = np.clip(row, 0, grid.shape[0] - 1.001), np.clip(column, 0, grid.shape[1] - 1.001)
    r, c = row.astype(int), column.astype(int)
    fr, fc = row - r, column - c
    return (grid[r, c] * (1 - fc) + grid[r, c + 1] * fc) * (1 - fr) + (grid[r + 1, c] * (1 - fc) + grid[r + 1, c + 1] * fc) * fr


def heights(frame: Frame, half: float, points: int, zoom: int) -> np.ndarray:
    """Metres above the sea on a square grid, north row first."""
    axis = np.linspace(-half, half, points)
    x, y = np.meshgrid(axis, axis[::-1])
    lat, lon = frame.to_geo(x, y)
    size = 256 * 2**zoom
    px = (lon + 180) / 360 * size - 0.5
    py = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * size - 0.5
    x0, x1, y0, y1 = int(px.min()) // 256, int(px.max() + 1) // 256, int(py.min()) // 256, int(py.max() + 1) // 256
    tiles = [(tx, ty) for ty in range(y0, y1 + 1) for tx in range(x0, x1 + 1)]
    with ThreadPoolExecutor(8) as pool:
        paths = list(pool.map(lambda t: cached_fetch(TILE_URL.format(z=zoom, x=t[0], y=t[1]), f"terrarium/{zoom}-{t[0]}-{t[1]}.png"), tiles))
    mosaic = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256))
    for (tx, ty), path in zip(tiles, paths):
        rgb = np.asarray(Image.open(path).convert("RGB"), dtype=float)
        mosaic[(ty - y0) * 256:(ty - y0 + 1) * 256, (tx - x0) * 256:(tx - x0 + 1) * 256] = rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768
    return bilinear(mosaic, py - y0 * 256, px - x0 * 256)


def lights(frame: Frame, name: str, half: float, points: int) -> np.ndarray:
    """How brightly each point is lit at night, 0 to 255: the red of the picture, above the most it gives unlit land."""
    s, w = frame.to_geo(-half, -half)
    n, e = frame.to_geo(half, half)
    path = cached_fetch(LIGHTS_URL.format(n=points, w=float(w), s=float(s), e=float(e), nn=float(n)), f"black-marble-{name}-{points}.png")
    rgb = np.asarray(Image.open(path).convert("RGB"), dtype=float)
    return np.clip((rgb[..., 0] - 70) * 255 / 185, 0, 255).astype(np.uint8)


def blend_edge(near: np.ndarray, near_half: float, far: np.ndarray, far_half: float) -> np.ndarray:
    """The near grid brought to the far one's heights along its edge, so the two meet without a step."""
    axis = np.linspace(-near_half, near_half, near.shape[0])
    x, y = np.meshgrid(axis, axis[::-1])
    scale = (far.shape[0] - 1) / (2 * far_half)
    coarse = bilinear(far, (far_half - y) * scale, (x + far_half) * scale)
    share = np.clip((1 - np.maximum(abs(x), abs(y)) / near_half) / 0.08, 0, 1)
    return coarse + (near - coarse) * share


def quakes(frame: Frame, name: str, half: float, since: str, magnitude: float) -> np.ndarray:
    s, w = frame.to_geo(-half, -half)
    n, e = frame.to_geo(half, half)
    path = cached_fetch(QUAKE_URL.format(s=float(s), n=float(n), w=float(w), e=float(e), since=since, mag=magnitude), f"landing-quakes-{name}.csv")
    rows = [r for r in csv.DictReader(io.StringIO(path.read_text())) if r["depth"] and r["mag"]]
    assert 0 < len(rows) < 20_000, "the service cuts a list off at 20,000"
    x, y = frame.to_local([float(r["latitude"]) for r in rows], [float(r["longitude"]) for r in rows])
    year = [int(r["time"][:4]) + (int(r["time"][5:7]) - 1) / 12 + (int(r["time"][8:10]) - 1) / 365 for r in rows]
    # Columns of 16 bits: 10 m east, north and down, hundredths of a magnitude, hundredths of a year since 1970.
    return np.stack([x / 10, y / 10, np.array([float(r["depth"]) for r in rows]) * 100, np.array([float(r["mag"]) for r in rows]) * 100, (np.array(year) - 1970) * 100]).round().astype("<i2")


def utm11_nad27_to_wgs84(east: np.ndarray, north: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Zone 11 on the Clarke 1866 ellipsoid (Snyder 1987, eqs 8-17 ff.), then NAD27 to WGS84 by the three-parameter shift for the western United States (NIMA TR8350.2)."""
    a, f = 6378206.4, 1 / 294.978698214
    e2 = f * (2 - f)
    ep2 = e2 / (1 - e2)
    m = north / 0.9996
    mu = m / (a * (1 - e2 / 4 - 3 * e2**2 / 64 - 5 * e2**3 / 256))
    e1 = (1 - math.sqrt(1 - e2)) / (1 + math.sqrt(1 - e2))
    p = mu + (1.5 * e1 - 27 * e1**3 / 32) * np.sin(2 * mu) + (21 * e1**2 / 16 - 55 * e1**4 / 32) * np.sin(4 * mu) + 151 * e1**3 / 96 * np.sin(6 * mu)
    c, t = ep2 * np.cos(p) ** 2, np.tan(p) ** 2
    nu = a / np.sqrt(1 - e2 * np.sin(p) ** 2)
    rho = a * (1 - e2) / (1 - e2 * np.sin(p) ** 2) ** 1.5
    d = (east - 500_000) / (nu * 0.9996)
    lat = p - nu * np.tan(p) / rho * (d**2 / 2 - (5 + 3 * t + 10 * c - 4 * c**2 - 9 * ep2) * d**4 / 24)
    lon = math.radians(-117) + (d - (1 + 2 * t + c) * d**3 / 6 + (5 - 2 * c + 28 * t - 3 * c**2 + 8 * ep2 + 24 * t**2) * d**5 / 120) / np.cos(p)
    # Molodensky, to WGS84.
    dx, dy, dz = -8.0, 159.0, 175.0
    da, df = 6378137.0 - a, 1 / 298.257223563 - f
    sin, cos = np.sin(lat), np.cos(lat)
    dlat = (-dx * sin * np.cos(lon) - dy * sin * np.sin(lon) + dz * cos + da * nu * e2 * sin * cos / a + df * (rho / (1 - f) + nu * (1 - f)) * sin * cos) / rho
    dlon = (-dx * np.sin(lon) + dy * np.cos(lon)) / (nu * cos)
    return np.degrees(lat + dlat), np.degrees(lon + dlon)


def check_datum(archive: zipfile.ZipFile) -> None:
    """The model gives its traces in both: the conversion must land on its own answer."""
    def lines(name: str) -> np.ndarray:
        text = archive.read(f"obj/preferred/traces/gmt/CFM7.0_traces.{name}").decode()
        return np.array([[float(v) for v in line.split()[:2]] for line in text.splitlines() if re.match(r"\s*-?\d", line)])
    utm, geo = lines("utm"), lines("lonLat")
    assert len(utm) == len(geo)
    lat, lon = utm11_nad27_to_wgs84(utm[:, 0], utm[:, 1])
    south = geo[:, 1] < 36
    off = np.hypot((lat - geo[:, 1]) * M_PER_DEG, (lon - geo[:, 0]) * M_PER_DEG * np.cos(np.radians(geo[:, 1])))[south]
    print(f"  datum: off the model's own by {np.median(off):.1f} m, at most {off.max():.1f} m, over {len(off)} points")
    assert off.max() < 30


def cfm_meshes(frame: Frame, half: float) -> list[dict]:
    path = cached_fetch(CFM_URL, "cfm7.zip", timeout=900)
    meshes = []
    with zipfile.ZipFile(path) as archive:
        check_datum(archive)
        for name in sorted(archive.namelist()):
            if not re.fullmatch(r"obj/preferred/2000m/.*\.ts", name):
                continue
            text = archive.read(name).decode()
            vertices = {int(i): (float(x), float(y), float(z)) for i, x, y, z in re.findall(r"P?VRTX\s+(\d+)\s+(\S+)\s+(\S+)\s+(\S+)", text)}
            # An atom is a vertex named again.
            for i, j in re.findall(r"P?ATOM\s+(\d+)\s+(\d+)", text):
                vertices[int(i)] = vertices[int(j)]
            ids = {i: n for n, i in enumerate(vertices)}
            triangles = np.array([[ids[int(v)] for v in t] for t in re.findall(r"TRGL\s+(\d+)\s+(\d+)\s+(\d+)", text)])
            utm = np.array(list(vertices.values()))
            lat, lon = utm11_nad27_to_wgs84(utm[:, 0], utm[:, 1])
            x, y = frame.to_local(lat, lon)
            inside = (abs(x) < half) & (abs(y) < half)
            triangles = triangles[inside[triangles].all(axis=1)]
            if len(triangles) == 0:
                continue
            used, index = np.unique(triangles, return_inverse=True)
            title = name.split("/")[-1].split("-")[3].replace("_", " ")
            meshes.append({"name": title, "points": np.stack([x, y, utm[:, 2]], axis=1)[used], "triangles": index.reshape(-1, 3)})
    return meshes


def slab_meshes(frame: Frame, codes: list[str], half: float) -> list[dict]:
    slabs = SlabFile(ROOT / "app/public/geo/slabs.bin")
    meshes = []
    for code in codes:
        entry = slabs.slabs[code]
        ids, points, triangles = {}, [], []
        for (row, column), (depth, _, edge) in slabs.nodes[code].items():
            x, y = frame.to_local(entry["lat0"] + row * entry["stepDeg"], entry["lon0"] + column * entry["stepDeg"])
            if edge > 0 and abs(x) < half and abs(y) < half:
                ids[(row, column)] = len(points)
                points.append((float(x), float(y), -1000 * depth))
        for row, column in ids:
            a, b, c, d = (ids.get(k) for k in ((row, column), (row, column + 1), (row + 1, column), (row + 1, column + 1)))
            if a is not None and b is not None and d is not None:
                triangles.append((a, b, d))
            if a is not None and d is not None and c is not None:
                triangles.append((a, d, c))
        if triangles:
            meshes.append({"name": entry["name"], "points": np.array(points), "triangles": np.array(triangles)})
    return meshes


def zigzag_delta(values: np.ndarray) -> bytes:
    """16-bit differences from the one before, small ones small whatever their sign, low bytes first then high: what gzip packs best."""
    flat = values.reshape(-1).astype(np.int32)
    step = np.diff(flat, prepend=0)
    step = (step + 32768) % 65536 - 32768
    coded = ((step << 1) ^ (step >> 31)).astype("<u2").tobytes()
    return coded[0::2] + coded[1::2]


def pack(name: str, place: dict) -> bytes:
    """uint32 header length, a JSON header, then the arrays the header lists in order, each 16 bits a value but for the lights."""
    frame = Frame(place["lat"], place["lon"])
    (near_half, near_n, near_z), (far_half, far_n, far_z) = place["near"], place["far"]
    far = heights(frame, far_half, far_n, far_z)
    near = blend_edge(heights(frame, near_half, near_n, near_z), near_half, far, far_half)
    events = quakes(frame, name, place["quakes"], place["since"], place["mag"])
    meshes = cfm_meshes(frame, 90_000) if place["cfm"] else []
    meshes += slab_meshes(frame, place["slabs"], far_half * 1.5)
    lit_n = 512
    chunks: list[tuple[dict, bytes]] = []

    def add(kind: str, values: np.ndarray, **more) -> None:
        data = values.tobytes() if values.dtype == np.uint8 else zigzag_delta(values)
        chunks.append(({"kind": kind, "count": int(values.size), "bytes": len(data), **more}, data))

    add("near", (near / HEIGHT_UNIT_M).round(), side=near_n, halfM=near_half)
    add("far", (far / HEIGHT_UNIT_M).round(), side=far_n, halfM=far_half)
    add("lights", lights(frame, name, far_half, lit_n), side=lit_n, halfM=far_half)
    add("quakes", events)
    for mesh in meshes:
        add("points", (mesh["points"].T / MESH_UNIT_M).round(), name=mesh["name"])
        add("triangles", mesh["triangles"])
    header = json.dumps({"lat": place["lat"], "lon": place["lon"], "heightUnitM": HEIGHT_UNIT_M, "meshUnitM": MESH_UNIT_M, "arrays": [c[0] for c in chunks]}, separators=(",", ":")).encode()
    print(f"  land {near.min():.0f} to {near.max():.0f} m, {events.shape[1]} earthquakes, {len(meshes)} sheets, {sum(len(m['triangles']) for m in meshes)} triangles")
    return struct.pack("<I", len(header)) + header + b"".join(c[1] for c in chunks)


def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    for name, place in PLACES.items():
        print(name)
        packed = gzip.compress(pack(name, place), 9, mtime=0)
        (OUTPUT_DIR / f"{name}.bin").write_bytes(packed)
        print(f"  {len(packed) / 1000:.0f} kB")


if __name__ == "__main__":
    main()
