/** The ring that television and weather satellites stand in, over the equator: a thing to measure other things in space by. */

import { SpaceLines } from '../../render/space-lines';
import type { SkyUniforms } from '../types';

export const GEOSTATIONARY_M = 42_164_000;
const SEGMENTS = 256;

/** For the inertial root: the Earth's equator, in inertial axes. */
export function createGeostationaryRing(uniforms: SkyUniforms): SpaceLines {
  const points = SEGMENTS * 2;
  const positions = new Float32Array(points * 3);
  const colors = new Float32Array(points * 3);
  for (let i = 0; i < points; i++) {
    const angle = (Math.ceil(i / 2) / SEGMENTS) * 2 * Math.PI;
    positions.set([GEOSTATIONARY_M * Math.cos(angle), GEOSTATIONARY_M * Math.sin(angle), 0], i * 3);
    colors.set([0.5, 1, 0.85], i * 3);
  }
  return new SpaceLines(positions, colors, new Float32Array(points).fill(1), uniforms, { name: 'geostationary-ring' });
}
