#!/usr/bin/env python3
"""
Content pipeline for Transparent Earth: how fast P and S waves travel at each depth.

    app/public/geo/ak135-profile.json

The "Seismic waves" layer's cutaway colours its fronts by how fast they are going where they are, and says the
numbers: P at 5.8 km/s in the crust, 13.7 km/s at the bottom of the mantle, 8.0 km/s in the liquid outer core and
11.0 km/s in the solid inner core. They come from the same model the rays are traced in, so the colours and the rays
agree.

    ak135 (Kennett, Engdahl & Buland 1995, Geophys. J. Int. 122, 108-124), the velocity table that ships with ObsPy's
    TauP (obspy/taup/data/ak135.tvel; ObsPy is LGPL-3.0 and is used here, offline, only). A boundary is two rows at
    one depth: the speed above it, then below.

    python tools/pipeline/generate_ak135_profile.py
"""

import json
from pathlib import Path

import obspy.taup

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "app" / "public" / "geo" / "ak135-profile.json"
TVEL = Path(obspy.taup.__file__).parent / "data" / "ak135.tvel"


def main() -> None:
    rows = [line.split() for line in TVEL.read_text().splitlines()[2:] if line.strip()]
    depth = [float(r[0]) for r in rows]
    vp = [float(r[1]) for r in rows]
    vs = [float(r[2]) for r in rows]
    assert depth == sorted(depth) and depth[0] == 0 and abs(depth[-1] - 6371) < 1e-6, "ak135.tvel is not what it was"
    profile = {
        "model": "ak135",
        "source": "ak135 (Kennett, Engdahl & Buland 1995, Geophys. J. Int. 122, 108-124), the table in ObsPy's TauP (ak135.tvel)",
        "earthRadiusKm": 6371.0,
        "note": "a boundary is two rows at one depth: the speed above it, then below",
        "depthKm": depth,
        "vpKmS": vp,
        "vsKmS": vs,
    }
    OUT.write_text(json.dumps(profile, separators=(",", ":")) + "\n")
    print(f"{len(depth)} rows -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
