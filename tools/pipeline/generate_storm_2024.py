#!/usr/bin/env python3
"""
Content pipeline for Transparent Earth: the solar storm of May 2024, from the
flare to the lights it made on the Earth.

Writes app/public/space/storm-2024/:

    white.jpg, magnetic.jpg, 1700.jpg ... 0094.jpg
                    the Sun at the flare of 9 May 2024 in eleven kinds of light
                    (SDO/HMI and SDO/AIA browse images, 1024 px, re-encoded)
    0131-HHMM.jpg   the flare's own band before, during and after it
    cloud-HHMM.jpg  the cloud it threw out: how much brighter each SOHO/LASCO C3
                    frame is than the one of 09:18 UT, in grey
    storm.json      the times of all of these; the solar wind that reached the
                    Earth, every five minutes (NASA OMNI); and where people saw
                    the aurora (ARCTICS survey)

Raw files stay in tools/pipeline/.cache/storm-2024/. Needs numpy and pillow.

Usage: python3 tools/pipeline/generate_storm_2024.py
"""

import csv
import datetime
import json
import re
from pathlib import Path
from urllib.parse import urlencode

import numpy as np
from PIL import Image, ImageFilter

from fetch_cache import cached_fetch

OUT = Path(__file__).resolve().parents[2] / "app/public/space/storm-2024"
SDO = "https://sdo.gsfc.nasa.gov/assets/img/browse/2024/05/09/"
SOHO = "https://soho.nascom.nasa.gov/data/REPROCESSING/Completed/2024/c3/20240509/"
OMNI = "https://omniweb.gsfc.nasa.gov/cgi/nx1.cgi"
SURVEY = "https://zenodo.org/api/records/12732615/files/aurora_data_survey.csv/content"

# key -> browse file. The flare peaked at 09:13 UT; SDO's browse pages have each band every ten minutes or so.
LIGHTS = {
    "white": "20240509_091038_1024_HMII",
    "magnetic": "20240509_091500_1024_HMIB",
    "1700": "20240509_091205_1024_1700",
    "1600": "20240509_091127_1024_1600",
    "304": "20240509_091806_1024_0304",
    "171": "20240509_091710_1024_0171",
    "193": "20240509_091807_1024_0193",
    "211": "20240509_092013_1024_0211",
    "335": "20240509_092050_1024_0335",
    "094": "20240509_091526_1024_0094",
}
FLARE = ["084556", "090522", "091610", "092546", "094620", "100556"]
CLOUD_BEFORE = "0918"
CLOUD = ["0942", "1006", "1030", "1054", "1118", "1142", "1230", "1330"]
# Brightness steps (of 255) to full white: the cloud's brightest parts reach about 28.
CLOUD_GAIN = 9
# Less than this is the grain of the pictures, not cloud.
CLOUD_FLOOR = 2
# The Sun's centre in a 1024 px frame, from the circle drawn there.
CLOUD_CENTRE = (517.5, 493.0)
STORM_START = datetime.datetime(2024, 5, 10, 12)
# The shock reached the Earth at 17:05 UT (Hayakawa et al. 2025): a report from before it is of something else, or misdated.
SHOCK = datetime.datetime(2024, 5, 10, 17, 5)
SIGHTINGS_END = datetime.datetime(2024, 5, 12)
EYE_COLOURS = {"red": "r", "green": "g", "blue": "b", "purple/pink/magenta": "p"}


def iso(day: str, clock: str) -> str:
    clock = clock.ljust(6, "0")
    return f"{day[:4]}-{day[4:6]}-{day[6:]}T{clock[:2]}:{clock[2:4]}:{clock[4:]}Z"


def bake_sun() -> tuple[dict, list]:
    def bake(name: str, out: str) -> str:
        with Image.open(cached_fetch(SDO + name + ".jpg", f"storm-2024/{name}.jpg")) as image:
            assert image.size == (1024, 1024), name
            image.convert("RGB").save(OUT / out, quality=76, optimize=True, progressive=True)
        return iso(name[:8], name[9:15])

    lights = {key: {"file": f"{key}.jpg", "time": bake(name, f"{key}.jpg")} for key, name in LIGHTS.items()}
    flare = []
    for clock in FLARE:
        out = f"0131-{clock[:4]}.jpg"
        flare.append({"key": clock[:4], "file": out, "time": bake(f"20240509_{clock}_1024_0131", out)})
    return lights, flare


def coronagraph(clock: str) -> np.ndarray:
    """A C3 frame as the brightness its blue table encodes: the mean of the channels (app/src/layers/sun/products.ts)."""
    name = f"20240509_{clock}_c3_1024.jpg"
    with Image.open(cached_fetch(SOHO + name, f"storm-2024/{name}")) as image:
        # The median takes the stars and the specks out.
        return np.asarray(image.convert("RGB").filter(ImageFilter.MedianFilter(5))).astype(float).mean(axis=2)


def bake_cloud() -> list:
    before = coronagraph(CLOUD_BEFORE)
    # Two planets far out overfill their pixels: they move between frames, and are not cloud. The corona near the Sun is as bright.
    y, x = np.mgrid[0:1024, 0:1024]
    far = np.hypot(x - CLOUD_CENTRE[0], y - CLOUD_CENTRE[1]) > 300
    planets = Image.fromarray(((before > 235) & far).astype(np.uint8) * 255).filter(ImageFilter.MaxFilter(25))
    keep = np.asarray(planets) == 0
    frames = []
    for clock in CLOUD:
        brighter = np.clip((coronagraph(clock) - before - CLOUD_FLOOR) * CLOUD_GAIN, 0, 255) * keep
        image = Image.fromarray(brighter.astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.6)).resize((640, 640), Image.LANCZOS)
        image.save(OUT / f"cloud-{clock}.jpg", quality=80, optimize=True)
        frames.append({"key": clock, "file": f"cloud-{clock}.jpg", "time": iso("20240509", clock)})
    return frames


def wind() -> list:
    """[minutes from STORM_START, Bz nT (GSM), speed km/s, protons a cm3, pressure nPa, SYM/H nT], gaps left out."""
    query = [("activity", "retrieve"), ("res", "5min"), ("spacecraft", "omni_5min_def"), ("start_date", "2024051012"), ("end_date", "2024051112")]
    # OMNIWeb's own numbers for these quantities.
    query += [("vars", v) for v in ("18", "22", "25", "27", "41")]
    text = cached_fetch(f"{OMNI}?{urlencode(query)}", "storm-2024/omni-5min.html").read_text()
    assert "BZ, nT (GSM)" in text and "Flow pressure, nPa" in text and "SYM/H, nT" in text, "OMNIWeb changed its columns"
    rows = []
    for line in text.splitlines():
        match = re.match(r"\s*(2024)\s+(\d+)\s+(\d+)\s+(\d+)\s+(.+)", line)
        if not match:
            continue
        day, hour, minute = (int(match[i]) for i in (2, 3, 4))
        at = datetime.datetime(2024, 1, 1) + datetime.timedelta(days=day - 1, hours=hour, minutes=minute)
        bz, vx, density, pressure, sym = (float(v) for v in match[5].split())
        # OMNI fills a gap with nines.
        if bz > 9000 or abs(vx) > 9000 or density > 900 or pressure > 99 or sym > 9000:
            continue
        rows.append([round((at - STORM_START).total_seconds() / 60), bz, abs(vx), density, pressure, sym])
    return rows


def sightings() -> list:
    """[minutes from STORM_START, longitude, latitude, colours seen with the naked eye], in order of time."""
    rows = []
    with cached_fetch(SURVEY, "storm-2024/aurora_data_survey.csv").open(newline="") as file:
        for row in csv.DictReader(file):
            at = datetime.datetime.fromisoformat(row["Date time (UTC)"]).replace(tzinfo=None)
            if not SHOCK <= at < SIGHTINGS_END or not row["Geographic latitude (deg)"]:
                continue
            seen = "".join(EYE_COLOURS[c.strip().lower()] for c in row["Colours, naked eye"].split(",") if c.strip())
            minutes = round((at - STORM_START).total_seconds() / 60)
            rows.append([minutes, float(row["Geographic longitude (deg)"]), float(row["Geographic latitude (deg)"]), seen])
    return sorted(rows)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    lights, flare = bake_sun()
    data = {
        "lights": lights,
        "flare": flare,
        "cloud": bake_cloud(),
        "start": STORM_START.isoformat() + "Z",
        "wind": wind(),
        "sightings": sightings(),
    }
    (OUT / "storm.json").write_text(json.dumps(data, separators=(",", ":")) + "\n")
    print(len(data["wind"]), "wind readings,", len(data["sightings"]), "sightings,", sum(f.stat().st_size for f in OUT.iterdir()) // 1000, "kB")


if __name__ == "__main__":
    main()
