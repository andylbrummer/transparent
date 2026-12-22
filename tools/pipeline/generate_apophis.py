#!/usr/bin/env python3
"""
Content pipeline for Transparent Earth: where the asteroid Apophis is on
13 and 14 April 2029, when it passes inside the ring of the geostationary
satellites.

Source: JPL Horizons (https://ssd.jpl.nasa.gov/horizons/), keyless but
without CORS headers, so a table is baked: geometric vectors from the
Earth's centre in the ICRF, kilometres, every STEP_MIN minutes of UT. The
general table of small bodies cannot serve here: its orbits are ellipses
round the Sun, and this close the Earth bends the path.

Output: app/public/space/apophis-2029.json

    start      first instant, ISO 8601 UTC
    stepMin    minutes between samples
    solution   JPL's orbit solution, as Horizons names it
    km         x, y, z of every sample, one after another

Usage:
    python3 tools/pipeline/generate_apophis.py

Stdlib only. The response is cached in tools/pipeline/.cache/apophis/.
"""

import json
import math
import re
import urllib.parse
from pathlib import Path

from fetch_cache import cached_fetch

REPO_ROOT = Path(__file__).resolve().parents[2]
OUTPUT = REPO_ROOT / "app" / "public" / "space" / "apophis-2029.json"
HORIZONS = "https://ssd.jpl.nasa.gov/api/horizons.api"
START, STOP, STEP_MIN = "2029-04-13T06:00", "2029-04-14T12:00", 5


def parse(text: str) -> list[tuple[float, float, float]]:
    """The positions between Horizons' $$SOE and $$EOE marks, in a plain VECTORS table."""
    body = text[text.index("$$SOE") + 5 : text.index("$$EOE")]
    number = r"=\s*([-+.\dE]+)"
    return [tuple(float(v) for v in found) for found in re.findall(rf"X {number}\s+Y {number}\s+Z {number}", body)]


def main() -> None:
    params = {
        "format": "text",
        "COMMAND": "'99942;'",
        "EPHEM_TYPE": "VECTORS",
        "CENTER": "'500@399'",
        "REF_PLANE": "FRAME",
        "REF_SYSTEM": "ICRF",
        "OUT_UNITS": "KM-S",
        "VEC_TABLE": "1",
        "TIME_TYPE": "UT",
        "START_TIME": f"'{START.replace('T', ' ')}'",
        "STOP_TIME": f"'{STOP.replace('T', ' ')}'",
        "STEP_SIZE": f"'{STEP_MIN}m'",
    }
    text = cached_fetch(f"{HORIZONS}?{urllib.parse.urlencode(params)}", "apophis/vectors-5m.txt").read_text()
    if "Apophis" not in text or "$$SOE" not in text:
        raise SystemExit(f"Horizons did not answer for Apophis:\n{text[-800:]}")
    rows = parse(text)
    if len(rows) != 30 * 60 // STEP_MIN + 1:
        raise SystemExit(f"{len(rows)} samples: not the range asked for")
    solution = re.search(r"soln ref\.\s*=\s*([^\s,]+)", text)
    data = {
        "source": "JPL Horizons (ssd.jpl.nasa.gov/horizons): geometric vectors from the Earth's centre, ICRF, km",
        "solution": solution.group(1) if solution else None,
        "start": f"{START}:00Z",
        "stepMin": STEP_MIN,
        "km": [round(v) for row in rows for v in row],
    }
    OUTPUT.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8")
    nearest = min(range(len(rows)), key=lambda i: math.hypot(*rows[i]))
    print(f"{OUTPUT.name}: {len(rows)} samples, solution {data['solution']}, nearest {math.hypot(*rows[nearest]):.0f} km at sample {nearest} ({nearest * STEP_MIN / 60 + 6:.2f} h UT)")


if __name__ == "__main__":
    main()
