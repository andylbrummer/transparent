import * as THREE from 'three';
import { describe, it, expect } from 'vitest';
import { EARTH_RADIUS_M } from '@transparent-earth/core';
import { NearEyes } from './near-eyes';
import { nearBaselineM, stereoBaselineM } from './stereo';

describe('NearEyes', () => {
  const head = new THREE.PerspectiveCamera();
  head.position.set(EARTH_RADIUS_M + 2, 0, 0);
  const shiftFor = (inViewer: boolean): THREE.Vector3 => {
    const eyes = new NearEyes();
    const object = new THREE.Object3D();
    eyes.attach(object);
    eyes.update(head, inViewer);
    const eye = new THREE.PerspectiveCamera();
    eye.position.copy(head.position).add(new THREE.Vector3(0, stereoBaselineM(2) / 2, 0));
    eye.updateMatrixWorld();
    const material = new THREE.ShaderMaterial();
    object.onBeforeRender(null as never, null as never, eye, null as never, material, null as never);
    return eyes.uEyeShift.value.clone();
  };

  it('leaves the eye half the near spacing from the head', () => {
    const left = stereoBaselineM(2) / 2 - shiftFor(true).length();
    expect(left).toBeCloseTo(nearBaselineM(2) / 2, 3);
  });

  it('does nothing outside the viewer', () => {
    expect(shiftFor(false).length()).toBe(0);
  });
});
