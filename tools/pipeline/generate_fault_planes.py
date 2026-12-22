#!/usr/bin/env python3
"""
Content pipeline for Transparent Earth: active faults with a known dip and depth, as the sheets they are.

Writes
    app/public/geo/fault-planes.json   columns, one entry per fault; see `encode`.

Sources
    NSHM23 fault sections v3, western United States: U.S. Geological Survey, public domain.
        https://www.sciencebase.gov/catalog/item/655bebe7d34ee4b6e05cc19f
    EFSM20, the European Fault-Source Model 2020 (crustal faults): Basili et al., INGV, CC BY 4.0.
        https://doi.org/10.13127/efsm20
    GEM Global Active Faults, everywhere else: Styron and Pagani, CC BY-SA 4.0.
        https://github.com/GEMScienceTools/gem-global-active-faults

A plane needs a trace, a dip, the side it dips to and the depth it goes down to. A fault without one of them is left
out: it stays the line on the surface the app draws already. GEM gives no rule for which way along a fault its trace
runs (of those that name a side, about as many dip to the left of it as to the right), so a GEM fault that names no side is
kept only when it is all but vertical.

Usage (standard library only):
    python3 tools/pipeline/generate_fault_planes.py
"""

import json
import math
from collections import Counter

from fetch_cache import cached_fetch
from generate_geo import OUTPUT_DIR

NSHM_ITEM = "https://www.sciencebase.gov/catalog/item/655bebe7d34ee4b6e05cc19f?format=json"
EFSM_URL = (
    "https://services.seismofaults.eu/EFSM20/ows?service=WFS&version=1.1.0&request=GetFeature"
    "&typeName=EFSM20:efsm20_cf_top&outputFormat=application/json"
)
GEM_URL = "https://raw.githubusercontent.com/GEMScienceTools/gem-global-active-faults/master/geojson/gem_active_faults_harmonized.geojson"

SOURCES = ["nshm23", "efsm20", "gem"]
# Catalogues inside GEM's that the other two replace.
REPLACED_IN_GEM = {"UCERF3", "USGS Hazfaults 2014", "SHARE"}
VERTICAL_DEG = 85
QUANTUM_PER_DEGREE = 1000
SIMPLIFY_KM = 0.3
KM_PER_DEGREE = 111.195
COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"]

Point = tuple[float, float]


def azimuth_of(direction: str | None) -> float | None:
    """Degrees from north for "NW" or "315"; None for a blank, "Vertical" or two directions at once."""
    text = (direction or "").strip().upper()
    if text in COMPASS:
        return COMPASS.index(text) * 22.5
    try:
        return float(text) % 360
    except ValueError:
        return None


def flat(points: list[Point]) -> list[Point]:
    """Kilometres east and north of the first point."""
    lon0, lat0 = points[0]
    east = KM_PER_DEGREE * math.cos(math.radians(lat0))
    return [(((lon - lon0 + 540) % 360 - 180) * east, (lat - lat0) * KM_PER_DEGREE) for lon, lat in points]


def strike_of(points: list[Point]) -> float:
    """Azimuth from the first point of a trace to its last."""
    x, y = flat(points)[-1]
    return math.degrees(math.atan2(x, y)) % 360


def apart(a: float, b: float) -> float:
    return abs((a - b + 180) % 360 - 180)


def dip_azimuth(points: list[Point], side: float) -> float | None:
    """Square to the strike, on the side named. None when the side named lies along the fault, which says neither."""
    strike = strike_of(points)
    best = min((strike + 90) % 360, (strike + 270) % 360, key=lambda azimuth: apart(azimuth, side))
    return best if apart(best, side) <= 60 else None


def simplify(points: list[Point]) -> list[Point]:
    """Douglas-Peucker to SIMPLIFY_KM."""
    if len(points) < 3:
        return points
    xy = flat(points)
    (ax, ay), (bx, by) = xy[0], xy[-1]
    length2 = (bx - ax) ** 2 + (by - ay) ** 2
    worst, at = 0.0, 0
    for i, (x, y) in enumerate(xy[1:-1], 1):
        t = 0.0 if length2 == 0 else max(0.0, min(1.0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length2))
        d = math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay))
        if d > worst:
            worst, at = d, i
    if worst <= SIMPLIFY_KM:
        return [points[0], points[-1]]
    return simplify(points[: at + 1])[:-1] + simplify(points[at:])


def first_number(value: str | None) -> float | None:
    """The most likely value of GEM's "(best,low,high)"."""
    try:
        return float((value or "").strip("()").split(",")[0])
    except ValueError:
        return None


def nshm_faults(collection: dict) -> list[dict]:
    out = []
    for feature in collection["features"]:
        p = feature["properties"]
        points = [(c[0], c[1]) for line in feature["geometry"]["coordinates"] for c in line]
        side = azimuth_of(p["DipDir"])
        azimuth = dip_azimuth(points, side) if side is not None else (strike_of(points) + 90) % 360 if p["DipDeg"] >= VERTICAL_DEG else None
        out.append({"source": 0, "name": p["FaultName"], "points": points, "dip": p["DipDeg"], "azimuth": azimuth, "top": p["UpDepth"], "bottom": p["LowDepth"]})
    return out


def efsm_faults(collection: dict) -> list[dict]:
    out = []
    for feature in collection["features"]:
        p = feature["properties"]
        points = [(c[0], c[1]) for c in feature["geometry"]["coordinates"]]
        # Strikes follow the right-hand rule: the fault dips to the right of them.
        azimuth = (p["strikeavg"] + 90) % 360
        # Its faults have codes, not names; and its trace is the fault's upper edge, not where it would meet the surface.
        out.append({"source": 1, "name": "", "points": points, "dip": p["dipavg"], "azimuth": azimuth, "top": p["mindepth"], "bottom": p["maxdepth"], "edge": True})
    return out


def gem_faults(collection: dict) -> list[dict]:
    out = []
    for feature in collection["features"]:
        p = feature["properties"]
        if p.get("catalog_name") in REPLACED_IN_GEM or feature["geometry"]["type"] != "LineString":
            continue
        dip, bottom = first_number(p.get("average_dip")), first_number(p.get("lower_seis_depth"))
        if dip is None or bottom is None:
            continue
        points = [(c[0], c[1]) for c in feature["geometry"]["coordinates"]]
        side = azimuth_of(p.get("dip_dir"))
        azimuth = dip_azimuth(points, side) if side is not None else (strike_of(points) + 90) % 360 if dip >= VERTICAL_DEG else None
        out.append({"source": 2, "name": p.get("name") or "", "points": points, "dip": dip, "azimuth": azimuth, "top": first_number(p.get("upper_seis_depth")) or 0.0, "bottom": bottom})
    return out


def usable(fault: dict) -> bool:
    return fault["azimuth"] is not None and 5 <= fault["dip"] <= 90 and 0 <= fault["top"] < fault["bottom"] <= 100 and len(fault["points"]) >= 2


def encode(faults: list[dict]) -> dict:
    """
    Columns. `points` holds the vertices per fault; `lon` and `lat` run through all faults, thousandths of a degree, the
    first vertex of a fault as it is and the rest as steps from the one before. Depths are tenths of a kilometre.
    `edge`: 1 where the line given is the fault's upper edge at its top depth, 0 where it is the trace on the surface.
    """
    columns: dict = {key: [] for key in ("name", "source", "dip", "azimuth", "top10", "bottom10", "edge", "points", "lon", "lat")}
    for fault in faults:
        points = simplify(fault["points"])
        columns["name"].append(fault["name"])
        columns["source"].append(fault["source"])
        columns["dip"].append(round(fault["dip"]))
        columns["azimuth"].append(round(fault["azimuth"]) % 360)
        columns["top10"].append(round(fault["top"] * 10))
        columns["bottom10"].append(round(fault["bottom"] * 10))
        columns["edge"].append(int(fault.get("edge", False)))
        columns["points"].append(len(points))
        for axis, key in enumerate(("lon", "lat")):
            before = 0
            for point in points:
                value = round(point[axis] * QUANTUM_PER_DEGREE)
                columns[key].append(value - before)
                before = value
    return {"quantumPerDegree": QUANTUM_PER_DEGREE, "sources": SOURCES, **columns}


def nshm_url() -> str:
    item = json.loads(cached_fetch(NSHM_ITEM, "nshm23-item.json").read_text(encoding="utf-8"))
    return next(f["url"] for f in item["files"] if f["name"].endswith("FSD_v3.geojson"))


def main() -> None:
    def read(url: str, name: str) -> dict:
        return json.loads(cached_fetch(url, name).read_text(encoding="utf-8"))

    candidates = (
        nshm_faults(read(nshm_url(), "nshm23-fsd-v3.geojson"))
        + efsm_faults(read(EFSM_URL, "efsm20-crustal-top.json"))
        + gem_faults(read(GEM_URL, "gem_active_faults_harmonized.geojson"))
    )
    faults = [fault for fault in candidates if usable(fault)]
    kept, given = Counter(f["source"] for f in faults), Counter(f["source"] for f in candidates)
    for source, name in enumerate(SOURCES):
        print(f"{name}: {kept[source]} planes of {given[source]} faults with a dip and a depth")
    path = OUTPUT_DIR / "fault-planes.json"
    path.write_text(json.dumps(encode(faults), ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{path.name}: {len(faults)} faults, {path.stat().st_size / 1024:.0f} KiB")


if __name__ == "__main__":
    main()
