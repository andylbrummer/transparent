/**
 * The layers the eye goes down through on its way to the centre, and which of them are over it. Their boundaries are
 * PREM's (render/prem.ts), the same the globe draws.
 */

import { EARTH_RADIUS_M } from '@transparent-earth/core';
import type { LayerSection } from '../layers/types';
import { PREM_LAYERS } from '../render/prem';

/** The boundaries' radii in metres, the innermost first: inner core, outer core, lower mantle, upper mantle, surface. */
export const BOUNDARY_RADII_M: readonly number[] = PREM_LAYERS.map((layer) => layer.radiusKm * 1000);

const LAYER_NAMES = ['Inner core', 'Outer core', 'Lower mantle', 'Upper mantle', 'Crust'] as const;

/** The layer the eye is in, or null over the ground. */
export function layerAt(heightM: number): string | null {
  if (heightM >= 0) return null;
  const radiusM = EARTH_RADIUS_M + heightM;
  return LAYER_NAMES[BOUNDARY_RADII_M.findIndex((boundary) => radiusM < boundary)] ?? null;
}

/** The boundary under the eye, by its place in BOUNDARY_RADII_M; -1 in the inner core, which has none under it. */
export function floorIndex(radiusM: number): number {
  let floor = -1;
  for (let i = 0; i < BOUNDARY_RADII_M.length; i++) if (BOUNDARY_RADII_M[i] < radiusM) floor = i;
  return floor;
}

/**
 * With what is over the eye taken off, the radius of the ball that is left: the boundary under the eye. The layer the eye
 * is in goes too, or its rock would stand between the eye and the sky. 0 in the inner core: all of it is over the eye.
 */
export function openedRadiusM(heightM: number): number {
  const floor = floorIndex(EARTH_RADIUS_M + heightM);
  return floor < 0 ? 0 : BOUNDARY_RADII_M[floor];
}

const ON_THE_SURFACE: ReadonlySet<LayerSection> = new Set<LayerSection>(['Weather', 'Surface', 'Surface lines', 'Human world']);

/** Whether a layer goes with what is taken off, the Earth being left with a radius. The globe takes its own shells off. */
export function takenOff(layer: { readonly section: LayerSection; readonly deepestKm?: number; readonly target: object }, earthRadiusM: number): boolean {
  if (earthRadiusM >= EARTH_RADIUS_M || 'shell' in layer.target) return false;
  if (ON_THE_SURFACE.has(layer.section)) return true;
  return layer.deepestKm !== undefined && EARTH_RADIUS_M - layer.deepestKm * 1000 >= earthRadiusM;
}
