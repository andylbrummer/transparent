#!/usr/bin/env python3
"""
Content pipeline for Transparent Earth: the wells under the Bullwinkle platform (Green Canyon 65, Gulf of Mexico), for the
landing page's platform chapter (app/site/scene/platform).

Writes
    app/site/public/scene/platform.json         the platform's place and depth of water, every bore with a survey, and the bowl the
                                                J sands lie in: see `main` and `sand_bowl`.
    app/site/public/scene/platform-floor.bin    the sea floor for 16 km each way round it: see `sea_floor`.

The paths are the operators' own directional surveys, as filed: one point a station, joined by straight lines. A bore that was
drilled out of the side of an older one is kept from where it leaves it. Points a straight line passes within 0.3 m of are left out.

The bowl is a MODEL: the round bowl that passes closest to the depths at which the wells reported the top of the J1 or J2 sand.

Sources (all United States government works, public domain), Bureau of Safety and Environmental Enforcement, data.bsee.gov:
    Directional surveys: Well/Files/dsptsdelimit.zip
    Boreholes (names, dates, height of the drill floor, water depth): Well/Files/BoreholeRawData.zip
    Platform structures (place, water depth, year set): Platform/Files/PlatStrucRawData.zip
    Casing set in the wells, weekly activity reports: Well/Files/eWellWARRawData.zip
    Intervals reported to bear oil or gas, and the tops of the sands, end of operations reports: Well/Files/eWellEORRawData.zip
and the National Oceanic and Atmospheric Administration, National Centers for Environmental Information:
    Depth of the sea floor: DEM Global Mosaic, gis.ngdc.noaa.gov (image service DEM_mosaics/DEM_global_mosaic)

Usage:
    python3 tools/pipeline/generate_landing_platform.py
"""

import csv
import gzip
import io
import json
import math
import re
import zipfile
from collections import defaultdict
from datetime import datetime
from pathlib import Path

import numpy as np
from PIL import Image

from fetch_cache import cached_fetch
from generate_landing_scenes import zigzag_delta

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "app/site/public/scene/platform.json"
FLOOR_OUTPUT = OUTPUT.with_name("platform-floor.bin")
MOSAIC_URL = "https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_global_mosaic/ImageServer/exportImage"
BASE_URL = "https://www.data.bsee.gov/"
FT = 0.3048

COMPLEX_ID = "23552"  # Bullwinkle's own number in the structures file
SLOT_REACH_M = 40  # a well starts under the platform if its slot is this near the platform's position
STRAIGHT_M = 0.3
SAME_PATH_M = 3
FLOOR_HALF_M = 16000
FLOOR_SIDE = 401  # points a side, 80 m apart
FLOOR_UNIT_M = 0.5
FLOOR_FINER = 2  # the depths are read this many times closer together and averaged
J_TOP = re.compile(r"(Upper )?J-?[12]\b")


def archive(path: str) -> zipfile.ZipFile:
    return zipfile.ZipFile(cached_fetch(BASE_URL + path, "bsee/" + path.rsplit("/", 1)[1], timeout=900))


def rows(source: zipfile.ZipFile, table: str):
    name = next(n for n in source.namelist() if n.endswith(f"/{table}.txt"))
    return csv.DictReader(io.TextIOWrapper(source.open(name), "latin-1"))


def thin(points: list[tuple], tolerance: float) -> list[tuple]:
    """Douglas-Peucker on (md, x, y, z) points."""
    keep = {0, len(points) - 1}
    spans = [(0, len(points) - 1)]
    while spans:
        a, b = spans.pop()
        if b - a < 2:
            continue
        p, q = points[a][1:], points[b][1:]
        d = [j - i for i, j in zip(p, q)]
        length2 = sum(c * c for c in d) or 1e-9
        worst, at = 0.0, a
        for i in range(a + 1, b):
            o = [c - e for c, e in zip(points[i][1:], p)]
            s = max(0.0, min(1.0, sum(c * e for c, e in zip(o, d)) / length2))
            off = math.dist(o, [s * c for c in d])
            if off > worst:
                worst, at = off, i
        if worst > tolerance:
            keep.add(at)
            spans += [(a, at), (at, b)]
    return [points[i] for i in sorted(keep)]


def at_md(points: list[tuple], md: float) -> tuple | None:
    for p, q in zip(points, points[1:]):
        if p[0] <= md <= q[0] and q[0] > p[0]:
            s = (md - p[0]) / (q[0] - p[0])
            return tuple(a + (b - a) * s for a, b in zip(p[1:], q[1:]))
    return None


def leaves(points: list[tuple], older: list[list[tuple]]) -> int:
    """The index of the last station `points` shares with a bore drilled before it from the same slot."""
    first = 0
    for path in older:
        i = 0
        while i < len(points) and (there := at_md(path, points[i][0])) and math.dist(there, points[i][1:]) < SAME_PATH_M:
            i += 1
        first = max(first, i - 1)
    return first


def to_wgs84(lat: float, lon: float) -> tuple[float, float]:
    """A NAD 27 position of the lower 48 states and the Gulf in WGS 84, by the three-parameter shift of NIMA TR8350.2: good to about 10 m."""
    a, e2 = 6378206.4, 0.00676866
    phi, lam = math.radians(lat), math.radians(lon)
    n = a / math.sqrt(1 - e2 * math.sin(phi) ** 2)
    x, y, z = n * math.cos(phi) * math.cos(lam) - 8, n * math.cos(phi) * math.sin(lam) + 160, n * (1 - e2) * math.sin(phi) + 176
    e2 = 0.00669438
    phi = math.atan2(z, math.hypot(x, y) * (1 - e2))
    for _ in range(5):
        phi = math.atan2(z + e2 * 6378137 / math.sqrt(1 - e2 * math.sin(phi) ** 2) * math.sin(phi), math.hypot(x, y))
    return math.degrees(phi), math.degrees(math.atan2(y, x))


def sea_floor(lat: float, lon: float, m_east: float, m_north: float, water_m: float) -> None:
    """
    The sea floor round the platform: FLOOR_SIDE points a side, the north row first, in units of FLOOR_UNIT_M up of the sea, coded by
    `zigzag_delta`, one gzip stream. The whole of it is moved up or down to lie at the platform's own recorded depth where that stands.
    """
    lat, lon = to_wgs84(lat, lon)
    size = FLOOR_SIDE * FLOOR_FINER
    half = FLOOR_HALF_M + FLOOR_HALF_M / (FLOOR_SIDE - 1)  # to the outer edges of the outermost points
    box = f"{lon - half / m_east:.7f},{lat - half / m_north:.7f},{lon + half / m_east:.7f},{lat + half / m_north:.7f}"
    query = f"?bbox={box}&bboxSR=4326&imageSR=4326&size={size},{size}&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image"
    up = np.asarray(Image.open(cached_fetch(MOSAIC_URL + query, f"bullwinkle-floor-{FLOOR_HALF_M}-{size}.tif")), dtype=float)
    if up.shape != (size, size) or not (-2000 < up.min() and up.max() < 0):
        raise ValueError(f"not the sea floor: {up.shape}, {up.min()} to {up.max()} m")
    up = up.reshape(FLOOR_SIDE, FLOOR_FINER, FLOOR_SIDE, FLOOR_FINER).mean(axis=(1, 3))
    here = up[FLOOR_SIDE // 2, FLOOR_SIDE // 2]
    print(f"sea floor: {up.min():.0f} to {up.max():.0f} m, {here:.1f} m at the platform, moved by {-water_m - here:+.1f} m")
    coded = zigzag_delta(np.round((up - here - water_m) / FLOOR_UNIT_M).astype(np.int64).ravel())
    FLOOR_OUTPUT.write_bytes(gzip.compress(coded, 9, mtime=0))
    print(f"{FLOOR_OUTPUT.relative_to(ROOT)}: {FLOOR_OUTPUT.stat().st_size / 1000:.0f} kB")


def sand_bowl(tops: dict[str, tuple]) -> dict:
    """
    The round bowl up = a + b east + c north + d (east^2 + north^2), km, nearest to the tops of the sand in the wells (least squares),
    and how far off it they are. Four numbers for a dozen wells: a freer surface follows them closer and says less about the ground between them.
    """
    names = sorted(tops)
    at = np.array([tops[k] for k in names]) / 1000
    terms = np.column_stack([np.ones(len(at)), at[:, 0], at[:, 1], (at[:, :2] ** 2).sum(axis=1)])
    shape = np.linalg.lstsq(terms, at[:, 2], rcond=None)[0]
    off = (at[:, 2] - terms @ shape) * 1000
    left_out = [(at[i, 2] - terms[i] @ np.linalg.lstsq(np.delete(terms, i, 0), np.delete(at[:, 2], i), rcond=None)[0]) * 1000 for i in range(len(at))]
    for name, p, o, l in zip(names, at, off, left_out):
        print(f"  {name}: top of J1 or J2 {p[2] * 1000:.0f} m, {p[0]:+.2f} km east {p[1]:+.2f} north, {o:+.0f} m from the bowl, {l:+.0f} if it is left out")
    if shape[3] <= 0:
        raise ValueError("the sand tops no longer make a bowl")
    print(f"bowl: {len(at)} wells, rms {np.sqrt((off**2).mean()):.0f} m, worst {abs(off).max():.0f} m, lowest at {-shape[1] / 2 / shape[3]:.1f} km east {-shape[2] / 2 / shape[3]:.1f} north")
    return {"shape": [round(float(v), 5) for v in shape], "tops": [round(float(v) * 10000) for p in at for v in p], "rmsM": round(float(np.sqrt((off**2).mean())))}


def main() -> None:
    structure = next(r for r in rows(archive("Platform/Files/PlatStrucRawData.zip"), "mv_platstruc_structures") if r["COMPLEX_ID_NUM"].strip() == COMPLEX_ID)
    lat, lon, water_ft = float(structure["LATITUDE"]), float(structure["LONGITUDE"]), float(structure["WATER_DEPTH"])
    # Metres in a degree of latitude and of longitude here, on the Clarke 1866 ellipsoid of the file's NAD 27 positions.
    a, e2 = 6378206.4, 0.00676866
    s2 = math.sin(math.radians(lat)) ** 2
    m_north = math.pi / 180 * a * (1 - e2) / (1 - e2 * s2) ** 1.5
    m_east = math.pi / 180 * a * math.cos(math.radians(lat)) / math.sqrt(1 - e2 * s2)

    bores = {}
    for r in rows(archive("Well/Files/BoreholeRawData.zip"), "mv_boreholes_all"):
        try:
            east, north = (float(r["SURF_LONGITUDE"]) - lon) * m_east, (float(r["SURF_LATITUDE"]) - lat) * m_north
        except ValueError:
            continue
        if math.hypot(east, north) < SLOT_REACH_M:
            bores[r["API_WELL_NUMBER"].strip()] = r

    stations = defaultdict(list)
    with archive("Well/Files/dsptsdelimit.zip").open("dsptsdelimit.txt") as lines:
        for line in lines:
            if line[1:13].decode() in bores:
                f = [v.strip() for v in next(csv.reader([line.decode("latin-1")]))]
                stations[f[0]].append((float(f[3]), float(f[8]), float(f[11]), float(f[12])))

    reports = {r["SN_WAR"]: r["API_WELL_NUMBER"].strip() for r in rows(archive("Well/Files/eWellWARRawData.zip"), "mv_war_main") if r["API_WELL_NUMBER"].strip() in bores}
    set_at = {r["SN_WAR_CSNG_INTV_FK"]: r for r in rows(archive("Well/Files/eWellWARRawData.zip"), "mv_war_tubular_summaries_prop") if r["SN_WAR_FK"] in reports}
    casing = defaultdict(dict)
    for r in rows(archive("Well/Files/eWellWARRawData.zip"), "mv_war_tubular_summaries"):
        depths = set_at.get(r["SN_WAR_CSNG_INTV"])
        if not depths or not float(r["CASING_SIZE"] or 0) or not float(depths["CSNG_SETTING_BOTM_MD"] or 0):
            continue
        strings = casing[reports[r["SN_WAR_FK"]]]
        size, top, bottom = float(r["CASING_SIZE"]), float(depths["CSNG_SETTING_TOP_MD"] or 0), float(depths["CSNG_SETTING_BOTM_MD"])
        # The same string is in many weeks' reports, at times in two lengths: one of each size, from its highest top to its deepest foot.
        old = strings.get(size, (top, bottom))
        strings[size] = (min(old[0], top), max(old[1], bottom))

    ends = {r["SN_EOR"]: r["API_WELL_NUMBER"].strip() for r in rows(archive("Well/Files/eWellEORRawData.zip"), "mv_eor_mainquery") if r["API_WELL_NUMBER"].strip() in bores}
    bearing = defaultdict(dict)
    for r in rows(archive("Well/Files/eWellEORRawData.zip"), "mv_hcbearing_intervals"):
        if r["SN_EOR_FK"] in ends and r["TOP_MD"] and r["BOTTOM_MD"]:
            bearing[ends[r["SN_EOR_FK"]]][(float(r["TOP_MD"]), float(r["BOTTOM_MD"]))] = r["HYDROCARBON_TYPE_CD"].strip()

    # The highest place along each bore where the J1 or the J2 sand was reported, as a marker or as an interval that bore oil or gas.
    j_top = {}
    eor = archive("Well/Files/eWellEORRawData.zip")
    for table, name in (("mv_eor_geomarkers", "GEO_MARKER_NAME"), ("mv_hcbearing_intervals", "INTERVAL_NAME")):
        for r in rows(eor, table):
            if r["SN_EOR_FK"] in ends and r["TOP_MD"] and J_TOP.match(r[name].strip()):
                api = ends[r["SN_EOR_FK"]]
                j_top[api] = min(j_top.get(api, math.inf), float(r["TOP_MD"]))

    drilled, wells, sand = defaultdict(list), [], {}
    by_date = sorted((datetime.strptime(bores[k]["WELL_SPUD_DATE"], "%m/%d/%Y"), k) for k in stations)
    for spud, api in by_date:
        r = bores[api]
        floor_ft = float(r["RKB_ELEVATION"])
        path = []
        for md, tvd, p_lon, p_lat in sorted(set(stations[api])):
            if not path or md > path[-1][0] / FT + 0.5:
                path.append((md * FT, (p_lon - lon) * m_east, (p_lat - lat) * m_north, (floor_ft - tvd) * FT))
        if path[0][0] > 0:
            # Nothing was surveyed above the first station, where the hole still hangs straight: from the slot to there is one line.
            slot = ((float(r["SURF_LONGITUDE"]) - lon) * m_east, (float(r["SURF_LATITUDE"]) - lat) * m_north)
            path.insert(0, (0.0, *slot, floor_ft * FT))
        if api in j_top and (there := at_md(path, j_top[api] * FT)):
            sand[f"{api} {r['WELL_NAME'].strip()}"] = there
        start = leaves(path, drilled[api[:10]])
        drilled[api[:10]].append(path)
        if start >= len(path) - 1:
            print(f"  {api} {r['WELL_NAME'].strip()}: all of it along an older bore")
            continue
        kept = thin(path[start:], STRAIGHT_M)
        wells.append({
            "name": r["WELL_NAME"].strip() + " " + r["WELL_NAME_SUFFIX"].strip(),
            "year": spud.year,
            # Along the bore from the drill floor, east, north and up of the platform's place at sea level, decimetres, a station after another.
            "path": [round(v * 10) for p in kept for v in p],
            # Outer diameter in inches, top and foot along the bore in feet, as reported.
            "casing": [[size, *span] for size, span in sorted(casing[api].items(), reverse=True)],
            # Top and foot along the bore in feet, and O for oil, G for gas or B for both, as reported.
            "bearing": [[*span, kind] for span, kind in sorted(bearing[api].items())],
        })
        deep = min(p[3] for p in kept)
        out = max(math.hypot(p[1], p[2]) for p in kept)
        print(f"  {api} {wells[-1]['name']} {spud.year} from {kept[0][0]:.0f} m, {len(kept)} of {len(path)} points, down to {deep:.0f} m, {out:.0f} m out, floor {floor_ft:.0f} ft")

    OUTPUT.write_text(json.dumps({"lat": lat, "lon": lon, "waterFt": water_ft, "sand": sand_bowl(sand), "wells": wells}, separators=(",", ":")) + "\n")
    print(f"{OUTPUT.relative_to(ROOT)}: {len(wells)} bores, {OUTPUT.stat().st_size / 1000:.0f} kB")
    sea_floor(lat, lon, m_east, m_north, water_ft * FT)


if __name__ == "__main__":
    main()
