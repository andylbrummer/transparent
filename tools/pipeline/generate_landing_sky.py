#!/usr/bin/env python3
"""
Content pipeline for the landing page's film: the sky, from Orion to the cosmic microwave background.

Writes app/site/public/scene/sky/:
- sky.bin: stars, constellation lines and the skyline of Fuji, laid out as sky.json says.
- all-sky maps (plate carree, galactic, l = 0 in the middle and growing to the left), one file for each kind of light.
- close-ups of the sky about the Orion Nebula (tangent plane, north up, east left), each at its true place and size.
- ground.webp: the land seen from the Asagiri Highland, west of Fuji, 360 degrees of it.
- sky.json: where each picture is on the sky, and how the temperature maps are coded.

What each picture is, its source, licence and scaling: docs/data-sources/landing-sky.md.

Usage (the venv of generate_milkyway.py, about two minutes):
    tools/pipeline/.cache/venv/bin/python tools/pipeline/generate_landing_sky.py [part ...]
"""

import json
import math
import sys
from concurrent.futures import ThreadPoolExecutor

import healpy as hp
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates

from fetch_cache import cached_fetch
from generate_landing_scenes import Frame, heights
from generate_milkyway import REPO_ROOT, TILE_BITS, TILE_PX, tile_pixel_offsets
from generate_skymaps import ICRS_TO_GALACTIC, planck_smica_uk, read_healpix, sample_healpix
from sky_catalog_support import VIZIER_HOSTS

Image.MAX_IMAGE_PIXELS = None

PUBLIC = REPO_ROOT / "app" / "public" / "sky"
OUTPUT = REPO_ROOT / "app" / "site" / "public" / "scene" / "sky"
DSS_COLOR = "https://cdn.skies.esac.esa.int/DSSColor"
WMAP_V = "https://lambda.gsfc.nasa.gov/data/map/dr5/skymaps/9yr/smoothed/wmap_band_smth_imap_r9_9yr_V_v5.fits"
ESO_IMAGE = "https://cdn.eso.org/images/large/eso1723a.jpg"
HUBBLE_IMAGE = "https://cdn.esahubble.org/archives/images/large/heic0601a.jpg"

# Colour maps the app already has (generate_skymaps.py): name here, name there, width, webp quality.
COLOUR_MAPS = [
    ("radio", "radio-408", 1024, 82),
    ("hydrogen", "hi-21cm", 2048, 86),
    ("dust", "dust-100um", 2048, 86),
    ("near-infrared", "near-ir", 1024, 84),
    ("x-ray", "xray-rosat", 1024, 78),
    ("gamma", "gamma-fermi", 1024, 84),
]
# Temperatures are kept, not colours: the page raises the contrast itself. Grey 128 is no difference from the mean.
PLANCK_FULL_UK = 500.0
# The Milky Way at 61 GHz runs to tens of millikelvin, the background to a tenth of one: asinh, linear below SOFT.
WMAP_SOFT_UK = 150.0
WMAP_FULL_UK = 30000.0

# Tangent-plane pictures about the nebula: r.a., dec., width in degrees, pixels.
WIDE = (83.8, -4.0, 26.0, 1024)
SWORD = (83.8, -5.3, 4.6, 1024)
# From each picture's own astronomy metadata (AVM): centre, degrees a pixel, turn in degrees from north to east.
ESO = (83.7844027714, -5.47870026672, 5.92063931127e-05, -0.18, 16877, 13107)
HUBBLE = (83.7905320053, -5.41397796614, 2.78028143237e-05, 0.0, 18000, 18000)

# The Asagiri Highland, 15 km west-northwest of Fuji.
STAND = (35.41, 138.565)
EYE_KM = 0.03
GROUND_WIDTH = 4096
GROUND_ALTITUDES = (-6.0, 15.0)
GROUND_HEIGHT = 240


def tangent_vectors(ra0: float, dec0: float, x: np.ndarray, y: np.ndarray) -> np.ndarray:
    """ICRS unit vectors of points `x` east and `y` north, degrees in the tangent plane at (ra0, dec0)."""
    a, d = math.radians(ra0), math.radians(dec0)
    centre = np.array([math.cos(d) * math.cos(a), math.cos(d) * math.sin(a), math.sin(d)])
    east = np.array([-math.sin(a), math.cos(a), 0.0])
    north = np.array([-math.sin(d) * math.cos(a), -math.sin(d) * math.sin(a), math.cos(d)])
    v = centre + np.radians(x)[..., None] * east + np.radians(y)[..., None] * north
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def tangent_grid(ra0: float, dec0: float, width_deg: float, pixels: int) -> np.ndarray:
    side = (np.arange(pixels) + 0.5) / pixels - 0.5
    x, y = np.meshgrid(-side * width_deg, -side * width_deg)
    return tangent_vectors(ra0, dec0, x, y)


def sample_tiles(vectors: np.ndarray, order: int, tile_path) -> np.ndarray:
    """Linear-light colours of a HiPS of jpeg tiles at ICRS `vectors`, nearest pixel."""
    lookup = np.empty(TILE_PX * TILE_PX, dtype=np.int64)
    lookup[tile_pixel_offsets().ravel()] = np.arange(TILE_PX * TILE_PX)
    nside = 2 ** (order + TILE_BITS)
    index = hp.vec2pix(nside, vectors[..., 0], vectors[..., 1], vectors[..., 2], nest=True)
    tiles, pixels = index >> (2 * TILE_BITS), index & (4**TILE_BITS - 1)
    wanted = np.unique(tiles)
    with ThreadPoolExecutor(8) as pool:
        paths = dict(zip(wanted, pool.map(lambda t: tile_path(order, int(t)), wanted)))
    out = np.zeros((*index.shape, 3), dtype=np.float32)
    for tile in wanted:
        at = tiles == tile
        image = np.asarray(Image.open(paths[tile]).convert("RGB"), dtype=np.float32).reshape(-1, 3) / 255
        out[at] = image[lookup[pixels[at]]] ** 2.2
    return out


def shrink(linear: np.ndarray, factor: int) -> np.ndarray:
    h, w = linear.shape[:2]
    return linear.reshape(h // factor, factor, w // factor, factor, -1).mean(axis=(1, 3))


def save(name: str, image: Image.Image, quality: int) -> None:
    path = OUTPUT / f"{name}.webp"
    image.save(path, quality=quality, method=6)
    print(f"{path.name}: {image.size[0]}x{image.size[1]}, {path.stat().st_size / 1024:.0f} KB")


def to_image(linear: np.ndarray) -> Image.Image:
    return Image.fromarray(np.uint8(np.clip(linear, 0, 1) ** (1 / 2.2) * 255 + 0.5))


def enhanced_tile(order: int, tile: int):
    return PUBLIC / "milkyway-enhanced" / f"Norder{order}" / f"Dir{tile // 10000 * 10000}" / f"Npix{tile}.jpg"


def dss_tile(order: int, tile: int):
    path = f"Norder{order}/Dir{tile // 10000 * 10000}/Npix{tile}.jpg"
    return cached_fetch(f"{DSS_COLOR}/{path}", f"landing-sky/dss/{path}")


def galactic_grid(width: int) -> np.ndarray:
    """ICRS unit vectors of a plate carree in galactic coordinates."""
    lon = np.radians(180 - (np.arange(width) + 0.5) * 360 / width)
    lat = np.radians(90 - (np.arange(width // 2) + 0.5) * 360 / width)
    l, b = np.meshgrid(lon, lat)
    galactic = np.stack([np.cos(b) * np.cos(l), np.cos(b) * np.sin(l), np.sin(b)], axis=-1)
    return galactic @ ICRS_TO_GALACTIC


def maps() -> None:
    for name, source, width, quality in COLOUR_MAPS:
        image = Image.open(PUBLIC / "maps" / f"{source}.jpg").convert("RGB")
        save(name, image if image.width == width else image.resize((width, width // 2), Image.LANCZOS), quality)
    save("visible", to_image(shrink(sample_tiles(galactic_grid(4096), 2, enhanced_tile), 2)), 84)


def temperatures() -> dict:
    values, nest = planck_smica_uk()
    planck = sample_healpix(values, nest)
    planck -= np.nanmean(values)
    save("planck", Image.fromarray(np.uint8(np.clip(128 + 127 * planck / PLANCK_FULL_UK, 0, 255) + 0.5)), 62)
    wmap, nest = read_healpix(cached_fetch(WMAP_V, "skymaps/wmap_band_smth_imap_r9_9yr_V_v5.fits"))
    rms_planck = float(np.nanstd(values))
    # The mean of the sky away from the Milky Way is the zero: the maps do not carry one of their own.
    lon, lat = hp.pix2ang(hp.get_nside(wmap), np.arange(len(wmap)), nest=nest, lonlat=True)
    wmap = (wmap - np.nanmedian(wmap[np.abs(lat) > 30])) * 1000
    grid = sample_healpix(hp.ud_grade(wmap, 256, order_in="NESTED" if nest else "RING", order_out="NESTED" if nest else "RING"), nest)
    coded = np.arcsinh(grid / WMAP_SOFT_UK) / math.asinh(WMAP_FULL_UK / WMAP_SOFT_UK)
    image = Image.fromarray(np.uint8(np.clip(128 + 127 * coded, 0, 255) + 0.5)).resize((1024, 512), Image.BOX)
    save("microwave", image, 80)
    print(f"Planck rms {rms_planck:.0f} uK, min {np.nanmin(values):.0f}, max {np.nanmax(values):.0f}; WMAP V max {np.nanmax(wmap):.0f} uK")
    return {"planckFull": PLANCK_FULL_UK, "microwaveSoft": WMAP_SOFT_UK, "microwaveFull": WMAP_FULL_UK, "planckRms": round(rms_planck, 1)}


def stars_near() -> tuple[np.ndarray, np.ndarray]:
    """ICRS places and magnitudes of the Tycho-2 stars about the nebula, to check the pictures' own astrometry by."""
    query = "/viz-bin/asu-tsv?-source=I/259/tyc2&-c=83.8%20-5.4&-c.bd=2x2&-out=RAmdeg,DEmdeg,VTmag&-out.max=unlimited"
    text = cached_fetch([host + query for host in VIZIER_HOSTS], "landing-sky/tycho2.tsv").read_text()
    rows = [line.split("\t") for line in text.splitlines() if line and not line.startswith("#")][3:]
    found = np.array([[float(v) for v in row] for row in rows if len(row) == 3 and all(v.strip() for v in row)])
    return found[:, :2], found[:, 2]


def check_astrometry(name: str, picture: Image.Image, spec: tuple) -> None:
    """How far the brightest spot by each Tycho star lies from where the picture's metadata puts the star, arc seconds."""
    ra0, dec0, scale, turn, width, height = spec
    places, magnitudes = stars_near()
    factor = 4
    grey = np.asarray(picture.convert("L").resize((width // factor, height // factor), Image.BOX), dtype=np.float32)
    a, d = np.radians(places[:, 0] - ra0), np.radians(places[:, 1])
    d0 = math.radians(dec0)
    depth = np.sin(d0) * np.sin(d) + np.cos(d0) * np.cos(d) * np.cos(a)
    east = np.degrees(np.cos(d) * np.sin(a) / depth)
    north = np.degrees((np.cos(d0) * np.sin(d) - np.sin(d0) * np.cos(d) * np.cos(a)) / depth)
    t = math.radians(turn)
    for label, s in (("as given", t), ("turned the other way", -t)):
        column = (width / 2 - (east * math.cos(s) - north * math.sin(s)) / scale) / factor
        row = (height / 2 - (north * math.cos(s) + east * math.sin(s)) / scale) / factor
        reach = int(12 / 3600 / scale / factor)
        off = []
        for x, y, m in zip(column, row, magnitudes):
            if not (reach < x < grey.shape[1] - reach - 1 and reach < y < grey.shape[0] - reach - 1 and 7 < m < 11.5):
                continue
            box = grey[int(y) - reach : int(y) + reach + 1, int(x) - reach : int(x) + reach + 1]
            weight = np.clip(box - np.percentile(box, 90), 0, None)
            if weight.sum() == 0 or box.max() < np.median(box) + 60:
                continue
            j, i = np.indices(box.shape)
            off.append(((i * weight).sum() / weight.sum() - reach + int(x) + 0.5 - x, (j * weight).sum() / weight.sum() - reach + int(y) + 0.5 - y))
        if off:
            miss = np.array(off) * factor * scale * 3600
            size = np.median(np.hypot(miss[:, 0], miss[:, 1]))
            print(f"{name} {label}: {len(off)} Tycho-2 stars, median miss {size:.1f}\", median shift {np.median(miss, axis=0).round(1)}")


def closeups() -> dict:
    ra, dec, width, pixels = WIDE
    save("orion-wide", to_image(shrink(sample_tiles(tangent_grid(ra, dec, width, pixels * 2), 2, enhanced_tile), 2)), 90)
    out = {"orion-wide": {"ra": ra, "dec": dec, "width": width, "height": width}}
    ra, dec, width, pixels = SWORD
    save("orion-sword", to_image(shrink(sample_tiles(tangent_grid(ra, dec, width, pixels * 2), 6, dss_tile), 2)), 78)
    out["orion-sword"] = {"ra": ra, "dec": dec, "width": width, "height": width}
    for name, url, spec, wide, quality in (
        ("orion-nebula", ESO_IMAGE, ESO, 1440, 88),
        ("orion-heart", HUBBLE_IMAGE, HUBBLE, 1536, 88),
    ):
        picture = Image.open(cached_fetch(url, f"landing-sky/{url.rsplit('/', 1)[1]}")).convert("RGB")
        check_astrometry(name, picture, spec)
        ra, dec, scale, turn, w, h = spec
        small = picture.resize((wide, round(wide * h / w)), Image.LANCZOS)
        save(name, small, quality)
        out[name] = {"ra": ra, "dec": dec, "width": w * scale, "height": h * scale, "turn": turn}
    return out


def ground() -> tuple[np.ndarray, dict]:
    """The skyline's height for each azimuth, and the land's tone below it, drawn as starlight on rock and snow."""
    frame = Frame(*STAND)
    near_half, far_half = 26.0, 130.0
    near, far = heights(frame, near_half * 1000, 1601, 12) / 1000, heights(frame, far_half * 1000, 1601, 9) / 1000

    def height_at(x: np.ndarray, y: np.ndarray) -> np.ndarray:
        """`x` east and `y` north, km; rows run from the north."""
        def look(grid: np.ndarray, half: float) -> np.ndarray:
            step = 2 * half / (grid.shape[0] - 1)
            return map_coordinates(grid, [(half - y) / step, (x + half) / step], order=1, mode="nearest")
        blend = np.clip((np.maximum(np.abs(x), np.abs(y)) - 22) / 3, 0, 1)
        return look(near, near_half) * (1 - blend) + look(far, far_half) * blend

    azimuth = np.radians((np.arange(GROUND_WIDTH) + 0.5) * 360 / GROUND_WIDTH)
    distance = np.geomspace(0.15, 125, 1400)
    x, y = distance[:, None] * np.sin(azimuth), distance[:, None] * np.cos(azimuth)
    land = np.maximum(height_at(x, y), 0)
    eye = float(height_at(np.zeros(1), np.zeros(1))[0]) + EYE_KM
    print(f"standing at {(eye - EYE_KM) * 1000:.0f} m")
    # The Earth's curve, less the bending of light along it (a seventh of the curve).
    angle = np.degrees(np.arctan((land - eye - distance[:, None] ** 2 * (1 - 1 / 7) / (2 * 6371)) / distance[:, None]))
    highest = np.maximum.accumulate(angle, axis=0)
    skyline = highest[-1]
    peak = int(np.argmax(skyline))
    print(f"highest at azimuth {np.degrees(azimuth[peak]):.1f}, {skyline[peak]:.2f} degrees up, {distance[np.argmax(angle[:, peak])]:.1f} km off")
    e = 0.06
    slope_x = (height_at(x + e, y) - height_at(x - e, y)) / (2 * e)
    slope_y = (height_at(x, y + e) - height_at(x, y - e)) / (2 * e)
    # Lit evenly by the sky, a little more from the south-west, over the shoulder.
    facing = (0.75 + 0.5 * (slope_x * 0.5 + slope_y * 0.5)) / np.sqrt(1 + slope_x**2 + slope_y**2)
    snow = np.clip((land - 2.3 - 0.25 * np.sin(8 * azimuth)) / 0.5, 0, 1)
    haze = 1 - np.exp(-distance[:, None] / 45)
    tone = np.clip(facing, 0.1, 1.4) * (0.1 + 0.62 * snow) * (1 - haze) + 0.22 * haze
    rows = GROUND_ALTITUDES[1] - (np.arange(GROUND_HEIGHT) + 0.5) * (GROUND_ALTITUDES[1] - GROUND_ALTITUDES[0]) / GROUND_HEIGHT
    picture = np.empty((GROUND_HEIGHT, GROUND_WIDTH))
    for column in range(GROUND_WIDTH):
        first = np.searchsorted(highest[:, column], np.minimum(rows, skyline[column] - 1e-6))
        picture[:, column] = tone[np.clip(first, 0, len(distance) - 1), column]
    save("ground", Image.fromarray(np.uint8(np.clip(picture, 0, 1) ** (1 / 2.2) * 255)), 70)
    return skyline, {"lat": STAND[0], "lon": STAND[1], "low": GROUND_ALTITUDES[0], "high": GROUND_ALTITUDES[1]}


def points() -> dict:
    """sky.bin: little-endian columns, one after the other."""
    stars = json.loads((PUBLIC / "stars.json").read_text())
    count = sum(1 for m in stars["mag"] if m <= 650)
    ra = np.array(stars["ra"][:count]) / stars["quantumPerDegree"]
    dec = np.array(stars["dec"][:count]) / stars["quantumPerDegree"]
    bv = np.array(stars["bv"][:count], dtype=float)
    bv[bv == -999] = 60
    figures = json.loads((PUBLIC / "constellations.json").read_text())
    quantum = figures["quantumPerDegree"]
    segments, orion = [], 0
    for figure in sorted(figures["figures"], key=lambda f: f["id"] != "Ori"):
        for line in figure["lines"]:
            pairs = np.array(line, dtype=float).reshape(-1, 2) / quantum
            segments += [np.concatenate(ends) for ends in zip(pairs[:-1], pairs[1:])]
        if figure["id"] == "Ori":
            orion = len(segments)
    lines = np.array(segments)
    skyline, land = ground()
    columns = [
        ("starRa", np.round((ra % 360) / 360 * 65536).astype(np.int64) % 65536, "<u2"),
        ("starDec", np.round(dec / 90 * 32767), "<i2"),
        ("starMag", np.round(np.array(stars["mag"][:count])), "<i2"),
        ("lineRa", np.round((lines[:, [0, 2]].ravel() % 360) / 360 * 65536).astype(np.int64) % 65536, "<u2"),
        ("lineDec", np.round(lines[:, [1, 3]].ravel() / 90 * 32767), "<i2"),
        ("skyline", np.round(skyline * 1000), "<i2"),
        ("starBv", np.clip(np.round(bv / 2), -127, 127), "i1"),
    ]
    data, layout = b"", {}
    for name, values, kind in columns:
        layout[name] = [len(data), len(values)]
        data += np.asarray(values).astype(kind).tobytes()
    (OUTPUT / "sky.bin").write_bytes(data)
    print(f"sky.bin: {count} stars, {len(lines)} lines ({orion} Orion's), {len(data) / 1024:.0f} KB")
    return {"layout": layout, "orionLines": orion, "ground": land}


def main() -> None:
    parts = sys.argv[1:] or ["maps", "temperatures", "closeups", "points"]
    OUTPUT.mkdir(parents=True, exist_ok=True)
    manifest = OUTPUT / "sky.json"
    said = json.loads(manifest.read_text()) if manifest.exists() else {}
    if "maps" in parts:
        maps()
    if "temperatures" in parts:
        said["temperatures"] = temperatures()
    if "closeups" in parts:
        said["pictures"] = closeups()
    if "points" in parts:
        said.update(points())
    manifest.write_text(json.dumps(said, separators=(",", ":")))
    print(f"total {sum(f.stat().st_size for f in OUTPUT.iterdir()) / 1024:.0f} KB")


if __name__ == "__main__":
    main()
