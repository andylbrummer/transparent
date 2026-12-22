/**
 * Shue et al.'s magnetopause as a wire cage: a bullet nose sunward, flaring back into a tail that is cut off at
 * TAIL_ANGLE. Shared by the magnetopause of now and those of past storms.
 */

import * as THREE from 'three';
import { EARTH_RADIUS_M } from '@transparent-earth/core';
import { SpaceLines } from '../../render/space-lines';
import type { SkyUniforms } from '../types';
import { shueRadius, type shueMagnetopause } from './space-weather';

const MERIDIANS = 24;
const STEPS = 56;
const RINGS = 9;
const RING_SEGMENTS = 64;
/** The tail is drawn out to this angle from the Sun's direction: about 40 Earth radii downwind. */
const TAIL_ANGLE = (148 * Math.PI) / 180;
const X = new THREE.Vector3(1, 0, 0);

export class MagnetopauseCage {
  private readonly lines: SpaceLines;

  /** For a parent with inertial axes. */
  constructor(name: string, color: readonly [number, number, number], uniforms: SkyUniforms) {
    const vertices = 2 * (MERIDIANS * STEPS + RINGS * RING_SEGMENTS);
    const colors = new Float32Array(vertices * 3);
    for (let v = 0; v < vertices; v++) colors.set(color, v * 3);
    this.lines = new SpaceLines(new Float32Array(vertices * 3), colors, new Float32Array(vertices), uniforms, { name, dynamic: true });
  }

  get object(): THREE.Object3D {
    return this.lines.object;
  }

  build(model: ReturnType<typeof shueMagnetopause>): void {
    const positions = this.lines.positions;
    const alphas = this.lines.alphas;
    let v = 0;
    const put = (theta: number, phi: number): void => {
      const r = shueRadius(model, theta) * EARTH_RADIUS_M;
      const sin = Math.sin(theta);
      positions.setXYZ(v, r * Math.cos(theta), r * sin * Math.cos(phi), r * sin * Math.sin(phi));
      // Strong at the nose, thinning down the tail.
      alphas.setX(v, 0.85 * (1 - 0.8 * (theta / TAIL_ANGLE)));
      v++;
    };
    for (let m = 0; m < MERIDIANS; m++) {
      const phi = (m / MERIDIANS) * 2 * Math.PI;
      for (let i = 0; i < STEPS; i++) {
        put((i / STEPS) * TAIL_ANGLE, phi);
        put(((i + 1) / STEPS) * TAIL_ANGLE, phi);
      }
    }
    for (let ring = 1; ring <= RINGS; ring++) {
      const theta = (ring / RINGS) * TAIL_ANGLE;
      for (let i = 0; i < RING_SEGMENTS; i++) {
        put(theta, (i / RING_SEGMENTS) * 2 * Math.PI);
        put(theta, ((i + 1) / RING_SEGMENTS) * 2 * Math.PI);
      }
    }
    positions.needsUpdate = true;
    alphas.needsUpdate = true;
  }

  /** Point the nose along `sunDir`, a unit vector in the parent's axes. */
  face(sunDir: THREE.Vector3): void {
    this.lines.object.quaternion.setFromUnitVectors(X, sunDir);
  }

  dispose(): void {
    this.lines.dispose();
  }
}
