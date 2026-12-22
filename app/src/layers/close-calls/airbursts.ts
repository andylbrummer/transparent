/** Two rocks from space that blew up in the air over Russia: the line Chelyabinsk's came in on, and the size of Tunguska's felled forest. */

import * as THREE from 'three';
import { GeoMarkers, ecefAtAltitude, groundCircleSegments } from '../../render/geo-markers';
import { SpaceLines, SpaceMarkers } from '../../render/space-lines';
import type { LayerContext, LayerInstance } from '../types';

/** Where it was brightest is CNEOS's; the slope, the direction it came from and the height it was first seen at, Popova et al.'s (2013). */
export const CHELYABINSK = { lat: 54.8, lon: 61.1, brightestKm: 23.3, firstSeenKm: 97, slopeDeg: 18.3, fromAzDeg: 103.2 } as const;
export const TUNGUSKA = { lat: 60.883, lon: 101.9, felledKm2: 2150 } as const;

const RAD = Math.PI / 180;

/** Metres, Earth-fixed: from where the Chelyabinsk fireball was first seen to where it was brightest, on a straight line. */
export function chelyabinskLine(): [THREE.Vector3, THREE.Vector3] {
  const { lat, lon, brightestKm, firstSeenKm, slopeDeg, fromAzDeg } = CHELYABINSK;
  const end = ecefAtAltitude(lon, lat, brightestKm * 1000, new THREE.Vector3());
  const up = end.clone().normalize();
  const east = new THREE.Vector3(-Math.sin(lon * RAD), Math.cos(lon * RAD), 0);
  const north = new THREE.Vector3().crossVectors(up, east);
  const back = new THREE.Vector3()
    .addScaledVector(up, Math.sin(slopeDeg * RAD))
    .addScaledVector(east, Math.cos(slopeDeg * RAD) * Math.sin(fromAzDeg * RAD))
    .addScaledVector(north, Math.cos(slopeDeg * RAD) * Math.cos(fromAzDeg * RAD));
  // Along `back` until the radius is that of the first sighting: |end + s back| = r.
  const r = end.length() + (firstSeenKm - brightestKm) * 1000;
  const b = end.dot(back);
  const s = -b + Math.sqrt(b * b + r * r - end.lengthSq());
  return [end.clone().addScaledVector(back, s), end];
}

export function createAirburstsLayer(context: LayerContext): LayerInstance {
  const [first, brightest] = chelyabinskLine();
  const STEPS = 48;
  const points: number[] = [];
  const alphas: number[] = [];
  for (let i = 0; i < STEPS; i++) {
    for (const t of [i / STEPS, (i + 1) / STEPS]) {
      points.push(...first.clone().lerp(brightest, t).toArray());
      alphas.push(0.35 + 0.65 * t);
    }
  }
  groundCircleSegments(TUNGUSKA.lon, TUNGUSKA.lat, Math.sqrt(TUNGUSKA.felledKm2 / Math.PI), 96, points);
  while (alphas.length < points.length / 3) alphas.push(1);
  const lines = new SpaceLines(new Float32Array(points), new Float32Array(points.map((_, i) => [1, 0.82, 0.5][i % 3])), new Float32Array(alphas), context.skyUniforms, { name: 'airbursts' });
  const markers = new GeoMarkers('airburst-points', context.skyUniforms.uPixelRatio);
  markers.setMarkers([
    { lon: TUNGUSKA.lon, lat: TUNGUSKA.lat, altitudeM: 0, shape: 'star', color: 0xffe0a0, sizePx: 16, alpha: 1 },
  ]);
  // A point in the sky to someone on the ground, so drawn as things in space are: the ground's own symbols fade there.
  const flash = new SpaceMarkers(new Float32Array(brightest.toArray()), new Float32Array([1, 0.95, 0.8]), new Float32Array([18]), context.skyUniforms, { name: 'airburst-flash' });
  context.earthRoot.add(lines.object, markers.object, flash.object);
  const style = { fontPx: 12, color: '#ffe2b0', bold: true, offsetYPx: 16 };
  const labels = [
    context.addLabels({
      rank: 0.6,
      style,
      frame: 'space',
      labels: [
        { text: 'Chelyabinsk, 15 Feb 2013 · brightest 23 km up', priority: 0, position: brightest },
        { text: 'First seen, 97 km up', priority: 2, position: first },
      ],
    }),
    context.addLabels({
      rank: 0.6,
      style,
      frame: 'earth',
      labels: [{ text: 'Tunguska, 30 June 1908 · ring: 2,150 km² of trees fell', priority: 1, position: ecefAtAltitude(TUNGUSKA.lon, TUNGUSKA.lat, 0, new THREE.Vector3()) }],
    }),
  ];
  return {
    setVisible(visible) {
      lines.object.visible = visible;
      markers.object.visible = visible;
      flash.object.visible = visible;
      for (const group of labels) group.setVisible(visible);
    },
    dispose() {
      lines.dispose();
      markers.dispose();
      flash.dispose();
      for (const group of labels) group.remove();
    },
  };
}
