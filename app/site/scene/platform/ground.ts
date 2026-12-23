/** The ground round the platform: its sea floor, and the bowl its wells reach for, from the files of tools/pipeline/generate_landing_platform.py. */

import type { Vec3 } from '../flight';
import { readSteps } from '../pack';

/** Half the width the sea floor is known for here, m, its points a side, and the height one step of the file stands for, m. */
export const RELIEF_HALF = 16000;
export const RELIEF_SIDE = 401;
const RELIEF_UNIT = 0.5;

export interface SandFile {
  /** up = a + b east + c north + d (east² + north²), km. */
  readonly shape: readonly number[];
  /** Where the wells reported the top of the sand: east, north, up, decimetres, one after another. */
  readonly tops: readonly number[];
  readonly rmsM: number;
}

export interface Sand {
  readonly tops: readonly Vec3[];
  /** The bowl's height at a place, m. */
  readonly at: (x: number, z: number) => number;
  /** The corners of the ground its wells stand round, in order, x and z, m. */
  readonly round: readonly (readonly [number, number])[];
}

/** Heights of the sea floor, m, up of the sea, the north row first. */
export function readRelief(bytes: Uint8Array): Float32Array {
  const steps = readSteps(bytes);
  if (steps.length !== RELIEF_SIDE ** 2) throw new Error(`a sea floor of ${steps.length} points, not ${RELIEF_SIDE ** 2}`);
  return Float32Array.from(steps, (v) => v * RELIEF_UNIT);
}

export async function fetchRelief(url: string): Promise<Float32Array> {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`${url}: ${response.status}`);
  return readRelief(new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()));
}

/** The smallest ring round some points that has no dent in it. */
export function hull(points: readonly (readonly [number, number])[]): [number, number][] {
  const sorted = points.map(([x, z]): [number, number] => [x, z]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const side = (order: [number, number][]): [number, number][] => {
    const out: [number, number][] = [];
    for (const p of order) {
      for (;;) {
        const [a, b] = [out[out.length - 2], out[out.length - 1]];
        if (!a || !b || (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...side(sorted), ...side(sorted.slice().reverse())];
}

/** How far inside a ring without dents a place is, m: less than nothing outside it. */
export function inside(ring: readonly (readonly [number, number])[], x: number, z: number): number {
  let least = Infinity;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    least = Math.min(least, ((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])) / long);
  });
  return least;
}

export function readSand(file: SandFile): Sand {
  const [a, b, c, d] = file.shape as [number, number, number, number];
  const tops: Vec3[] = [];
  for (let i = 0; i < file.tops.length; i += 3) tops.push([file.tops[i]! / 10, file.tops[i + 2]! / 10, -file.tops[i + 1]! / 10]);
  return {
    tops,
    at: (x, z) => 1000 * a + b * x - c * z + (d * (x * x + z * z)) / 1000,
    round: hull(tops.map((p) => [p[0], p[2]])),
  };
}
