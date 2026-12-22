/**
 * What the rivers have carried into the sea: the bottom of the sediment on the sea floor, a sheet as far under the floor as
 * the sediment is thick. Between it and the floor over it (layers/terrain) is mud, sand and what they have turned into. Off
 * a large river it lies kilometres down; off a young volcano hardly at all.
 */

import * as THREE from 'three';
import type { NearEyes } from '../../render/near-eyes';
import { layeredSampler } from '../../render/skyline';
import { loadMosaic } from '../../render/skyline-loader';
import type { LayerContext, LayerInstance } from '../types';
import { REACH_M, apartM, createLocalLayer, type LocalContent, type LocalFrame } from './place';
import { sheetPasses, type SheetGeometry } from './sheets';

const NO_SEDIMENT = -32768;
/** The colours by thickness, from bare rock to the great fans; the legend's too. */
const THIN = new THREE.Color(0x6b5b73);
const MIDDLE = new THREE.Color(0xd79a5b);
const THICK = new THREE.Color(0xffe9a8);
const MIDDLE_M = 3_000;
const THICK_M = 12_000;

/** app/public/geo/sediment/index.json (tools/pipeline/generate_sediment.py). */
export interface SedimentIndex {
  readonly tileDeg: number;
  readonly stepsPerDegree: number;
  /** South-west corners: latitude, longitude. */
  readonly tiles: readonly (readonly [number, number])[];
}

export interface SedimentPoint {
  readonly lat: number;
  readonly lon: number;
  readonly thicknessM: number;
}

const wrapLon = (lon: number): number => ((((lon + 180) % 360) + 360) % 360) - 180;

/** The tiles that come within `reachM` of a place. */
export function tilesNear(index: SedimentIndex, lat: number, lon: number, reachM: number): (readonly [number, number])[] {
  const has = new Set(index.tiles.map(([south, west]) => `${String(south)}_${String(west)}`));
  const dLat = (reachM / 6_371_000) * THREE.MathUtils.RAD2DEG;
  const south = Math.max(-90, lat - dLat);
  const north = Math.min(89.999, lat + dLat);
  const dLon = Math.min(180, dLat / Math.max(1e-3, Math.cos(Math.max(Math.abs(south), Math.abs(north)) * THREE.MathUtils.DEG2RAD)));
  const found = new Map<string, readonly [number, number]>();
  for (let a = Math.floor(south / index.tileDeg); a <= Math.floor(north / index.tileDeg); a++) {
    for (let o = Math.floor((lon - dLon) / index.tileDeg); o <= Math.floor((lon + dLon) / index.tileDeg); o++) {
      const corner = [a * index.tileDeg, wrapLon(o * index.tileDeg)] as const;
      const key = `${String(corner[0])}_${String(corner[1])}`;
      if (has.has(key)) found.set(key, corner);
    }
  }
  return [...found.values()];
}

export function thicknessColor(thicknessM: number, target: THREE.Color): THREE.Color {
  if (thicknessM < MIDDLE_M) return target.lerpColors(THIN, MIDDLE, Math.max(0, thicknessM) / MIDDLE_M);
  return target.lerpColors(MIDDLE, THICK, Math.min(1, (thicknessM - MIDDLE_M) / (THICK_M - MIDDLE_M)));
}

/** One tile's part of the sheet, and the thickest and the nearest points of it. Null where nothing is within reach. */
export function sedimentSheet(
  index: SedimentIndex,
  corner: readonly [number, number],
  values: Int16Array,
  frame: LocalFrame,
  /** Height of the sea floor, metres over the sea; NaN where it is not known. */
  floorM: (lat: number, lon: number) => number,
  reachM = REACH_M,
): { sheet: SheetGeometry; points: SedimentPoint[] } | null {
  const side = index.tileDeg * index.stepsPerDegree + 1;
  const vertex = new Int32Array(side * side).fill(-1);
  const positions: number[] = [];
  const colors: number[] = [];
  const elevations: number[] = [];
  const indices: number[] = [];
  const points: SedimentPoint[] = [];
  const at = new THREE.Vector3();
  const color = new THREE.Color();
  for (let r = 0; r < side; r++) {
    const lat = corner[0] + r / index.stepsPerDegree;
    for (let c = 0; c < side; c++) {
      const thicknessM = values[r * side + c];
      if (thicknessM === NO_SEDIMENT) continue;
      const lon = corner[1] + c / index.stepsPerDegree;
      if (apartM(frame, { lat, lon }) > reachM) continue;
      const floor = floorM(lat, lon);
      if (Number.isNaN(floor)) continue;
      vertex[r * side + c] = elevations.length;
      const elevation = floor - thicknessM;
      frame.at(lat, lon, elevation, at);
      positions.push(at.x, at.y, at.z);
      elevations.push(elevation);
      thicknessColor(thicknessM, color);
      colors.push(color.r, color.g, color.b);
      points.push({ lat, lon, thicknessM });
    }
  }
  for (let r = 0; r + 1 < side; r++) {
    for (let c = 0; c + 1 < side; c++) {
      const [a, b, d, e] = [vertex[r * side + c], vertex[r * side + c + 1], vertex[(r + 1) * side + c], vertex[(r + 1) * side + c + 1]];
      if (a >= 0 && b >= 0 && d >= 0 && e >= 0) indices.push(a, b, d, b, e, d);
    }
  }
  if (indices.length === 0) return null;
  return { sheet: { positions: Float32Array.from(positions), colors: Float32Array.from(colors), elevations: Float32Array.from(elevations), indices: Uint32Array.from(indices) }, points };
}

/** "13.5 km of sediment"; under a kilometre, in metres. */
export function sedimentLabel(thicknessM: number): string {
  return thicknessM >= 1_000 ? `${(thicknessM / 1000).toFixed(1)} km of sediment` : `${String(Math.round(thicknessM / 10) * 10)} m of sediment`;
}

export async function createSedimentLayer(context: LayerContext): Promise<LayerInstance> {
  const index = await context.fetchJson<SedimentIndex>(context.assetUrl('geo/sediment/index.json'));
  return createLocalLayer(context, {
    name: 'sediment',
    movedM: 20_000,
    labelRank: 4.3,
    labelColor: '#ffe0a8',
    async load(frame: LocalFrame, nearEyes: NearEyes, signal: AbortSignal): Promise<LocalContent> {
      const floor = layeredSampler([await loadMosaic(frame.lat, frame.lon, { z: 6, radiusM: REACH_M * 1.1 }, signal)]);
      const parts = await Promise.all(
        tilesNear(index, frame.lat, frame.lon, REACH_M).map(async (corner) => {
          const name = `${String(corner[0])}_${String(corner[1])}`;
          const response = await fetch(context.assetUrl(`geo/sediment/${name}.bin`), { signal });
          if (!response.ok) throw new Error(`sediment ${name}: HTTP ${String(response.status)}`);
          return sedimentSheet(index, corner, new Int16Array(await response.arrayBuffer()), frame, floor);
        }),
      );
      const found = parts.filter((part) => part !== null);
      const passes = found.map(({ sheet }) => sheetPasses(sheet, { opacity: 0.45, intervalM: 1_000, reachM: REACH_M, holeM: 500, order: 2 }, nearEyes));
      const points = found.flatMap((part) => part.points);
      const thickest = points.reduce<SedimentPoint | null>((best, point) => (best && best.thicknessM >= point.thicknessM ? best : point), null);
      const nearest = points.reduce<SedimentPoint | null>((best, point) => (best && apartM(frame, best) <= apartM(frame, point) ? best : point), null);
      const named = [...new Set([nearest, thickest])].filter((point) => point !== null);
      return {
        objects: passes.flatMap((pass) => pass.meshes),
        labels: named.map((point, priority) => ({
          text: sedimentLabel(point.thicknessM),
          priority,
          position: frame.at(point.lat, point.lon, floor(point.lat, point.lon) - point.thicknessM / 2, new THREE.Vector3()),
        })),
        status: thickest ? `up to ${sedimentLabel(thickest.thicknessM).replace(' of sediment', '')}` : 'no sea within 300 km',
        dispose: () => passes.forEach((pass) => pass.dispose()),
      };
    },
  });
}
