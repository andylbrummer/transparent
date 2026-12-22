#!/usr/bin/env python3
"""
Content pipeline for Transparent Earth: the making of the Chicxulub crater, as a published simulation has it.

Writes, for each of the five times the authors published,
    app/public/geo/chicxulub/section-<key>.png   the rock on the plane the impactor came in along, one colour a kind
    app/public/geo/chicxulub/surface-<key>.bin   the rock's surface on one side of that plane, as a mesh
    app/public/geo/chicxulub/chicxulub.json      the frames, their sizes and the colours

A surface file is gzipped (the app unpacks it itself, so no server has to) and holds, little-endian: every vertex's x, y, z as uint16 (UNIT_KM steps from ORIGIN_KM), padding to four bytes, every
quad's four vertices as uint32, and every vertex's temperature as uint8 (KELVIN steps).

Source
    Collins, G.S., Patel, N., Davison, T.M., Rae, A.S.P., Morgan, J.V., Gulick, S.P.S. (2020), A steeply-inclined trajectory
    for the Chicxulub impact, Nature Communications 11, 1480, doi:10.1038/s41467-020-15269-x; output of the iSALE-3D
    runs, Zenodo, doi:10.5281/zenodo.3667833, CC BY 4.0. The run used is A60_v12: 60 degrees from the horizontal,
    12 km/s, the authors' closest match to the crater.

The run covers half of space, the other half being its mirror image, in kilometres from the point under the middle of the
crater: x against the impactor's flight (it moves to smaller x), z up from the ground of before. It has no sea.
Nothing is added between the times: the app shows the published ones.

A frame is 20 to 350 MB, 1.4 GB together, so they are read from a folder given on the command line and not kept.

Usage (numpy and Pillow):
    python3 -I tools/pipeline/generate_chicxulub.py <folder with A60_v12_t*.npz>
"""

import gzip
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

OUTPUT_DIR = Path(__file__).resolve().parents[2] / "app" / "public" / "geo" / "chicxulub"

FRAMES = [("0", 0, "00000"), ("20", 20, "00020"), ("180", 180, "00180"), ("300", 300, "00300"), ("final", None, "final")]
REACH_KM = 140
SECTION_STEP_KM = 0.25
SECTION_Z_KM = (-60, 70)
SURFACE_STEP_KM = 1
SURFACE_Z_KM = (-45, 72)
ORIGIN_KM = (-REACH_KM, 0, SURFACE_Z_KM[0])
UNIT_KM = 0.005
# Kelvin a step of the temperatures' one byte.
KELVIN = 10

VOID, CRUST, MANTLE, SEDIMENT, PEAK_RING, MELT, IMPACTOR, GRID = range(8)
COLOURS = {
    CRUST: ("Crust", (150, 128, 112)),
    MANTLE: ("Mantle", (74, 108, 74)),
    SEDIMENT: ("Sedimentary rock", (232, 206, 140)),
    PEAK_RING: ("Rock that becomes the peak ring", (92, 158, 232)),
    MELT: ("Melted rock", (255, 96, 40)),
    IMPACTOR: ("Impactor", (240, 240, 240)),
}
GRID_COLOUR = (104, 88, 78)


def nearest(centres: np.ndarray, at: np.ndarray) -> np.ndarray:
    """Index of the cell whose centre is nearest each point; `centres` rises."""
    right = np.clip(np.searchsorted(centres, at), 1, len(centres) - 1)
    return np.where(at - centres[right - 1] < centres[right] - at, right - 1, right)


def surface(solid: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    The boundary `solid` = 0.5 of a regular grid, by surface nets: one vertex in each cell the boundary crosses, at the mean of its
    crossings of the cell's edges, and a quad round every grid edge it crosses. Vertices in grid steps, the cells
    they are in, and quads.
    """
    above = solid > 0.5
    cells = tuple(n - 1 for n in solid.shape)
    corners = [np.array([a, b, c]) for a in (0, 1) for b in (0, 1) for c in (0, 1)]
    corner = lambda grid, o: grid[tuple(slice(o[a], o[a] + cells[a]) for a in range(3))]
    count = sum(corner(above, o).astype(np.uint8) for o in corners)
    where = np.argwhere((count > 0) & (count < 8))
    total, crossings = np.zeros((len(where), 3)), np.zeros(len(where))
    for start in corners:
        for axis in range(3):
            if start[axis]:
                continue
            end = start.copy()
            end[axis] = 1
            f0, f1 = (solid[tuple((where + o).T)].astype(float) for o in (start, end))
            crossed = (f0 > 0.5) != (f1 > 0.5)
            share = np.where(crossed, (0.5 - f0) / np.where(crossed, f1 - f0, 1), 0)
            total += np.where(crossed[:, None], start + share[:, None] * (end - start), 0)
            crossings += crossed
    vertices = where + total / crossings[:, None]
    index = np.full(cells, -1, dtype=np.int64)
    index[tuple(where.T)] = np.arange(len(where))
    quads = []
    for axis in range(3):
        u, v = (axis + 1) % 3, (axis + 2) % 3
        crossed = np.argwhere(np.diff(above, axis=axis))
        # An edge on the grid's own border has no four cells round it.
        crossed = crossed[(crossed[:, u] > 0) & (crossed[:, v] > 0) & (crossed[:, u] < cells[u]) & (crossed[:, v] < cells[v])]
        ring = []
        for du, dv in ((1, 1), (0, 1), (0, 0), (1, 0)):
            cell = crossed.copy()
            cell[:, u] -= du
            cell[:, v] -= dv
            ring.append(index[tuple(cell.T)])
        quad = np.stack(ring, axis=1)
        # Wound to face out of the rock.
        inward = ~above[tuple(crossed.T)]
        quad[inward] = quad[inward][:, ::-1]
        quads.append(quad)
    return vertices, where, np.concatenate(quads)


def section(filled: np.ndarray, crust: np.ndarray, mantle: np.ndarray, x: np.ndarray, z: np.ndarray, tracers: dict[int, np.ndarray]) -> np.ndarray:
    """The plane y = 0 as one kind a pixel, highest first. `filled`, the share of a cell that is rock, and the rest are (x, z); `tracers` are (n, 2) points by kind."""
    width = round(2 * REACH_KM / SECTION_STEP_KM)
    height = round((SECTION_Z_KM[1] - SECTION_Z_KM[0]) / SECTION_STEP_KM)
    px = -REACH_KM + (np.arange(width) + 0.5) * SECTION_STEP_KM
    pz = SECTION_Z_KM[1] - (np.arange(height) + 0.5) * SECTION_STEP_KM
    i, k = nearest(x, px)[None, :], nearest(z, pz)[:, None]
    solid = filled[i, k] > 0.5
    image = np.where(solid, np.where(mantle[i, k] > crust[i, k], MANTLE, CRUST), VOID).astype(np.uint8)
    for kind in (GRID, SEDIMENT, PEAK_RING, MELT, IMPACTOR):
        points = tracers.get(kind)
        if points is None:
            continue
        # A tracer stands for the half kilometre of rock round it: two pixels by two.
        column = np.floor((points[:, 0] + REACH_KM) / SECTION_STEP_KM - 0.5).astype(int)
        row = np.floor((SECTION_Z_KM[1] - points[:, 1]) / SECTION_STEP_KM - 0.5).astype(int)
        span = (0,) if kind == GRID else (0, 1)
        for dr in span:
            for dc in span:
                r, c = row + dr, column + dc
                inside = (r >= 0) & (r < height) & (c >= 0) & (c < width)
                r, c = r[inside], c[inside]
                keep = image[r, c] != VOID
                image[r[keep], c[keep]] = kind
    return image


def read_frame(path: Path) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, dict]:
    with np.load(path, allow_pickle=False) as data:
        x, y, z = data["xc"][:, 0, 0], data["yc"][0, :, 0], data["zc"][0, 0, :]
        concentration = data["cmc"]
        filled = concentration[0].astype(np.float32)
        crust, mantle = (concentration[m][:, 0, :].astype(np.float32) for m in (1, 2))
        del concentration
        marks = np.stack([data["xmark"].ravel(), data["zmark"].ravel()], axis=1)
        lists = {name: data[name].ravel().astype(int) for name in ("fftr", "sedtr", "gridtr", "imptr", "melttr", "fftrPR")}
        face, impactor = lists["fftr"], lists["imptr"]
        on_face = {
            GRID: lists["gridtr"],
            SEDIMENT: lists["sedtr"],
            PEAK_RING: np.setdiff1d(np.setdiff1d(lists["fftrPR"], lists["melttr"]), impactor),
            MELT: np.setdiff1d(np.intersect1d(face, lists["melttr"]), impactor),
            IMPACTOR: np.intersect1d(face, impactor),
        }
        image = section(filled[:, 0, :], crust, mantle, x, z, {kind: marks[ids] for kind, ids in on_face.items()})
        # From one step beyond the plane, where the other half's mirror image is, so that the surface reaches the plane.
        along = np.arange(-REACH_KM, REACH_KM + 1, SURFACE_STEP_KM)
        across = np.arange(-1, REACH_KM + 1, SURFACE_STEP_KM)
        up = np.arange(SURFACE_Z_KM[0], SURFACE_Z_KM[1] + 1, SURFACE_STEP_KM)
        grid = np.ix_(nearest(x, along), nearest(y, np.abs(across)), nearest(z, up))
        solid = filled[grid]
        temperature = data["Tmp"][grid]
    body = {}
    if path.stem.endswith("t00000"):
        # Still over the ground: it is a ball, and what lies under it is the ground of before.
        points = marks[impactor]
        middle = (points.min(axis=0) + points.max(axis=0)) / 2
        body = {"x": round(float(middle[0]), 2), "z": round(float(middle[1]), 2), "radius": round(float(np.ptp(points[:, 0])) / 2 + 0.25, 2)}
        solid = np.broadcast_to((up < 0) + 0.5 * (up == 0) + 1e-6, solid.shape).astype(np.float32)
    vertices, cells, quads = surface(solid)
    # The hottest rock at the cell's corners; the emptiness over it has no temperature.
    kelvin = np.zeros(len(cells))
    for corner in np.ndindex(2, 2, 2):
        at = tuple((cells + corner).T)
        kelvin = np.maximum(kelvin, np.where(solid[at] > 0.5, temperature[at], 0))
    vertices = np.maximum(vertices * SURFACE_STEP_KM + [along[0], across[0], up[0]], ORIGIN_KM)
    return image, vertices, quads, kelvin, body


def main() -> None:
    folder = Path(sys.argv[1])
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    palette = [0, 0, 0]
    for kind in range(1, 8):
        palette += GRID_COLOUR if kind == GRID else COLOURS[kind][1]
    frames, impactor = [], None
    for key, seconds, name in FRAMES:
        image, vertices, quads, kelvin, body = read_frame(folder / f"A60_v12_t{name}.npz")
        impactor = body or impactor
        picture = Image.fromarray(image, "P")
        picture.putpalette(palette)
        picture.save(OUTPUT_DIR / f"section-{key}.png", optimize=True, transparency=0)
        packed = np.round((vertices - ORIGIN_KM) / UNIT_KM).astype("<u2").tobytes()
        packed += bytes(-len(packed) % 4)
        steps = np.clip(np.round(kelvin / KELVIN), 0, 255).astype(np.uint8)
        (OUTPUT_DIR / f"surface-{key}.bin").write_bytes(gzip.compress(packed + quads.astype("<u4").tobytes() + steps.tobytes(), 9, mtime=0))
        frames.append({"key": key, "seconds": seconds, "vertices": len(vertices), "quads": len(quads), "lowestKm": round(float(vertices[:, 2].min()), 1)})
        print(frames[-1], file=sys.stderr)
    manifest = {
        "source": "Collins et al. (2020), doi:10.1038/s41467-020-15269-x; output doi:10.5281/zenodo.3667833, CC BY 4.0, run A60_v12",
        "reachKm": REACH_KM,
        "sectionZKm": SECTION_Z_KM,
        "originKm": ORIGIN_KM,
        "unitKm": UNIT_KM,
        "kelvinPerStep": KELVIN,
        "impactor": impactor,
        "kinds": [{"name": name, "colour": "#%02x%02x%02x" % rgb} for name, rgb in COLOURS.values()],
        "frames": frames,
    }
    (OUTPUT_DIR / "chicxulub.json").write_text(json.dumps(manifest, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
