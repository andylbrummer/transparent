/** Three places in the sky from which a star's violence reached the Earth: two old supernovae, and the magnetar flare of 2004. */

import { ICRS_TO_GALACTIC, raDecToUnit } from '@transparent-earth/core';
import * as THREE from 'three';
import { SkyPoints } from '../../render/sky-points';
import type { LayerContext, LayerInstance } from '../types';

/** Breitschwerdt et al. (2016): galactic degrees, in today's sky. Both stood 90 to 100 parsecs away. */
export const SUPERNOVAE = [
  { lDeg: 327, bDeg: 11, millionYears: 2.3 },
  { lDeg: 343, bDeg: 25, millionYears: 1.5 },
] as const;
/** SGR 1806-20, 18h 08m 39.34s, -20° 24′ 39.7″. */
export const MAGNETAR = { raDeg: 272.16392, decDeg: -20.41103 } as const;

const RAD = Math.PI / 180;

/** A galactic direction as a unit ICRS vector: the transpose of the matrix that goes the other way. */
export function galacticToIcrs(lDeg: number, bDeg: number): [number, number, number] {
  const g = [Math.cos(bDeg * RAD) * Math.cos(lDeg * RAD), Math.cos(bDeg * RAD) * Math.sin(lDeg * RAD), Math.sin(bDeg * RAD)];
  const m = ICRS_TO_GALACTIC;
  return [m[0] * g[0] + m[3] * g[1] + m[6] * g[2], m[1] * g[0] + m[4] * g[1] + m[7] * g[2], m[2] * g[0] + m[5] * g[1] + m[8] * g[2]];
}

export function createNearBlastsLayer(context: LayerContext): LayerInstance {
  const old = SUPERNOVAE.map((s) => galacticToIcrs(s.lDeg, s.bDeg));
  const magnetar = raDecToUnit(MAGNETAR.raDeg, MAGNETAR.decDeg);
  const points = new SkyPoints(
    new Float32Array([...old.flat(), ...magnetar]),
    new Float32Array([26, 26, 22]),
    new Float32Array([1, 0.62, 0.3, 1, 0.62, 0.3, 0.6, 0.8, 1]),
    context.skyUniforms,
    { name: 'near-blasts' }
  );
  context.skyRoot.add(points.object);
  const label = (text: string, priority: number, at: readonly [number, number, number]) => ({ text, priority, position: new THREE.Vector3(...at) });
  const labels = context.addLabels({
    rank: 6.3,
    style: { fontPx: 12, color: '#ffd9b8', bold: true, offsetYPx: 17 },
    frame: 'sky',
    labels: [
      ...SUPERNOVAE.map((s, i) => label(`Star that exploded ${s.millionYears} million years ago · model`, i, old[i])),
      label('Magnetar SGR 1806-20 · flare of 27 Dec 2004', 2, magnetar),
    ],
  });
  return {
    setVisible(visible) {
      points.object.visible = visible;
      labels.setVisible(visible);
    },
    dispose() {
      points.dispose();
      labels.remove();
    },
  };
}
