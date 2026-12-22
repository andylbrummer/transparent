import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { EARTH_RADIUS_M } from '@transparent-earth/core';
import { GROUND_EYE_M } from '../view/standing-place';
import { CARDBOARD_BASELINE_M, CARDBOARD_CONVERGENCE_M, StereoRig, disparityRad, nearBaselineM, stereoBaselineM } from './stereo';

const DEG = 180 / Math.PI;

/** A head standing at the north pole, looking level along +x, rolled clockwise by `rollDeg`. */
function headCamera(rollDeg = 0): THREE.PerspectiveCamera {
  const head = new THREE.PerspectiveCamera(60, 2, 0.1, 1e9);
  head.position.set(0, 0, EARTH_RADIUS_M + GROUND_EYE_M);
  head.up.set(0, 0, 1);
  head.lookAt(1e6, 0, EARTH_RADIUS_M + GROUND_EYE_M);
  head.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -rollDeg / DEG));
  head.updateMatrixWorld();
  return head;
}

describe('disparityRad', () => {
  it('is zero where the eyes converge, crossed nearer and uncrossed beyond', () => {
    expect(disparityRad(CARDBOARD_CONVERGENCE_M)).toBeCloseTo(0, 12);
    expect(disparityRad(1_000_000) * DEG).toBeCloseTo(1.72, 2);
    // The antipode: the farthest the view ever reaches, gently behind the screen.
    expect(disparityRad(12_742_000) * DEG).toBeCloseTo(-0.39, 2);
  });
});

describe('stereoBaselineM', () => {
  it('sets the eyes for the planet on the ground, and for what is round them off it', () => {
    expect(stereoBaselineM(1.5)).toBe(CARDBOARD_BASELINE_M);
    for (const heightM of [1_000, -10_000, 100_000, -300_000]) expect(stereoBaselineM(heightM)).toBeCloseTo(nearBaselineM(heightM), 6);
    expect(stereoBaselineM(3_000_000)).toBe(CARDBOARD_BASELINE_M);
  });

  it('brings something as far off as the ground a few degrees out of the screen, never double', () => {
    for (const heightM of [-1_000, -10_000, 30_000]) {
      const baseline = stereoBaselineM(heightM);
      const disparity = disparityRad(Math.abs(heightM), baseline, 100 * baseline) * DEG;
      expect(disparity).toBeGreaterThan(1);
      expect(disparity).toBeLessThan(3);
    }
  });
});

describe('StereoRig', () => {
  it('sets the eyes a baseline apart along the head right, looking parallel', () => {
    const head = headCamera();
    const rig = new StereoRig();
    rig.update(head, 600, 1080, 400);

    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(head.quaternion);
    const between = rig.right.position.clone().sub(rig.left.position);
    expect(between.length() / CARDBOARD_BASELINE_M).toBeCloseTo(1, 5);
    expect(between.normalize().dot(right)).toBeCloseTo(1, 9);
    for (const eye of [rig.left, rig.right]) expect(eye.quaternion.angleTo(head.quaternion)).toBeCloseTo(0, 9);
    expect(rig.left.aspect).toBeCloseTo(600 / 1080, 9);
  });

  it('lands the point at the convergence distance on spots the image spacing apart, either side of the middle', () => {
    const head = headCamera();
    const rig = new StereoRig();
    const eyeWidth = 600;
    const spacingPx = 400;
    rig.update(head, eyeWidth, 1080, spacingPx);

    const ahead = new THREE.Vector3(0, 0, -CARDBOARD_CONVERGENCE_M).applyQuaternion(head.quaternion).add(head.position);
    // CSS px across the whole screen: the right eye's viewport starts at eyeWidth.
    const screenX = (eye: THREE.PerspectiveCamera, x0: number): number => x0 + ((ahead.clone().project(eye).x + 1) / 2) * eyeWidth;
    expect(screenX(rig.left, 0)).toBeCloseTo(eyeWidth - spacingPx / 2, 3);
    expect(screenX(rig.right, eyeWidth)).toBeCloseTo(eyeWidth + spacingPx / 2, 3);
    // Not exactly level: held at the head's height, each eye sits 31 m lower on the curve, about 8 µrad.
    expect(ahead.clone().project(rig.left).y).toBeCloseTo(0, 4);
  });

  it('keeps both eyes at the head height when the head rolls, so neither is under the ground', () => {
    const head = headCamera(2);
    const rig = new StereoRig();
    rig.update(head, 600, 1080, 400);

    const headRadius = head.position.length();
    for (const eye of [rig.left, rig.right]) {
      expect(eye.position.length() - headRadius).toBeCloseTo(0, 4);
    }
    const between = rig.right.position.clone().sub(rig.left.position);
    expect(between.length() / CARDBOARD_BASELINE_M).toBeCloseTo(Math.cos(2 / DEG), 5);
  });

  it('renders each eye into its own half of the canvas', () => {
    const viewports: number[][] = [];
    const scissors: number[][] = [];
    const rendered: string[] = [];
    const renderer = {
      setScissorTest: () => undefined,
      setViewport: (x: number, y: number, w: number, h: number) => viewports.push([x, y, w, h]),
      setScissor: (x: number, y: number, w: number, h: number) => scissors.push([x, y, w, h]),
      render: (_scene: THREE.Scene, camera: THREE.Camera) => rendered.push(camera.name),
    } as unknown as THREE.WebGLRenderer;
    const rig = new StereoRig();
    const before: string[] = [];
    rig.render(renderer, new THREE.Scene(), 1201, 540, (eye) => before.push(eye.name));

    expect(before).toEqual(['left-eye', 'right-eye']);
    expect(rendered).toEqual(['left-eye', 'right-eye']);
    expect(scissors).toEqual([
      [0, 0, 600, 540],
      [600, 0, 600, 540],
    ]);
    // Leaves the full canvas viewport for whatever draws next.
    expect(viewports.at(-1)).toEqual([0, 0, 1201, 540]);
  });
});
