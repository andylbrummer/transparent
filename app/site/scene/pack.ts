/** Reads the places of the landing page's flight: what tools/pipeline/generate_landing_scenes.py packs. Metres become kilometres here. */

export interface HeightGrid {
  /** Points a side, the north row first, and half the width they span, km. */
  readonly side: number;
  readonly halfKm: number;
  readonly km: Float32Array;
}

export interface Sheet {
  readonly name: string;
  /** East, up, south: the scene's x, y and z. */
  readonly positions: Float32Array;
  readonly triangles: Uint32Array;
}

export interface Quakes {
  readonly count: number;
  readonly positions: Float32Array;
  readonly magnitudes: Float32Array;
  /** Days since 1970 began (UTC), good to the minute. */
  readonly days: Float64Array;
}

export interface PlaceData {
  readonly near: HeightGrid;
  readonly far: HeightGrid;
  readonly lights: { readonly side: number; readonly halfKm: number; readonly bytes: Uint8Array<ArrayBuffer> };
  readonly quakes: Quakes;
  readonly sheets: readonly Sheet[];
}

interface ArrayHeader {
  readonly kind: 'near' | 'far' | 'lights' | 'quakes' | 'points' | 'triangles';
  readonly count: number;
  readonly bytes: number;
  readonly side?: number;
  readonly halfM?: number;
  readonly name?: string;
}

interface Header {
  readonly heightUnitM: number;
  readonly meshUnitM: number;
  readonly arrays: readonly ArrayHeader[];
}

/** Undoes `zigzag_delta`: running sums of 16-bit steps, their low bytes first and then their high ones. */
export function readSteps(bytes: Uint8Array): Int16Array {
  const count = bytes.length / 2;
  const out = new Int16Array(count);
  let at = 0;
  for (let i = 0; i < count; i++) {
    const coded = bytes[i] | (bytes[count + i] << 8);
    at = (at + ((coded >>> 1) ^ -(coded & 1))) | 0;
    out[i] = at;
  }
  return out;
}

function grid(values: Int16Array, header: ArrayHeader, unitM: number): HeightGrid {
  return { side: header.side ?? 0, halfKm: (header.halfM ?? 0) / 1000, km: Float32Array.from(values, (v) => (v * unitM) / 1000) };
}

export function readPlace(buffer: ArrayBuffer): PlaceData {
  const length = new DataView(buffer).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length))) as Header;
  let at = 4 + length;
  let near: HeightGrid | undefined;
  let far: HeightGrid | undefined;
  let lights: PlaceData['lights'] | undefined;
  let quakes: Quakes | undefined;
  const sheets: Sheet[] = [];
  let points: { name: string; positions: Float32Array } | undefined;
  for (const array of header.arrays) {
    const bytes = new Uint8Array(buffer, at, array.bytes);
    at += array.bytes;
    if (array.kind === 'lights') {
      lights = { side: array.side ?? 0, halfKm: (array.halfM ?? 0) / 1000, bytes };
      continue;
    }
    const values = readSteps(bytes);
    if (array.kind === 'near') near = grid(values, array, header.heightUnitM);
    else if (array.kind === 'far') far = grid(values, array, header.heightUnitM);
    else if (array.kind === 'quakes') {
      const n = array.count / 6;
      const positions = new Float32Array(3 * n);
      for (let i = 0; i < n; i++) positions.set([values[i] / 100, -(values[2 * n + i] & 0xffff) / 100, -values[n + i] / 100], 3 * i);
      quakes = {
        count: n,
        positions,
        magnitudes: Float32Array.from(values.subarray(3 * n, 4 * n), (v) => v / 100),
        days: Float64Array.from(values.subarray(4 * n, 5 * n), (day, i) => day + values[5 * n + i] / 1440),
      };
    } else if (array.kind === 'points') {
      const n = array.count / 3;
      const unit = header.meshUnitM / 1000;
      const positions = new Float32Array(3 * n);
      for (let i = 0; i < n; i++) positions.set([values[i] * unit, values[2 * n + i] * unit, -values[n + i] * unit], 3 * i);
      points = { name: array.name ?? '', positions };
    } else if (points) sheets.push({ ...points, triangles: Uint32Array.from(values) });
  }
  if (!near || !far || !lights || !quakes) throw new Error('a place without its land, its lights or its earthquakes');
  return { near, far, lights, quakes, sheets };
}

/** The land's height at a point, km, from the finer grid where it reaches. */
export function landAt({ near, far }: Pick<PlaceData, 'near' | 'far'>, east: number, south: number): number {
  const { side, halfKm, km } = Math.max(Math.abs(east), Math.abs(south)) < near.halfKm ? near : far;
  const column = Math.min(side - 1.001, Math.max(0, ((east + halfKm) / (2 * halfKm)) * (side - 1)));
  const row = Math.min(side - 1.001, Math.max(0, ((south + halfKm) / (2 * halfKm)) * (side - 1)));
  const c = Math.floor(column);
  const r = Math.floor(row);
  const at = r * side + c;
  const north = km[at] + (km[at + 1] - km[at]) * (column - c);
  const southOf = km[at + side] + (km[at + side + 1] - km[at + side]) * (column - c);
  return north + (southOf - north) * (row - r);
}

export async function fetchPlace(url: string, signal?: AbortSignal): Promise<PlaceData> {
  const response = await fetch(url, { signal });
  if (!response.ok || !response.body) throw new Error(`${url}: ${String(response.status)}`);
  return readPlace(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
