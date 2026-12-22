/**
 * Apophis going past on 13 April 2029, from JPL's own table (tools/pipeline/generate_apophis.py): its path at true
 * distance, the hours along it, and the ring of the
 * geostationary satellites. It comes nearer than they are, but well north of their ring, not through it.
 */

import * as THREE from 'three';
import { EARTH_RADIUS_M } from '@transparent-earth/core';
import type { LabelGroup } from '../../render/labels';
import { SpaceLines, SpaceMarkers, skyDirectionOf } from '../../render/space-lines';
import { GEOSTATIONARY_M, createGeostationaryRing } from '../satellites/geostationary-ring';
import { MovingLabel } from '../sun/moving-label';
import type { LayerContext, LayerInstance } from '../types';

export interface ApophisData {
  readonly solution: string;
  /** ISO 8601, UTC. */
  readonly start: string;
  readonly stepMin: number;
  /** x, y, z of every sample from the Earth's centre, ICRF, kilometres. */
  readonly km: readonly number[];
}

const MINUTE_MS = 60_000;
const COLOR = [1, 0.72, 0.36] as const;

/**
 * Metres from the Earth's centre at `dateMs`, into `out`; false outside the table. A straight line between two samples
 * strays 3 km from the curve at most, which is what JPL gives for the distance itself.
 */
export function apophisAt(data: ApophisData, dateMs: number, out: THREE.Vector3): boolean {
  const steps = (dateMs - Date.parse(data.start)) / (data.stepMin * MINUTE_MS);
  const last = data.km.length / 3 - 1;
  if (!(steps >= 0 && steps <= last)) return false;
  const i = Math.min(last - 1, Math.floor(steps));
  const t = steps - i;
  const at = (k: number): number => ((1 - t) * data.km[i * 3 + k] + t * data.km[i * 3 + 3 + k]) * 1000;
  out.set(at(0), at(1), at(2));
  return true;
}

/** The sample nearest the Earth's centre. */
export function closest(data: ApophisData): { ms: number; position: THREE.Vector3 } {
  const samples = Array.from({ length: data.km.length / 3 }, (_, i) => new THREE.Vector3(data.km[i * 3], data.km[i * 3 + 1], data.km[i * 3 + 2]));
  const i = samples.reduce((best, sample, k) => (sample.lengthSq() < samples[best].lengthSq() ? k : best), 0);
  return { ms: Date.parse(data.start) + i * data.stepMin * MINUTE_MS, position: samples[i].multiplyScalar(1000) };
}

/** "31,600 km up": to 100 km at its nearest, coarser further out, so that a running clock does not flicker. */
export function heightText(position: THREE.Vector3): string {
  const km = (position.length() - EARTH_RADIUS_M) / 1000;
  const step = km < 34_000 ? 100 : km < 100_000 ? 1000 : 10_000;
  return `${(Math.round(km / step) * step).toLocaleString('en-US')} km up`;
}

export async function createApophisLayer(context: LayerContext): Promise<LayerInstance> {
  const data = await context.fetchJson<ApophisData>(context.assetUrl('space/apophis-2029.json'));
  const nearest = closest(data);
  const samples = data.km.length / 3;
  const segments = samples - 1;
  const positions = new Float32Array(segments * 6);
  const colors = new Float32Array(segments * 6);
  const alphas = new Float32Array(segments * 2);
  for (let v = 0; v < segments * 2; v++) {
    const i = (v + 1) >> 1;
    const at = [0, 1, 2].map((k) => data.km[i * 3 + k] * 1000);
    positions.set(at, v * 3);
    colors.set(COLOR, v * 3);
    // Strongest near the Earth, thinning out to where the table ends.
    alphas[v] = Math.min(1, 0.25 + 60_000_000 / Math.hypot(...at) / 1.6);
  }
  const path = new SpaceLines(positions, colors, alphas, context.skyUniforms, { name: 'apophis-path' });
  const ring = createGeostationaryRing(context.skyUniforms);

  const perHour = 60 / data.stepMin;
  const hours = Array.from({ length: Math.floor(segments / perHour) + 1 }, (_, h) => new THREE.Vector3().fromArray(data.km, h * perHour * 3).multiplyScalar(1000));
  const ticks = new SpaceMarkers(
    new Float32Array(hours.flatMap((at) => at.toArray())),
    new Float32Array(hours.flatMap(() => [...COLOR])),
    new Float32Array(hours.length).fill(4),
    context.skyUniforms,
    { name: 'apophis-hours' }
  );
  const rock = new SpaceMarkers(new Float32Array(3), new Float32Array([1, 0.95, 0.85]), new Float32Array([13]), context.skyUniforms, { name: 'apophis', dynamic: true });

  const group = new THREE.Group();
  group.name = 'apophis-2029';
  group.add(ring.object, path.object, ticks.object, rock.object);
  context.inertialRoot.add(group);

  const hourSky = hours.map(() => new THREE.Vector3());
  const startMs = Date.parse(data.start);
  const hourLabels: LabelGroup = context.addLabels({
    rank: 6.37,
    style: { fontPx: 10, color: '#e8c090', offsetYPx: 11 },
    frame: 'sky',
    labels: hourSky.map((position, h) => ({ text: `${new Date(startMs + h * 60 * MINUTE_MS).toISOString().slice(11, 16)} UT`, priority: hours[h].length(), position })),
  });
  const name = new MovingLabel(context, 6.31, { fontPx: 13, color: '#ffdcae', bold: true });
  const ringName = new MovingLabel(context, 6.36, { fontPx: 11, color: '#9cf5dc' });
  ringName.set('Ring of television and weather satellites · 35,800 km up', 14);

  const here = new THREE.Vector3();
  const world = new THREE.Vector3();
  const ringPoint = new THREE.Vector3();
  const toInertial = new THREE.Quaternion();

  return {
    setVisible(visible) {
      group.visible = visible;
      hourLabels.setVisible(visible);
      name.setVisible(visible);
      ringName.setVisible(visible);
    },
    update(frame) {
      const passing = apophisAt(data, frame.date.getTime(), here);
      if (!passing) here.copy(nearest.position);
      name.set(passing ? `Apophis · ${heightText(here)}` : `Apophis at its nearest, 13 April 2029 · ${heightText(here)}`, 16);
      context.setStatus(passing ? 'passing the Earth' : '13 April 2029, 21:45 UT', 'info');
      here.toArray(rock.positions.array);
      rock.positions.needsUpdate = true;

      toInertial.copy(context.inertialRoot.quaternion).invert();
      const place = (at: THREE.Vector3, out: THREE.Vector3): void => {
        world.copy(at).applyQuaternion(context.inertialRoot.quaternion);
        skyDirectionOf(world, frame.camera, toInertial, out);
      };
      place(here, name.position);
      hours.forEach((at, h) => place(at, hourSky[h]));
      // The ring's name where the ring passes nearest the path.
      ringPoint.set(nearest.position.x, nearest.position.y, 0).setLength(GEOSTATIONARY_M);
      place(ringPoint, ringName.position);
    },
    dispose() {
      for (const drawn of [path, ring, ticks, rock]) drawn.dispose();
      hourLabels.remove();
      name.dispose();
      ringName.dispose();
      group.removeFromParent();
    },
  };
}
