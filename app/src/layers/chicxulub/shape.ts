/**
 * The simulated crater as geometry on the round Earth. The run's own axes are kilometres from the point under the middle of
 * the crater: x towards where the impactor came from, y across its path, z up. The half of space the run covers is drawn
 * northwest of the path, so that from the southeast one looks at the cut.
 */

import * as THREE from 'three';
import { EARTH_RADIUS_M } from '@transparent-earth/core';
import type { FrameKey } from './layer';

/** The middle of the crater (geo/craters.json, Schmieder & Kring 2020). */
export const CENTRE = { lat: 21.333, lon: -89.5 };
/** The impactor came from the northeast (Collins et al. 2020). */
export const FROM_AZIMUTH_DEG = 45;

export interface ChicxulubFrame {
  readonly key: FrameKey;
  /** Null for the end of the run, whose time the files do not give. */
  readonly seconds: number | null;
  readonly vertices: number;
  readonly quads: number;
  readonly lowestKm: number;
}

export interface ChicxulubManifest {
  readonly reachKm: number;
  readonly sectionZKm: readonly [number, number];
  readonly originKm: readonly [number, number, number];
  readonly unitKm: number;
  readonly kelvinPerStep: number;
  readonly impactor: { readonly x: number; readonly z: number; readonly radius: number };
  readonly frames: readonly ChicxulubFrame[];
}

/** One moment's surface of the rock, in the run's own axes and packed units. */
export interface Surface {
  /** x, y, z of every vertex, in steps of unitKm from originKm. */
  readonly packed: Uint16Array;
  readonly quads: Uint32Array;
  /** Temperature of every vertex, in steps of kelvinPerStep. */
  readonly steps: Uint8Array;
}

/** surface-<key>.bin, unzipped: vertices, padding to four bytes, quads, temperatures. */
export function parseSurface(frame: ChicxulubFrame, buffer: ArrayBuffer): Surface {
  const quadsAt = Math.ceil((frame.vertices * 6) / 4) * 4;
  const stepsAt = quadsAt + frame.quads * 16;
  const bytes = stepsAt + frame.vertices;
  if (buffer.byteLength !== bytes) throw new Error(`chicxulub: surface-${frame.key}.bin has ${buffer.byteLength} bytes, not ${bytes}`);
  return {
    packed: new Uint16Array(buffer, 0, frame.vertices * 3),
    quads: new Uint32Array(buffer, quadsAt, frame.quads * 4),
    steps: new Uint8Array(buffer, stepsAt, frame.vertices),
  };
}

const RAD = Math.PI / 180;
const up = new THREE.Vector3(
  Math.cos(CENTRE.lat * RAD) * Math.cos(CENTRE.lon * RAD),
  Math.cos(CENTRE.lat * RAD) * Math.sin(CENTRE.lon * RAD),
  Math.sin(CENTRE.lat * RAD)
);
const east = new THREE.Vector3(-Math.sin(CENTRE.lon * RAD), Math.cos(CENTRE.lon * RAD), 0);
const north = new THREE.Vector3().crossVectors(up, east);
const alongAxis = new THREE.Vector3().addScaledVector(east, Math.sin(FROM_AZIMUTH_DEG * RAD)).addScaledVector(north, Math.cos(FROM_AZIMUTH_DEG * RAD));
// Northwest of the path.
const acrossAxis = new THREE.Vector3().crossVectors(up, alongAxis);

/** A point of the run, ECEF metres: x and y are measured along the ground, which curves. */
export function placeOnEarth(xKm: number, yKm: number, zKm: number, target: THREE.Vector3): THREE.Vector3 {
  const distance = Math.hypot(xKm, yKm);
  const angle = (distance * 1000) / EARTH_RADIUS_M;
  const share = distance > 0 ? Math.sin(angle) / distance : 0;
  return target
    .copy(up)
    .multiplyScalar(Math.cos(angle))
    .addScaledVector(alongAxis, xKm * share)
    .addScaledVector(acrossAxis, yKm * share)
    .multiplyScalar(EARTH_RADIUS_M + zKm * 1000);
}

/** One moment's surface on the round Earth, with its temperatures in kelvin as aKelvin. */
export function surfaceGeometry(manifest: ChicxulubManifest, surface: Surface): THREE.BufferGeometry {
  const { packed, quads, steps } = surface;
  const [x0, y0, z0] = manifest.originKm;
  const unit = manifest.unitKm;
  const positions = new Float32Array(packed.length);
  const point = new THREE.Vector3();
  for (let i = 0; i < packed.length; i += 3) {
    placeOnEarth(x0 + packed[i] * unit, y0 + packed[i + 1] * unit, z0 + packed[i + 2] * unit, point).toArray(positions, i);
  }
  const indices = new Uint32Array((quads.length / 4) * 6);
  for (let from = 0, to = 0; from < quads.length; from += 4, to += 6) {
    indices[to] = quads[from];
    indices[to + 1] = quads[from + 1];
    indices[to + 2] = quads[from + 2];
    indices[to + 3] = quads[from];
    indices[to + 4] = quads[from + 2];
    indices[to + 5] = quads[from + 3];
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aKelvin', new THREE.BufferAttribute(Float32Array.from(steps, (step) => step * manifest.kelvinPerStep), 1));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  return geometry;
}

const SECTION_PIECES = 70;

/** The upright plane along the path that the section's picture hangs on, bent with the Earth. */
export function sectionGeometry(manifest: ChicxulubManifest): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const point = new THREE.Vector3();
  const [bottom, top] = manifest.sectionZKm;
  for (let i = 0; i <= SECTION_PIECES; i++) {
    const u = i / SECTION_PIECES;
    for (const [v, z] of [[0, bottom], [1, top]]) {
      placeOnEarth((2 * u - 1) * manifest.reachKm, 0, z, point);
      positions.push(point.x, point.y, point.z);
      uvs.push(u, v);
    }
    if (i > 0) indices.push(2 * i - 2, 2 * i, 2 * i - 1, 2 * i - 1, 2 * i, 2 * i + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

/** How a moment is named: "20 s after the impact". */
export function momentText(seconds: number | null): string {
  if (seconds === null) return 'the end of the simulation';
  if (seconds === 0) return 'the moment of impact';
  return seconds < 60 ? `${seconds} s after the impact` : `${seconds / 60} min after the impact`;
}
