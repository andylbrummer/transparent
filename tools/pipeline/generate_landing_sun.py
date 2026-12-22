#!/usr/bin/env python3
"""
Content pipeline for Transparent Earth: the pictures behind the Sun's chapter
of the landing page. Writes app/site/public/scene/sun/:

    disc.jpg        the Sun in extreme ultraviolet, 9 May 2024 09:17 UT (SDO/AIA 171)
    surface.jpg     the same Sun in white light, 09:15 UT (SDO/HMI)
    spots.jpg       the great sunspot group AR 13664 out of the full-size HMI picture
    corona-N.jpg    the corona from the edge of the Sun to 30 radii out, unrolled:
                    left to right once round from the west limb, top to bottom outward by
                    the logarithm of the distance. Six moments of the flare's cloud,
                    SOHO/LASCO C2 and C3, joined to the AIA picture
    earth.jpg       Blue Marble, 1024 px, from the app's own copy
    stars.bin       the brightest stars of the app's catalogue, int16 x y z (Earth to
                    Sun, dusk, ecliptic north, on that day) and magnitude in hundredths

Between 1.2 and 2.45 radii no telescope here looks: what is there is blended
from the edges of both, and docs/data-sources/landing-sun.md says so.

Raw files stay in tools/pipeline/.cache/landing-sun/. Needs numpy and pillow.

Usage: python3 tools/pipeline/generate_landing_sun.py
"""

import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

from fetch_cache import cached_fetch

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "app/site/public/scene/sun"
SDO = "https://sdo.gsfc.nasa.gov/assets/img/browse/2024/05/09/"
SOHO = "https://soho.nascom.nasa.gov/data/REPROCESSING/Completed/2024/"

# The Sun's radius from the Earth that day: 959.63" at 1 AU, and it was 1.0096 AU away.
SUN_ARCSEC = 959.63 / 1.0096
AIA_RADIUS_PX = SUN_ARCSEC / 0.6
HMI_RADIUS_PX = SUN_ARCSEC / 0.504
# SOHO stands 1% nearer the Sun.
C2_RADIUS_PX = SUN_ARCSEC / 0.99 / 11.9
C3_RADIUS_PX = SUN_ARCSEC / 0.99 / 56.29
# The Sun's centre in the 1024 px frames, from the circle drawn there.
C2_CENTRE = (512.0, 518.2)
C3_CENTRE = (517.5, 493.0)

# Pairs taken within six minutes of each other. The flare peaked at 09:13.
PAIRS = [("0912", "0918"), ("0936", "0942"), ("1000", "1006"), ("1024", "1030"), ("1048", "1054"), ("1112", "1118")]
# How many times stronger what has changed since the first pair is drawn: the cloud is faint beside the standing corona.
CLOUD_GAIN = 2.4
OUTER = 30.0
POLAR = (1536, 512)

# Where the spots are cut out of the 4096 px picture: left, top, right, bottom. app/site/scene/sun/star.ts has them too.
SPOTS = (2380, 2160, 3404, 2928)


def sdo(name: str) -> Image.Image:
    return Image.open(cached_fetch(SDO + name + ".jpg", f"landing-sun/{name}.jpg")).convert("RGB")


def table(image: Image.Image) -> np.ndarray:
    """The brightness a LASCO colour table encodes, 0 to 1: the mean of its channels (app/src/layers/sun/products.ts)."""
    return np.asarray(image.filter(ImageFilter.MedianFilter(5))).astype(np.float32).mean(axis=2) / 255


def sample(image: np.ndarray, x: np.ndarray, y: np.ndarray) -> np.ndarray:
    x = np.clip(x, 0, image.shape[1] - 1.001)
    y = np.clip(y, 0, image.shape[0] - 1.001)
    i, j = x.astype(int), y.astype(int)
    u, v = x - i, y - j
    return (image[j, i] * (1 - u) + image[j, i + 1] * u) * (1 - v) + (image[j + 1, i] * (1 - u) + image[j + 1, i + 1] * u) * v


def smooth(a: float, b: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def unit(ra: float, dec: float) -> np.ndarray:
    return np.array([math.cos(dec) * math.cos(ra), math.cos(dec) * math.sin(ra), math.sin(dec)])


# 9 May 2024, 09:15 UT: the Sun's ecliptic longitude, degrees (Meeus, low accuracy, good to 0.01).
def sun_longitude() -> float:
    d = 2460439.885 - 2451545.0
    g = math.radians(357.529 + 0.98560028 * d)
    return (280.459 + 0.98564736 * d + 1.915 * math.sin(g) + 0.020 * math.sin(2 * g)) % 360


def axes() -> np.ndarray:
    """Rows: to the Sun, to dusk (east on the sky for someone facing the Sun), ecliptic north; in ICRS."""
    e = math.radians(23.4393)
    lon = math.radians(sun_longitude())
    x = np.array([math.cos(lon), math.sin(lon) * math.cos(e), math.sin(lon) * math.sin(e)])
    z = np.array([0, -math.sin(e), math.cos(e)])
    return np.stack([x, np.cross(z, x), z])


def solar_north_from_ecliptic() -> float:
    """How far the Sun's own north leans from the ecliptic's as seen from the Earth, radians, positive toward the east (left)."""
    _, y, z = axes()
    pole = unit(math.radians(286.13), math.radians(63.87))
    # y, dusk, is east on the sky when one faces the Sun.
    return math.atan2(pole @ y, pole @ z)


def bake_corona(aia: Image.Image) -> None:
    width, height = POLAR
    theta = (np.arange(width) + 0.5) / width * 2 * math.pi
    r = np.exp((np.arange(height) + 0.5) / height * math.log(OUTER))[:, None]
    lean = solar_north_from_ecliptic()
    print(f"solar north is {math.degrees(lean):.1f} deg east of ecliptic north")

    grey = np.asarray(aia.resize((2048, 2048), Image.LANCZOS)).astype(np.float32).mean(axis=2) / 255

    def ring(image: np.ndarray, centre: tuple, scale: float, radius: np.ndarray, turn: float) -> np.ndarray:
        a = theta[None, :] + turn
        return sample(image, centre[0] + radius * scale * np.cos(a), centre[1] - radius * scale * np.sin(a))

    def frame(name: str, clock: str) -> np.ndarray:
        file = f"20240509_{clock}_{name}_1024.jpg"
        return table(Image.open(cached_fetch(f"{SOHO}{name}/20240509/{file}", f"landing-sun/{file}")).convert("RGB"))

    # The Sun's north is `lean` round to the left of LASCO's up.
    def polar(pair: tuple) -> tuple:
        inner = ring(frame("c2", pair[0]), C2_CENTRE, C2_RADIUS_PX, np.clip(r, 2.45, 5.7), lean)
        outer = ring(frame("c3", pair[1]), C3_CENTRE, C3_RADIUS_PX, np.clip(r, 4.8, 27.0), lean)
        return inner, outer

    def round_the_sun(row: np.ndarray, px: float) -> np.ndarray:
        """A row blurred along the angle, which has no ends."""
        k = np.exp(-0.5 * (np.arange(-40, 41) / px) ** 2)
        return np.convolve(np.concatenate([row[-40:], row, row[:40]]), k / k.sum(), "valid")

    first = polar(PAIRS[0])
    # What each telescope sees at each distance, dark to bright, in the first pair: the corona falls off a thousandfold,
    # so every ring is stretched by its own range and a gentler fall put back.
    ranges = [np.percentile(a, (4, 97), axis=1)[:, :, None] for a in first]
    limb = ring(grey, (1023.5, 1023.5), AIA_RADIUS_PX / 2, np.clip(r, 1.0, 1.2), 0)
    edge = int(np.searchsorted(r[:, 0], 1.2))
    inside = int(np.searchsorted(r[:, 0], 2.45))
    for k, pair in enumerate(PAIRS):
        now = polar(pair)
        c2, c3 = (np.clip((a + CLOUD_GAIN * (b - a) - low) / np.maximum(high - low, 0.03), 0, 4) for a, b, (low, high) in zip(first, now, ranges))
        # The brightest of the cloud is bent under white, not cut off at it.
        c2, c3 = (1.7 * a / (1 + 0.7 * a) for a in (c2, c3))
        meet = smooth(4.6, 5.7, r)
        sky = (c2 * (1 - meet) + c3 * meet) * (r / 2.45) ** -0.75 * (1 - smooth(18, 27, r)) * 0.62
        filled = round_the_sun(sky[inside + 6:inside + 40].mean(axis=0), 14.0) * np.minimum(1, r / 2.45) ** 1.6
        # The telescope's own picture comes in over the filling by degrees, so that its edge is not a ring.
        sky = filled * (1 - smooth(2.47, 3.3, r)) + sky * smooth(2.47, 3.3, r)
        near = limb.copy()
        near[edge:] = round_the_sun(limb[edge], 7.0)
        near = near * np.exp(-(np.maximum(r, 1.2) - 1.2) / 0.3)
        image = Image.fromarray((np.clip(near * (1 - smooth(1.6, 2.45, r)) + sky * smooth(1.05, 1.9, r), 0, 1) * 255).astype(np.uint8))
        image.filter(ImageFilter.GaussianBlur(0.8)).save(OUT / f"corona-{k}.jpg", quality=80, optimize=True)


def bake_stars() -> None:
    data = json.loads((ROOT / "app/public/sky/stars.json").read_text())
    q = math.radians(1 / data["quantumPerDegree"])
    mag = np.array(data["mag"]) / 100
    order = np.argsort(mag)[:2200]
    ra, dec = np.array(data["ra"])[order] * q, np.array(data["dec"])[order] * q
    icrs = np.stack([np.cos(dec) * np.cos(ra), np.cos(dec) * np.sin(ra), np.sin(dec)])
    out = np.concatenate([axes() @ icrs * 32767, mag[order][None] * 100]).T.round().astype("<i2")
    (OUT / "stars.bin").write_bytes(out.tobytes())


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    aia = sdo("20240509_091710_4096_0171")
    hmi = sdo("20240509_091500_4096_HMIIF")
    assert aia.size == hmi.size == (4096, 4096)
    aia.resize((1536, 1536), Image.LANCZOS).save(OUT / "disc.jpg", quality=80, optimize=True)
    hmi.convert("L").resize((1024, 1024), Image.LANCZOS).save(OUT / "surface.jpg", quality=82, optimize=True)
    hmi.convert("L").crop(SPOTS).save(OUT / "spots.jpg", quality=72, optimize=True)
    bake_corona(aia)
    with Image.open(ROOT / "app/public/geo/blue-marble.jpg") as earth:
        earth.convert("RGB").resize((1024, 512), Image.LANCZOS).save(OUT / "earth.jpg", quality=82, optimize=True)
    bake_stars()
    sizes = {f.name: f.stat().st_size for f in sorted(OUT.iterdir())}
    print(sizes, sum(sizes.values()))


if __name__ == "__main__":
    main()
