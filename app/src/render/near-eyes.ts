/**
 * Brings the viewer's two eyes closer together for one near thing.
 *
 * Standing on the ground, the eyes are set far enough apart to see the planet in depth, and what is within a few
 * kilometres - hills, the faults and earthquakes under them - would be doubled. For those the eyes are brought in to
 * nearBaselineM, by moving the thing in view space. Outside the viewer it does nothing.
 */

import * as THREE from 'three';
import { EARTH_RADIUS_M } from '@transparent-earth/core';
import { nearBaselineM, stereoBaselineM } from './stereo';

/** GLSL, for a vertex shader: `viewPosition.xyz += uEyeShift;` */
export const EYE_SHIFT_GLSL = 'uniform vec3 uEyeShift;';

export class NearEyes {
  /** One object, shared by every material drawn with it. */
  readonly uEyeShift = { value: new THREE.Vector3() };
  private readonly head = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  /** The share of each eye's distance from the head that is taken off. */
  private inBy = 0;

  /** Once a frame, with the head's camera. */
  update(head: THREE.PerspectiveCamera, inViewer: boolean): void {
    this.head.copy(head.position);
    const heightM = head.position.length() - EARTH_RADIUS_M;
    this.inBy = inViewer ? 1 - nearBaselineM(heightM) / stereoBaselineM(heightM) : 0;
  }

  /** Works the shift out for each eye, as `object` is drawn once for each. */
  attach(object: THREE.Object3D): void {
    object.onBeforeRender = (_renderer, _scene, camera, _geometry, material) => {
      this.uEyeShift.value.setFromMatrixPosition(camera.matrixWorld).sub(this.head).multiplyScalar(this.inBy);
      this.uEyeShift.value.applyQuaternion(this.turn.setFromRotationMatrix(camera.matrixWorld).invert());
      (material as THREE.ShaderMaterial).uniformsNeedUpdate = true;
    };
  }
}
