/**
 * Aquifers as bodies of rock: the top and the bottom of each, closed round its edge, at the depths the state's groundwater
 * models give them. Texas alone so far (tools/pipeline/generate_aquifers.py).
 */

import * as THREE from 'three';
import { EARTH_RADIUS_M } from '@transparent-earth/core';
import type { NearEyes } from '../../render/near-eyes';
import type { LayerContext, LayerInstance } from '../types';
import { apartM, createLocalLayer, type LocalContent, type LocalFrame } from './place';
import { joinSheets, sheetPasses, type SheetGeometry } from './sheets';

const REACH_M = 160_000;
const DEG = Math.PI / 180;
/** What the grids hold where there is no aquifer. */
export const NO_AQUIFER = -32768;

export const AQUIFER_COLORS: Readonly<Record<string, number>> = {
  ogallala: 0x4fc3f7,
  edwards: 0x40e0d0,
  'edwards-trinity': 0x4db6ac,
  trinity: 0x5c8dff,
  'carrizo-wilcox': 0x7e8cf0,
  chicot: 0x80deea,
  evangeline: 0x4aa3df,
  jasper: 0x3f6fd8,
  seymour: 0xa5e3ff,
  'pecos-valley': 0x66d9c4,
};

export interface AquiferGrid {
  readonly id: string;
  readonly name: string;
  readonly west: number;
  readonly south: number;
  readonly stepDeg: number;
  readonly cols: number;
  readonly rows: number;
}

/** The cells of the grid within `reachM` of a place, first and last (exclusive), or null where it does not come that near. */
export function cellsNear(grid: AquiferGrid, lat: number, lon: number, reachM: number): { c0: number; c1: number; r0: number; r1: number } | null {
  const dLat = reachM / EARTH_RADIUS_M / DEG;
  const dLon = dLat / Math.cos(lat * DEG);
  const c0 = Math.max(0, Math.floor((lon - dLon - grid.west) / grid.stepDeg));
  const c1 = Math.min(grid.cols, Math.ceil((lon + dLon - grid.west) / grid.stepDeg) + 1);
  const r0 = Math.max(0, Math.floor((lat - dLat - grid.south) / grid.stepDeg));
  const r1 = Math.min(grid.rows, Math.ceil((lat + dLat - grid.south) / grid.stepDeg) + 1);
  return c1 - c0 > 1 && r1 - r0 > 1 ? { c0, c1, r0, r1 } : null;
}

/** Top, bottom and the wall round the edge. `values` holds every top, then every bottom. Null where nothing is there. */
export function aquiferBody(grid: AquiferGrid, values: Int16Array, frame: LocalFrame, reachM = REACH_M): SheetGeometry | null {
  const range = cellsNear(grid, frame.lat, frame.lon, reachM);
  if (!range) return null;
  const { c0, c1, r0, r1 } = range;
  const half = grid.cols * grid.rows;
  const color = new THREE.Color(AQUIFER_COLORS[grid.id] ?? 0x4fc3f7);
  const positions: number[] = [];
  const elevations: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const point = new THREE.Vector3();
  /** Vertex of a cell's top; its bottom is the next. -1 where there is no aquifer. */
  const vertex = new Int32Array((c1 - c0) * (r1 - r0)).fill(-1);
  const at = (c: number, r: number): number => (c < c0 || c >= c1 || r < r0 || r >= r1 ? -1 : vertex[(r - r0) * (c1 - c0) + c - c0]);
  for (let r = r0; r < r1; r++) {
    for (let c = c0; c < c1; c++) {
      const cell = r * grid.cols + c;
      if (values[cell] === NO_AQUIFER) continue;
      const lat = grid.south + r * grid.stepDeg;
      const lon = grid.west + c * grid.stepDeg;
      if (apartM(frame, { lat, lon }) > reachM) continue;
      vertex[(r - r0) * (c1 - c0) + c - c0] = elevations.length;
      for (const elevation of [values[cell], values[cell + half]]) {
        frame.at(lat, lon, elevation, point);
        positions.push(point.x, point.y, point.z);
        elevations.push(elevation);
        colors.push(color.r, color.g, color.b);
      }
    }
  }
  const whole = (c: number, r: number): boolean => at(c, r) >= 0 && at(c + 1, r) >= 0 && at(c, r + 1) >= 0 && at(c + 1, r + 1) >= 0;
  const wall = (a: number, b: number): void => void indices.push(a, a + 1, b, a + 1, b + 1, b);
  for (let r = r0 - 1; r < r1; r++) {
    for (let c = c0 - 1; c < c1; c++) {
      const here = whole(c, r);
      if (here) {
        const [a, b, d, e] = [at(c, r), at(c + 1, r), at(c, r + 1), at(c + 1, r + 1)];
        for (const side of [0, 1]) indices.push(a + side, b + side, d + side, b + side, e + side, d + side);
      }
      // A wall between a square that is there and one that is not.
      if (here !== whole(c + 1, r)) wall(at(c + 1, r), at(c + 1, r + 1));
      if (here !== whole(c, r + 1)) wall(at(c, r + 1), at(c + 1, r + 1));
    }
  }
  if (indices.length === 0) return null;
  return { positions: Float32Array.from(positions), colors: Float32Array.from(colors), elevations: Float32Array.from(elevations), indices: Uint32Array.from(indices) };
}

/** The nearest of the aquifer to the place: where its name goes, and what the name says. */
export function nearestCell(grid: AquiferGrid, values: Int16Array, lat: number, lon: number): { lat: number; lon: number; topM: number; bottomM: number; distanceM: number } | null {
  const half = grid.cols * grid.rows;
  let best: ReturnType<typeof nearestCell> = null;
  for (let r = 0; r < grid.rows; r++) {
    for (let c = 0; c < grid.cols; c++) {
      const cell = r * grid.cols + c;
      if (values[cell] === NO_AQUIFER) continue;
      const at = { lat: grid.south + r * grid.stepDeg, lon: grid.west + c * grid.stepDeg };
      const distanceM = apartM({ lat, lon }, at);
      if (best === null || distanceM < best.distanceM) best = { ...at, topM: values[cell], bottomM: values[cell + half], distanceM };
    }
  }
  return best;
}

const metres = (m: number): string => `${Math.round(m).toLocaleString('en-US')} m`;

/** "Trinity Aquifer · 120 m to 380 m down" under the viewer; elsewhere how thick it is and how far off. */
export function aquiferLabel(name: string, groundM: number, cell: { topM: number; bottomM: number; distanceM: number }): string {
  if (cell.distanceM > 3_000) return `${name} · ${metres(cell.topM - cell.bottomM)} thick · ${String(Math.round(cell.distanceM / 1000))} km away`;
  const top = Math.max(0, groundM - cell.topM);
  return top < 10 ? `${name} · from the surface to ${metres(groundM - cell.bottomM)} down` : `${name} · ${metres(top)} to ${metres(groundM - cell.bottomM)} down`;
}

export async function createAquifersLayer(context: LayerContext): Promise<LayerInstance> {
  const grids = await context.fetchJson<AquiferGrid[]>(context.assetUrl('geo/aquifers/index.json'));
  const loaded = new Map<string, Promise<Int16Array>>();
  const valuesOf = (grid: AquiferGrid): Promise<Int16Array> => {
    const known = loaded.get(grid.id);
    if (known) return known;
    const values = fetch(context.assetUrl(`geo/aquifers/${grid.id}.bin`)).then(async (response) => {
      if (!response.ok) throw new Error(`${grid.id}: HTTP ${String(response.status)}`);
      return new Int16Array(await response.arrayBuffer());
    });
    loaded.set(grid.id, values);
    // A failure is not kept: the next try asks again.
    values.catch(() => loaded.delete(grid.id));
    return values;
  };
  return createLocalLayer(context, {
    name: 'aquifers',
    movedM: 5_000,
    labelRank: 4.2,
    labelColor: '#a8e6ff',
    async load(frame: LocalFrame, nearEyes: NearEyes): Promise<LocalContent> {
      const near = grids.filter((grid) => cellsNear(grid, frame.lat, frame.lon, REACH_M));
      const all = await Promise.all(near.map(async (grid) => ({ grid, values: await valuesOf(grid) })));
      const bodies = all.flatMap(({ grid, values }) => {
        const body = aquiferBody(grid, values, frame);
        const cell = nearestCell(grid, values, frame.lat, frame.lon);
        return body && cell ? [{ grid, body, cell }] : [];
      });
      const passes = sheetPasses(joinSheets(bodies.map(({ body }) => body)), { opacity: 0.5, intervalM: 100, reachM: REACH_M, holeM: 60, order: 0 }, nearEyes);
      const byDistance = [...bodies].sort((a, b) => a.cell.distanceM - b.cell.distanceM);
      return {
        objects: passes.meshes,
        labels: byDistance.map(({ grid, cell }, priority) => ({
          text: aquiferLabel(grid.name, frame.groundM, cell),
          priority,
          position: frame.at(cell.lat, cell.lon, (cell.topM + cell.bottomM) / 2, new THREE.Vector3()),
        })),
        status: bodies.length === 0 ? 'Texas only so far' : `${String(bodies.length)} here`,
        dispose: () => passes.dispose(),
      };
    },
  });
}
