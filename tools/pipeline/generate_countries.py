#!/usr/bin/env python3
"""
Content pipeline for Transparent Earth: the countries, as a political map.

Writes
    app/public/geo/countries.png   4096x2048 RGB (see province_raster.py): R the colour class, 1 to 7;
                                   G 0 (the borders are drawn as lines, from outlines.json); B coverage.

Source
    Natural Earth 1:50m Admin 0 - Countries (public domain), naturalearthdata.com. Its MAPCOLOR7 gives
    every country one of seven colours so that no two neighbours share one, and a country the same colour
    as its territories. Natural Earth draws de facto boundaries: who controls the land, not who claims it.

Usage (needs numpy, scipy, pillow: tools/pipeline/.cache/venv):
    python3 tools/pipeline/generate_countries.py

The download is cached in tools/pipeline/.cache/.
"""

import json

import province_raster
from fetch_cache import cached_fetch
from generate_geo import NATURAL_EARTH_BASE, OUTPUT_DIR
from province_raster import Ring, bake, save_png, signed_area

DATASET = "ne_50m_admin_0_countries"
COLORS = 7
# Twice the provinces' size: from a few hundred kilometres up a 20 km step shows beside the border drawn over it.
WIDTH, HEIGHT = 4096, 2048


def polygons(geometry: dict) -> list[list[Ring]]:
    """The polygons of a GeoJSON geometry, outer ring clockwise and holes the other way, as shapefiles have them."""
    parts = [geometry["coordinates"]] if geometry["type"] == "Polygon" else geometry["coordinates"]
    out = []
    for part in parts:
        rings: list[Ring] = []
        for i, coordinates in enumerate(part):
            ring = [(float(point[0]), float(point[1])) for point in coordinates]
            clockwise = signed_area(ring) < 0
            rings.append(ring if clockwise == (i == 0) else ring[::-1])
        out.append(rings)
    return out


def shapes(collection: dict) -> list[tuple[list[Ring], int]]:
    """Every polygon with its country's colour class, the largest first so an enclave lies over what surrounds it."""
    items = []
    for feature in collection["features"]:
        color = int(feature["properties"]["MAPCOLOR7"])
        assert 1 <= color <= COLORS, f"{feature['properties']['NAME']}: colour {color}"
        items += [(rings, color) for rings in polygons(feature["geometry"])]
    return sorted(items, key=lambda item: -abs(signed_area(item[0][0])))


def main() -> None:
    path = cached_fetch(f"{NATURAL_EARTH_BASE}/{DATASET}.geojson", f"{DATASET}.geojson")
    collection = json.loads(path.read_text(encoding="utf-8"))
    province_raster.WIDTH, province_raster.HEIGHT = WIDTH, HEIGHT
    save_png(bake(shapes(collection), outlines=False), OUTPUT_DIR / "countries.png")
    print(f"countries: {len(collection['features'])} countries and territories, {(OUTPUT_DIR / 'countries.png').stat().st_size / 1024:.0f} KiB")


if __name__ == "__main__":
    main()
