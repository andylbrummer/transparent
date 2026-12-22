import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { EARTH_RADIUS_M, enuBasis } from '@transparent-earth/core';
import { createLookController, DEFAULT_FOV_DEG, MAX_FOV_DEG, MIN_FOV_DEG, wheelZoomFactor } from './look';
import { GROUND_EYE_M } from '../view/standing-place';

const AUSTIN = { lat: 30.2672, lon: -97.7431 };
const enu = enuBasis({ ...AUSTIN, alt: 0 });
const EAST = new THREE.Vector3(enu.e.x, enu.e.y, enu.e.z);
const NORTH = new THREE.Vector3(enu.n.x, enu.n.y, enu.n.z);
const UP = new THREE.Vector3(enu.u.x, enu.u.y, enu.u.z);

function forward(camera: THREE.Camera): THREE.Vector3 {
  return new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
}

function cameraUp(camera: THREE.Camera): THREE.Vector3 {
  return new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
}

function expectDirection(actual: THREE.Vector3, expected: THREE.Vector3): void {
  expect(actual.angleTo(expected)).toBeLessThan(1e-6);
}

describe('createLookController', () => {
  it('stands the camera at eye height above the user', () => {
    const look = createLookController();
    const camera = new THREE.PerspectiveCamera();
    look.updateCamera(camera, AUSTIN, null, 0);

    expect(camera.position.length()).toBeCloseTo(EARTH_RADIUS_M + GROUND_EYE_M, 3);
    expectDirection(camera.position.clone(), UP);
  });

  it('looks straight down at the antipode before any input', () => {
    const look = createLookController();
    const camera = new THREE.PerspectiveCamera();
    look.updateCamera(camera, AUSTIN, null, 0);

    expectDirection(forward(camera), UP.clone().negate());
  });

  it('looks where an upright phone points', () => {
    const look = createLookController();
    const camera = new THREE.PerspectiveCamera();

    look.updateCamera(camera, AUSTIN, { alpha: 0, beta: 90, gamma: 0 }, 0);
    expectDirection(forward(camera), NORTH);
    expectDirection(cameraUp(camera), UP);

    // alpha 90 = heading 270: the back camera faces west.
    look.updateCamera(camera, AUSTIN, { alpha: 90, beta: 90, gamma: 0 }, 0);
    expectDirection(forward(camera), EAST.clone().negate());
  });

  it('looks down through the Earth when the phone lies face up', () => {
    const look = createLookController();
    const camera = new THREE.PerspectiveCamera();
    look.updateCamera(camera, AUSTIN, { alpha: 0, beta: 0, gamma: 0 }, 0);

    expectDirection(forward(camera), UP.clone().negate());
    expectDirection(cameraUp(camera), NORTH);
  });

  it('rolls with a landscape screen without changing where it looks', () => {
    const look = createLookController();
    const camera = new THREE.PerspectiveCamera();
    look.updateCamera(camera, AUSTIN, { alpha: 0, beta: 90, gamma: 0 }, 90);

    expectDirection(forward(camera), NORTH);
    // Angle 90 = device turned counter-clockwise, so content-up is the
    // device's right edge (+X), which faces east in this pose.
    expectDirection(cameraUp(camera), EAST);
  });

  it('nudges heading with a horizontal drag while the gyro aims', () => {
    const look = createLookController();
    const camera = new THREE.PerspectiveCamera();
    const upright = { alpha: 0, beta: 90, gamma: 0 };
    look.updateCamera(camera, AUSTIN, upright, 0);

    // Drag right by the full viewport height = one field of view.
    look.onPointerDown(1, 0, 400);
    look.onPointerMove(1, 800, 400, 800);
    look.onPointerUp(1);
    look.updateCamera(camera, AUSTIN, upright, 0);

    // Scene follows the finger right, so the view turns left: north -> 60° west of north.
    const expected = NORTH.clone().applyAxisAngle(UP, (DEFAULT_FOV_DEG * Math.PI) / 180);
    expectDirection(forward(camera), expected);
    expect(look.getState().pitchRad).toBe(-Math.PI / 2);
  });

  it('tilts with a vertical drag while the gyro aims, and resets', () => {
    const look = createLookController();
    const camera = new THREE.PerspectiveCamera();
    const upright = { alpha: 0, beta: 90, gamma: 0 };
    look.updateCamera(camera, AUSTIN, upright, 0);

    // Drag down by half the viewport height = half a field of view: the scene follows the finger, the view tilts up.
    look.onPointerDown(1, 0, 0);
    look.onPointerMove(1, 0, 400, 800);
    look.onPointerUp(1);
    look.updateCamera(camera, AUSTIN, upright, 0);
    const tilt = (DEFAULT_FOV_DEG * Math.PI) / 180 / 2;
    expectDirection(forward(camera), NORTH.clone().applyAxisAngle(EAST, tilt));
    expect(look.getState().tiltNudgeRad).toBeCloseTo(tilt, 9);

    // The tilt is the screen’s: held landscape, a drag down tilts the view toward the screen’s top, which faces east.
    look.resetOffset();
    look.onPointerDown(1, 0, 0);
    look.onPointerMove(1, 0, 400, 800);
    look.updateCamera(camera, AUSTIN, upright, 90);
    expectDirection(forward(camera), NORTH.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(EAST, Math.sin(tilt)));

    look.resetOffset();
    look.updateCamera(camera, AUSTIN, upright, 0);
    expectDirection(forward(camera), NORTH);
  });

  it('aims with a drag when there is no attitude', () => {
    const look = createLookController();
    const camera = new THREE.PerspectiveCamera();
    look.updateCamera(camera, AUSTIN, null, 0);

    // Drag down by 1.5 fields of view: from straight down up to the horizon.
    look.onPointerDown(1, 0, 0);
    look.onPointerMove(1, 0, 1200, 800);
    look.updateCamera(camera, AUSTIN, null, 0);

    expectDirection(forward(camera), NORTH);
  });

  it('zooms in when two fingers spread', () => {
    const look = createLookController();
    look.onPointerDown(1, 100, 100);
    look.onPointerDown(2, 200, 100);
    look.onPointerMove(2, 300, 100, 800);

    expect(look.getState().fovDeg).toBeCloseTo(DEFAULT_FOV_DEG / 2, 9);
    const camera = new THREE.PerspectiveCamera();
    look.updateCamera(camera, AUSTIN, null, 0);
    expect(camera.fov).toBeCloseTo(DEFAULT_FOV_DEG / 2, 9);
  });

  it('zooms by a factor asked for, in and out, within the same limits', () => {
    const look = createLookController();
    look.zoomIn(2);
    expect(look.getState().fovDeg).toBeCloseTo(DEFAULT_FOV_DEG / 2, 9);
    look.zoomIn(1 / 2);
    expect(look.getState().fovDeg).toBeCloseTo(DEFAULT_FOV_DEG, 9);
    look.zoomIn(1e-6);
    expect(look.getState().fovDeg).toBe(MAX_FOV_DEG);
  });

  /** The world direction under a point of the screen, in normalized device coordinates. */
  function under(look: ReturnType<typeof createLookController>, x: number, y: number, aspect: number): THREE.Vector3 {
    const camera = new THREE.PerspectiveCamera(60, aspect);
    look.updateCamera(camera, AUSTIN, null, 0);
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    return new THREE.Vector3(x * aspect * tan, y * tan, -1).normalize().applyQuaternion(camera.quaternion);
  }

  it('holds what is under the cursor while it zooms, in and out', () => {
    for (const pitchDeg of [-40, -20, 0, 25, 40]) {
      for (const [x, y] of [[0.7, 0.5], [-0.9, -0.8], [0, 0.6], [0.4, 0]]) {
        for (const factor of [1.3, 4, 1 / 1.3]) {
          const look = createLookController();
          look.setAim(0.8, THREE.MathUtils.degToRad(pitchDeg), 50);
          const before = under(look, x, y, 1.6);
          look.zoomAt(factor, x, y, 1.6);
          expect(look.getState().fovDeg).toBeCloseTo(50 / factor, 9);
          expectDirection(under(look, x, y, 1.6), before);
        }
      }
    }
  });

  it('comes as near as it can where no level view has the point so far to the side', () => {
    // Zooming out by the zenith: the point is higher than anything at the cursor's distance from the middle can be.
    const look = createLookController();
    look.setAim(0.8, THREE.MathUtils.degToRad(75), 50);
    const before = under(look, 0.7, 0.5, 1.6);
    look.zoomAt(1 / 1.3, 0.7, 0.5, 1.6);
    const missDeg = THREE.MathUtils.radToDeg(under(look, 0.7, 0.5, 1.6).angleTo(before));
    // The least any pitch leaves, found by trying them all.
    expect(missDeg).toBeCloseTo(7.191, 2);
  });

  it('zooms on the centre when aimed straight down, or by the device', () => {
    const down = createLookController();
    down.zoomAt(2, 0.8, 0.3, 1.6);
    expect(down.getState()).toMatchObject({ yawRad: 0, pitchRad: -Math.PI / 2, fovDeg: DEFAULT_FOV_DEG / 2 });

    const held = createLookController();
    held.updateCamera(new THREE.PerspectiveCamera(), AUSTIN, { alpha: 0, beta: 90, gamma: 0 } as never, 0);
    const before = held.getState();
    held.zoomAt(2, 0.8, 0.3, 1.6);
    expect(held.getState()).toEqual({ ...before, fovDeg: DEFAULT_FOV_DEG / 2 });
  });

  it('reads a wheel in pixels, lines and a trackpad pinch, and caps a wild one', () => {
    const wheel = (deltaY: number, deltaMode = 0, ctrlKey = false): number => wheelZoomFactor({ deltaY, deltaMode, ctrlKey });
    expect(wheel(-300)).toBeCloseTo(2, 9);
    expect(wheel(-100) * wheel(100)).toBeCloseTo(1, 9);
    expect(wheel(-3, 1)).toBeCloseTo(wheel(-99), 9);
    expect(wheel(-10, 0, true)).toBeCloseTo(wheel(-50), 9);
    expect(wheel(-1e6)).toBe(2);
  });

  it('stops zooming at eleven arcseconds in and a hundred degrees out', () => {
    const look = createLookController();
    for (let i = 0; i < 200; i++) look.onKeyDown('+');
    expect(look.getState().fovDeg).toBe(MIN_FOV_DEG);
    expect(MIN_FOV_DEG).toBe(0.003);
    for (let i = 0; i < 200; i++) look.onKeyDown('-');
    expect(look.getState().fovDeg).toBe(MAX_FOV_DEG);
  });

  it('does not turn while two fingers pinch', () => {
    const look = createLookController();
    look.onPointerDown(1, 100, 100);
    look.onPointerDown(2, 200, 100);
    look.onPointerMove(2, 300, 140, 800);

    expect(look.getState().yawRad).toBe(0);
    expect(look.getState().pitchRad).toBe(-Math.PI / 2);
  });

  it('snaps a nudged heading back to the compass, keeping the zoom', () => {
    const look = createLookController();
    const camera = new THREE.PerspectiveCamera();
    const upright = { alpha: 0, beta: 90, gamma: 0 };
    look.updateCamera(camera, AUSTIN, upright, 0);
    look.onPointerDown(1, 0, 400);
    look.onPointerMove(1, 300, 400, 800);
    look.onPointerUp(1);
    look.onKeyDown('+');
    const zoomed = look.getState().fovDeg;

    look.resetOffset();
    look.updateCamera(camera, AUSTIN, upright, 0);

    expectDirection(forward(camera), NORTH);
    expect(look.getState().headingNudgeRad).toBe(0);
    expect(look.getState().fovDeg).toBe(zoomed);
    expect(zoomed).toBeLessThan(DEFAULT_FOV_DEG);
  });

  it('resets the manual aim with R', () => {
    const look = createLookController();
    look.onKeyDown('ArrowUp');
    look.onKeyDown('ArrowLeft');
    look.onKeyDown('r');

    expect(look.getState().yawRad).toBe(0);
    expect(look.getState().pitchRad).toBe(-Math.PI / 2);
  });
});
