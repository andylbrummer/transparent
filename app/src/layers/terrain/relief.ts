/**
 * The land round a place, and the sea floor, as a mesh: rings of points out from the place, each ring a little further on than the last,
 * so the detail is where the eye is. Heights are true, with no exaggeration, measured from the ground at the place:
 * the eye's height is given over that ground (view/standing-place.ts), so a peak above the eye stands above it.
 */

import { EARTH_RADIUS_M } from '@transparent-earth/core';
import type { ElevationSampler } from '../../render/skyline';

const DEG = Math.PI / 180;

/** Far enough to take in the edge of a wide continental shelf: 200 km out from Houston. */
export const RELIEF = { rings: 260, spokes: 360, nearestM: 60, radiusM: 400_000 } as const;

export interface ReliefMesh {
  /** Metres from the place's point on the sphere, ECEF axes. */
  readonly positions: Float32Array;
  /** Per point: height over the sea in metres, negative on the sea floor, the slope to the east and to the north, and the distance from the place in metres. */
  readonly land: Float32Array;
  readonly indices: Uint32Array;
  /** Height of the ground at the place, metres; the sea counts as 0. */
  readonly groundM: number;
  /** Lowest land within REGION_M, metres; the sea counts as 0. */
  readonly lowestM: number;
  /** Highest less lowest land within REGION_M, metres: how much relief there is to shade. */
  readonly reliefM: number;
}

const REGION_M = 20_000;

/** Distance of ring `i` (0 the innermost): a constant ratio apart. */
export function ringDistanceM(i: number, options: { rings: number; nearestM: number; radiusM: number } = RELIEF): number {
  return options.nearestM * (options.radiusM / options.nearestM) ** (i / (options.rings - 1));
}

/** Builds it a few rings at a time through `pause`, about 150 ms of work in all. Null where there is no elevation at the place. */
export async function buildRelief(
  sample: ElevationSampler,
  lat: number,
  lon: number,
  pause: () => Promise<void> = () => Promise.resolve(),
  options: { rings: number; spokes: number; nearestM: number; radiusM: number } = RELIEF,
): Promise<ReliefMesh | null> {
  const { rings, spokes } = options;
  const at = sample(lat, lon);
  if (Number.isNaN(at)) return null;
  const groundM = Math.max(0, at);
  const sinLat = Math.sin(lat * DEG);
  const cosLat = Math.cos(lat * DEG);
  const sinLon = Math.sin(lon * DEG);
  const cosLon = Math.cos(lon * DEG);
  const up = [cosLat * cosLon, cosLat * sinLon, sinLat];
  const east = [-sinLon, cosLon, 0];
  const north = [-sinLat * cosLon, -sinLat * sinLon, cosLat];

  // The place itself, then every ring from north clockwise.
  const count = 1 + rings * spokes;
  const heights = new Float32Array(count);
  const positions = new Float32Array(count * 3);
  const land = new Float32Array(count * 4);
  heights[0] = at;
  let low = groundM;
  let high = groundM;
  for (let ring = 0; ring < rings; ring++) {
    const d = ringDistanceM(ring, options);
    const sinD = Math.sin(d / EARTH_RADIUS_M);
    // 1 - cos, kept exact close in.
    const drop = 2 * Math.sin(d / EARTH_RADIUS_M / 2) ** 2;
    for (let spoke = 0; spoke < spokes; spoke++) {
      const azimuth = (spoke / spokes) * 2 * Math.PI;
      const e = Math.sin(azimuth) * sinD;
      const n = Math.cos(azimuth) * sinD;
      const x = up[0] * (1 - drop) + east[0] * e + north[0] * n;
      const y = up[1] * (1 - drop) + east[1] * e + north[1] * n;
      const z = up[2] * (1 - drop) + east[2] * e + north[2] * n;
      const i = 1 + ring * spokes + spoke;
      const sampled = sample(Math.asin(Math.max(-1, Math.min(1, z))) / DEG, Math.atan2(y, x) / DEG);
      // A missing tile: the height one ring in, so the land goes on level rather than falling to the sea.
      const h = Number.isNaN(sampled) ? heights[ring === 0 ? 0 : i - spokes] : sampled;
      heights[i] = h;
      if (d < REGION_M) {
        low = Math.min(low, Math.max(0, h));
        high = Math.max(high, h);
      }
      const rise = h - groundM;
      for (let axis = 0; axis < 3; axis++) {
        const direction = axis === 0 ? x : axis === 1 ? y : z;
        positions[i * 3 + axis] = EARTH_RADIUS_M * (east[axis] * e + north[axis] * n - up[axis] * drop) + direction * rise;
      }
      land[i * 4] = h;
      land[i * 4 + 3] = d;
    }
    if (ring % 16 === 15) await pause();
  }

  // Slopes from the neighbours in and out and either side, turned to east and north.
  for (let ring = 0; ring < rings; ring++) {
    const d = ringDistanceM(ring, options);
    const inner = ring === 0 ? 0 : ringDistanceM(ring - 1, options);
    const outer = ring === rings - 1 ? d : ringDistanceM(ring + 1, options);
    const across = (2 * 2 * Math.PI * d) / spokes;
    for (let spoke = 0; spoke < spokes; spoke++) {
      const i = 1 + ring * spokes + spoke;
      const inward = ring === 0 ? 0 : i - spokes;
      const outward = ring === rings - 1 ? i : i + spokes;
      const radial = (heights[outward] - heights[inward]) / (outer - inner);
      const base = 1 + ring * spokes;
      const along = (heights[base + ((spoke + 1) % spokes)] - heights[base + ((spoke + spokes - 1) % spokes)]) / across;
      const azimuth = (spoke / spokes) * 2 * Math.PI;
      land[i * 4 + 1] = radial * Math.sin(azimuth) + along * Math.cos(azimuth);
      land[i * 4 + 2] = radial * Math.cos(azimuth) - along * Math.sin(azimuth);
    }
  }
  land[0] = at;
  // Standing at sea the eye is over the water: the floor lies its depth below.
  for (let axis = 0; axis < 3; axis++) positions[axis] = up[axis] * (at - groundM);

  const indices = new Uint32Array((spokes + (rings - 1) * spokes * 2) * 3);
  let k = 0;
  for (let spoke = 0; spoke < spokes; spoke++) {
    const next = (spoke + 1) % spokes;
    indices.set([0, 1 + next, 1 + spoke], k);
    k += 3;
    for (let ring = 0; ring < rings - 1; ring++) {
      const a = 1 + ring * spokes;
      indices.set([a + spoke, a + next, a + spokes + next, a + spoke, a + spokes + next, a + spokes + spoke], k);
      k += 6;
    }
  }
  return { positions, land, indices, groundM, lowestM: low, reliefM: high - low };
}
