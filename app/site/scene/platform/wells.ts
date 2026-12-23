/** The bores under the platform, from the survey file (tools/pipeline/generate_landing_platform.py) to pieces of pipe to draw. */

import type { Vec3 } from '../flight';
import type { SandFile } from './ground';

export interface WellFile {
  readonly lat: number;
  readonly lon: number;
  readonly waterFt: number;
  readonly sand: SandFile;
  readonly wells: readonly {
    readonly name: string;
    readonly year: number;
    readonly path: readonly number[];
    readonly casing: readonly (readonly [number, number, number])[];
    readonly bearing: readonly (readonly [number, number, string])[];
  }[];
}

/** A point of a bore: metres along it from the drill floor, and where that is: x east, y up of the sea, z south, m. */
export interface Station {
  readonly md: number;
  readonly at: Vec3;
}

export interface Bore {
  readonly name: string;
  readonly year: number;
  readonly path: readonly Station[];
  /** Outer diameter, top and foot of each string of casing reported for it, m, widest first. */
  readonly casing: readonly (readonly [number, number, number])[];
  /** Where it was reported to bear oil or gas: top and foot along it, m, and O, G or B for both. */
  readonly bearing: readonly (readonly [number, number, string])[];
}

export interface PipePiece {
  readonly a: Station;
  readonly b: Station;
  readonly radius: number;
}

export const FT = 0.3048;
const IN = 0.0254;

/**
 * Drawn where the reports give no casing: the strings of the wells here that do have them, 20 or 18 5/8 in to about 2,740 ft, 13 3/8 in to
 * about 5,300 ft, then 9 5/8 in. Not a record of any one well.
 */
const USUAL_CASING: Bore['casing'] = [[18.625 * IN, 0, 2740 * FT], [13.375 * IN, 0, 5300 * FT], [9.625 * IN, 0, Infinity]];

export function readWells(file: WellFile): Bore[] {
  return file.wells.map((well) => {
    const path: Station[] = [];
    for (let i = 0; i < well.path.length; i += 4) {
      const [md, east, north, up] = well.path.slice(i, i + 4).map((v) => v / 10) as [number, number, number, number];
      path.push({ md, at: [east, up, -north] });
    }
    return {
      name: well.name,
      year: well.year,
      path,
      casing: well.casing.map(([inches, top, foot]) => [inches * IN, top * FT, foot * FT] as const),
      bearing: well.bearing.map(([top, foot, kind]) => [top * FT, foot * FT, kind] as const),
    };
  });
}

/** Where a bore is `md` metres along, or nothing where this bore has no path of its own. */
export function alongBore(bore: Bore, md: number): Vec3 | null {
  for (let i = 1; i < bore.path.length; i++) {
    const a = bore.path[i - 1]!;
    const b = bore.path[i]!;
    if (md < a.md || md > b.md) continue;
    const s = (md - a.md) / (b.md - a.md);
    return [a.at[0] + (b.at[0] - a.at[0]) * s, a.at[1] + (b.at[1] - a.at[1]) * s, a.at[2] + (b.at[2] - a.at[2]) * s];
  }
  return null;
}

/** The widest string of casing still round the bore at `md`: what the rock would see. */
export function casingRadius(bore: Bore, md: number): number {
  const strings = bore.casing.length > 0 ? bore.casing : USUAL_CASING;
  let widest = 0;
  for (const [across, top, foot] of strings) if (md >= top && md <= foot) widest = Math.max(widest, across);
  return (widest || strings[strings.length - 1]![0]) / 2;
}

/** The bore below the sea floor in straight pieces no longer than `longest`, so that it can grow down smoothly. */
export function pipes(bore: Bore, floor: number, longest = 90): PipePiece[] {
  const pieces: PipePiece[] = [];
  for (let i = 1; i < bore.path.length; i++) {
    let a = bore.path[i - 1]!;
    const b = bore.path[i]!;
    if (b.at[1] >= floor) continue;
    if (a.at[1] > floor) {
      const md = a.md + ((b.md - a.md) * (a.at[1] - floor)) / (a.at[1] - b.at[1]);
      a = { md, at: alongBore(bore, md)! };
    }
    const count = Math.max(1, Math.ceil((b.md - a.md) / longest));
    for (let k = 0; k < count; k++) {
      const from = a.md + ((b.md - a.md) * k) / count;
      const to = a.md + ((b.md - a.md) * (k + 1)) / count;
      pieces.push({
        a: { md: from, at: k === 0 ? a.at : alongBore(bore, from)! },
        b: { md: to, at: k === count - 1 ? b.at : alongBore(bore, to)! },
        radius: casingRadius(bore, (from + to) / 2),
      });
    }
  }
  return pieces;
}

/** The parts of a bore reported to bear oil or gas, on its own path. */
export function bearingPieces(bore: Bore): { a: Vec3; b: Vec3; md: number; kind: string }[] {
  const pieces = [];
  for (const [top, foot, kind] of bore.bearing) {
    const a = alongBore(bore, top);
    const b = alongBore(bore, foot);
    if (a && b) pieces.push({ a, b, md: top, kind });
  }
  return pieces;
}
