/** The Sun as it swells into a red giant, as large as it would look from the Earth's present distance: one disc inside the other. */

import { AU_KM, sunGeocentricAu } from '@transparent-earth/core';
import * as THREE from 'three';
import { RENDER_ORDER } from '../../render/order';
import { SkyLines } from '../../render/sky-points';
import { MovingLabel } from '../sun/moving-label';
import type { LayerContext, LayerInstance } from '../types';

const SUN_RADIUS_KM = 695_700;
/** How many times as wide as today. The model's peak, 256, would have the Earth inside it. */
export const SIZES = [10, 50, 100, 150] as const;
export const PEAK_SIZE = 256;

/** Half the angle the Sun would fill, radians, `times` as wide as today and 1 au away; null once it reaches that far. */
export function angularRadius(times: number): number | null {
  const sin = (times * SUN_RADIUS_KM) / AU_KM;
  return sin < 1 ? Math.asin(sin) : null;
}

const STEPS = 180;
const RINGS = 12;

/** A point `angle` from +z, at turn `turn`. */
const onSphere = (angle: number, turn: number): [number, number, number] => [Math.sin(angle) * Math.cos(turn), Math.sin(angle) * Math.sin(turn), Math.cos(angle)];

/** The disc within `angle` of +z as triangles, in rings, so that a wide one follows the sphere. */
function discTriangles(angle: number, out: number[]): void {
  for (let r = 0; r < RINGS; r++) {
    for (let i = 0; i < STEPS; i++) {
      const [a0, a1] = [(r / RINGS) * angle, ((r + 1) / RINGS) * angle];
      const [t0, t1] = [(i / STEPS) * 2 * Math.PI, ((i + 1) / STEPS) * 2 * Math.PI];
      out.push(...onSphere(a0, t0), ...onSphere(a1, t0), ...onSphere(a1, t1), ...onSphere(a0, t0), ...onSphere(a1, t1), ...onSphere(a0, t1));
    }
  }
}

export function createRedGiantLayer(context: LayerContext): LayerInstance {
  const angles = SIZES.map((times) => angularRadius(times) as number);
  const triangles: number[] = [];
  const edges: number[] = [];
  for (const angle of angles) {
    discTriangles(angle, triangles);
    for (let i = 0; i < STEPS; i++) edges.push(...onSphere(angle, (i / STEPS) * 2 * Math.PI), ...onSphere(angle, ((i + 1) / STEPS) * 2 * Math.PI));
  }
  const { uObserverUp, uHorizonSin, uBelowHorizon } = context.skyUniforms;
  const material = new THREE.ShaderMaterial({
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = mat3(modelMatrix) * position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uObserverUp;
      uniform float uHorizonSin;
      uniform float uBelowHorizon;
      varying vec3 vWorldDir;
      void main() {
        float above = step(uHorizonSin, dot(normalize(vWorldDir), uObserverUp));
        gl_FragColor = vec4(1.0, 0.36, 0.12, 0.16 * mix(uBelowHorizon, 1.0, above));
      }
    `,
    uniforms: { uObserverUp, uHorizonSin, uBelowHorizon },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(triangles), 3));
  const discs = new THREE.Mesh(geometry, material);
  discs.name = 'red-giant-discs';
  discs.frustumCulled = false;
  discs.renderOrder = RENDER_ORDER.sky;
  const rims = new SkyLines(new Float32Array(edges), 0xff9a5a, 0.9, context.skyUniforms, 'red-giant-rims');

  const group = new THREE.Group();
  group.name = 'sun-red-giant';
  group.add(discs, rims.object);
  context.skyRoot.add(group);

  const names = SIZES.map((times, i) => {
    const name = new MovingLabel(context, 6.3, { fontPx: 12, color: '#ffc9a0', bold: true }, i);
    name.set(`${times} times today’s size`, 6);
    return name;
  });
  const sun = new THREE.Vector3();
  const north = new THREE.Vector3();
  const Z = new THREE.Vector3(0, 0, 1);

  return {
    setVisible(visible) {
      group.visible = visible;
      for (const name of names) name.setVisible(visible);
    },
    update(frame) {
      sun.fromArray(sunGeocentricAu(frame.date)).normalize();
      group.quaternion.setFromUnitVectors(Z, sun);
      // Each name on the northern rim of its disc, just inside.
      north.copy(Z).addScaledVector(sun, -Z.dot(sun)).normalize();
      names.forEach((name, i) => name.position.copy(sun).multiplyScalar(Math.cos(angles[i])).addScaledVector(north, Math.sin(angles[i])));
      context.setStatus(`at its peak, ${PEAK_SIZE} times: past the Earth’s orbit`, 'info');
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      rims.dispose();
      for (const name of names) name.dispose();
      group.removeFromParent();
    },
  };
}
