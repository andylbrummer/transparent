/**
 * The great surfaces in the crust round the viewer: the top of the old hard rock everything younger lies on, the middle of
 * the crust, and its base, the Moho, where the mantle starts. Each is a sheet to stand over or go under.
 */

import * as THREE from 'three';
import type { NearEyes } from '../../render/near-eyes';
import type { LayerContext, LayerInstance } from '../types';
import { cellsNear } from './aquifers';
import { REACH_M, apartM, createLocalLayer, type LocalContent, type LocalFrame } from './place';
import { joinSheets, sheetPasses, type SheetGeometry } from './sheets';

const NONE = -32768;

/** app/public/geo/rock-layers/index.json (tools/pipeline/generate_rock_layers.py). */
export interface RockGrid {
  readonly west: number;
  readonly south: number;
  readonly stepDeg: number;
  readonly cols: number;
  readonly rows: number;
  readonly unitM: number;
  readonly surfaces: readonly string[];
}

const SURFACES: Readonly<Record<string, { readonly name: string; readonly color: number }>> = {
  basement: { name: 'Top of the old hard rock', color: 0xc9b79c },
  'mid-crust': { name: 'Middle of the crust', color: 0xc97b63 },
  moho: { name: 'Base of the crust', color: 0x7fb069 },
};

/** One surface within reach, or null where it is not there. */
export function rockSheet(grid: RockGrid, values: Int16Array, color: number, frame: LocalFrame, reachM = REACH_M): SheetGeometry | null {
  const range = cellsNear({ ...grid, id: '', name: '' }, frame.lat, frame.lon, reachM);
  if (!range) return null;
  const { c0, c1, r0, r1 } = range;
  const width = c1 - c0;
  const vertex = new Int32Array(width * (r1 - r0)).fill(-1);
  const positions: number[] = [];
  const elevations: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const point = new THREE.Vector3();
  const rgb = new THREE.Color(color);
  for (let r = r0; r < r1; r++) {
    for (let c = c0; c < c1; c++) {
      const value = values[r * grid.cols + c];
      const [lat, lon] = [grid.south + r * grid.stepDeg, grid.west + c * grid.stepDeg];
      if (value === NONE || apartM(frame, { lat, lon }) > reachM) continue;
      vertex[(r - r0) * width + c - c0] = elevations.length;
      const elevation = value * grid.unitM;
      frame.at(lat, lon, elevation, point);
      positions.push(point.x, point.y, point.z);
      elevations.push(elevation);
      colors.push(rgb.r, rgb.g, rgb.b);
    }
  }
  for (let r = 0; r + 1 < r1 - r0; r++) {
    for (let c = 0; c + 1 < width; c++) {
      const at = r * width + c;
      const [a, b, d, e] = [vertex[at], vertex[at + 1], vertex[at + width], vertex[at + width + 1]];
      if (a >= 0 && b >= 0 && d >= 0 && e >= 0) indices.push(a, b, d, b, e, d);
    }
  }
  if (indices.length === 0) return null;
  return { positions: Float32Array.from(positions), colors: Float32Array.from(colors), elevations: Float32Array.from(elevations), indices: Uint32Array.from(indices) };
}

/** Height of the surface under the place, metres over the sea; null where it is not there. */
export function surfaceUnder(grid: RockGrid, values: Int16Array, lat: number, lon: number): number | null {
  const c = Math.round((lon - grid.west) / grid.stepDeg);
  const r = Math.round((lat - grid.south) / grid.stepDeg);
  if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) return null;
  const value = values[r * grid.cols + c];
  return value === NONE ? null : value * grid.unitM;
}

export function rockLabel(name: string, depthM: number): string {
  if (depthM < 100) return `${name} · at the surface`;
  return `${name} · ${(depthM / 1000).toFixed(depthM < 10_000 ? 1 : 0)} km down`;
}

export async function createRockLayersLayer(context: LayerContext): Promise<LayerInstance> {
  const grid = await context.fetchJson<RockGrid>(context.assetUrl('geo/rock-layers/index.json'));
  let loaded: Promise<Int16Array[]> | null = null;
  const loadAll = (): Promise<Int16Array[]> => {
    loaded ??= Promise.all(
      grid.surfaces.map(async (id) => {
        const response = await fetch(context.assetUrl(`geo/rock-layers/${id}.bin`));
        if (!response.ok) throw new Error(`${id}: HTTP ${String(response.status)}`);
        return new Int16Array(await response.arrayBuffer());
      }),
    ).catch((error: unknown) => {
      // A failure is not kept: the next try asks again.
      loaded = null;
      throw error;
    });
    return loaded;
  };
  return createLocalLayer(context, {
    name: 'rock-layers',
    movedM: 20_000,
    labelRank: 4.1,
    labelColor: '#e8dcc8',
    async load(frame: LocalFrame, nearEyes: NearEyes): Promise<LocalContent> {
      const inReach = cellsNear({ ...grid, id: '', name: '' }, frame.lat, frame.lon, REACH_M) !== null;
      const all = inReach ? await loadAll() : [];
      const sheets: SheetGeometry[] = [];
      const labels: { text: string; priority: number; position: THREE.Vector3 }[] = [];
      all.forEach((values, i) => {
        const { name, color } = SURFACES[grid.surfaces[i]];
        const sheet = rockSheet(grid, values, color, frame);
        if (sheet) sheets.push(sheet);
        const elevationM = surfaceUnder(grid, values, frame.lat, frame.lon);
        if (elevationM === null) return;
        // To the north by as much again as it is deep, so that the names stand in a row and not on one spot.
        const depthM = Math.max(0, frame.groundM - elevationM);
        const position = frame.at(frame.lat + (5_000 + depthM) / 111_195, frame.lon, elevationM, new THREE.Vector3());
        labels.push({ text: rockLabel(name, depthM), priority: i, position });
      });
      const passes = sheetPasses(joinSheets(sheets), { opacity: 0.3, intervalM: 1_000, reachM: REACH_M, holeM: 800, order: 3 }, nearEyes);
      return {
        objects: sheets.length === 0 ? [] : passes.meshes,
        labels,
        status: sheets.length === 0 ? 'United States only' : null,
        dispose: () => passes.dispose(),
      };
    },
  });
}
