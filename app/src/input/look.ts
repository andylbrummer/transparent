/**
 * First-person look controller: the camera stands where the user stands and
 * looks where the phone points.
 *
 * - Phone with a north-referenced attitude: the device pose aims the view;
 *   a one-finger drag nudges the view: across turns the heading (to correct
 *   the compass), up and down tilts it (to look past a sensor's tilt error,
 *   or up without craning).
 * - No attitude (desktop, no compass): a one-finger/mouse drag aims the view.
 * - Two-finger pinch (or +/-) zooms by narrowing the field of view; a mouse
 *   wheel or a double click zooms on what is under the cursor (zoomAt).
 * - Reset (button or R) clears the drag offset and keeps the zoom.
 *
 * World space is ECEF; the view is built in the local East-North-Up frame.
 */

import * as THREE from 'three';
import { enuBasis } from '@transparent-earth/core';
import type { DeviceAttitude, SurfacePosition } from '../sensors';
import { GROUND_EYE_M, standingPoint } from '../view/standing-place';

export const DEFAULT_FOV_DEG = 60;
/**
 * Eleven arcseconds across: where Webb's close-ups reach their own
 * resolution (order 15, about 0.03″ a tile pixel) on a phone-height
 * screen. This is a prototype for exploring, so the limit follows the
 * sharpest picture offered rather than what a gyro can hold steady;
 * the photographed sky runs out of detail at about 0.2°.
 */
export const MIN_FOV_DEG = 0.003;
export const MAX_FOV_DEG = 100;
const KEY_STEP_RAD = 0.05;
const KEY_ZOOM_FACTOR = 1.1;
const HALF_PI = Math.PI / 2;
/** Wheel travel that halves the field of view, CSS px: a mouse's notch is about 100. */
const WHEEL_PX_PER_DOUBLING = 300;
/** What Firefox calls a line, CSS px: its notch is three of them. */
const WHEEL_LINE_PX = 33;
const WHEEL_PAGE_PX = 300;
/** A trackpad pinch comes as a wheel with Ctrl held, in steps this much finer than scrolling's. */
const PINCH_GAIN = 5;
/** One wheel event zooms by no more than this many doublings, whatever a driver sends. */
const WHEEL_MAX_DOUBLINGS = 1;
/**
 * Aimed this near straight up or down (the cosine of the elevation), a zoom keeps to the view's centre, and from the
 * second on it follows the cursor fully: at the pole, holding a point off the centre would spin the whole view.
 */
const POLE_COS_CENTRE = 0.05;
const POLE_COS_CURSOR = 0.2;

/** The factor a wheel event zooms in by, above 1 for a scroll up or a trackpad's spread. */
export function wheelZoomFactor(e: Pick<WheelEvent, 'deltaY' | 'deltaMode' | 'ctrlKey'>): number {
  const px = e.deltaY * (e.deltaMode === 1 ? WHEEL_LINE_PX : e.deltaMode === 2 ? WHEEL_PAGE_PX : 1) * (e.ctrlKey ? PINCH_GAIN : 1);
  return 2 ** Math.max(-WHEEL_MAX_DOUBLINGS, Math.min(WHEEL_MAX_DOUBLINGS, -px / WHEEL_PX_PER_DOUBLING));
}

export interface LookState {
  /** Heading correction added to the compass, radians, counter-clockwise seen from above. */
  readonly headingNudgeRad: number;
  /** Tilt correction while the device aims, radians, positive up the screen: -PI/2 to PI/2. */
  readonly tiltNudgeRad: number;
  /** Manual aim without attitude: yaw counter-clockwise from north, radians. */
  readonly yawRad: number;
  /** Manual aim without attitude: elevation, -PI/2 (straight down) to PI/2. */
  readonly pitchRad: number;
  readonly fovDeg: number;
}

export const DEFAULT_LOOK_STATE: LookState = {
  headingNudgeRad: 0,
  tiltNudgeRad: 0,
  yawRad: 0,
  // Straight down: the antipode, through the core.
  pitchRad: -HALF_PI,
  fovDeg: DEFAULT_FOV_DEG,
};

export interface LookController {
  onPointerDown(id: number, x: number, y: number): void;
  /** viewportHeight scales drags so the scene follows the finger 1:1. */
  onPointerMove(id: number, x: number, y: number, viewportHeight: number): void;
  onPointerUp(id: number): void;
  onKeyDown(key: string): void;
  /**
   * Stand the camera `eyeHeightM` over `position` and aim it from `attitude` (or the manual
   * aim when null). `screenAngleDeg` is the screen's rotation from portrait.
   */
  updateCamera(
    camera: THREE.PerspectiveCamera,
    position: SurfacePosition,
    attitude: DeviceAttitude | null,
    screenAngleDeg: number,
    eyeHeightM?: number
  ): void;
  getState(): LookState;
  /**
   * Clear the drag offset - heading nudge and manual aim - so the view
   * snaps back to where the phone points. Zoom is the user's own choice
   * and is kept.
   */
  resetOffset(): void;
  /** Narrow the field of view by `factor` (above 1 zooms in), within MIN_FOV_DEG..MAX_FOV_DEG. */
  zoomIn(factor: number): void;
  /**
   * zoomIn, holding what is under the cursor where it is. The cursor is in normalized device coordinates (-1 to 1, up
   * positive). While the device aims the view, or it points nearly straight up or down, it zooms on the centre.
   */
  zoomAt(factor: number, ndcX: number, ndcY: number, aspect: number): void;
  /**
   * Aim the manual view: yaw counter-clockwise from north and elevation,
   * radians, and optionally the field of view in degrees. For scripted
   * views (screenshots, tours); a phone's attitude still overrides it.
   */
  setAim(yawRad: number, pitchRad: number, fovDeg?: number): void;
}

const DEG = Math.PI / 180;
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const X_AXIS = new THREE.Vector3(1, 0, 0);

export function createLookController(): LookController {
  let state: LookState = { ...DEFAULT_LOOK_STATE };
  let gyroActive = false;
  const pointers = new Map<number, { x: number; y: number }>();

  // Per-frame scratch, so aiming the camera never allocates.
  const east = new THREE.Vector3();
  const north = new THREE.Vector3();
  const up = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const basisQuat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const localQuat = new THREE.Quaternion();
  const stepQuat = new THREE.Quaternion();

  function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
  }

  function zoom(factor: number): void {
    state = { ...state, fovDeg: clamp(state.fovDeg * factor, MIN_FOV_DEG, MAX_FOV_DEG) };
  }

  function zoomAt(factor: number, ndcX: number, ndcY: number, aspect: number): void {
    const { yawRad, pitchRad, fovDeg } = state;
    zoom(1 / factor);
    if (gyroActive) return;
    // The cursor's direction before, as elevation and azimuth from the view's own: right x, up y, forward 1.
    const tanBefore = Math.tan((fovDeg * DEG) / 2);
    const x0 = ndcX * aspect * tanBefore;
    const y0 = ndcY * tanBefore;
    const sinElevation = (y0 * Math.cos(pitchRad) + Math.sin(pitchRad)) / Math.hypot(x0, y0, 1);
    const azimuth = -Math.atan2(x0, Math.cos(pitchRad) - y0 * Math.sin(pitchRad));
    // The aim that puts that direction back under the cursor in the new field of view.
    const tanAfter = Math.tan((state.fovDeg * DEG) / 2);
    const x1 = ndcX * aspect * tanAfter;
    const y1 = ndcY * tanAfter;
    const sinLifted = clamp((sinElevation * Math.hypot(x1, y1, 1)) / Math.hypot(y1, 1), -1, 1);
    // The cursor may be past the zenith or straight down, on the far side of the pole from the view's centre.
    // It stays on that side: near the pole the point then drifts a little, where holding it would spin the whole view.
    const lifted = pitchRad + Math.atan(y0);
    const near = Math.asin(sinLifted);
    const pitch = clamp((Math.abs(lifted) > HALF_PI ? Math.sign(lifted) * Math.PI - near : near) - Math.atan(y1), -HALF_PI, HALF_PI);
    const yawStep = azimuth + Math.atan2(x1, Math.cos(pitch) - y1 * Math.sin(pitch));
    const follow = THREE.MathUtils.smoothstep(Math.cos(pitchRad), POLE_COS_CENTRE, POLE_COS_CURSOR);
    state = {
      ...state,
      yawRad: yawRad + Math.atan2(Math.sin(yawStep), Math.cos(yawStep)) * follow,
      pitchRad: pitchRad + (pitch - pitchRad) * follow,
    };
  }

  /** Turn the view by a scene displacement, in radians, that follows the finger. */
  function turn(dxRad: number, dyRad: number): void {
    if (gyroActive) {
      state = {
        ...state,
        headingNudgeRad: state.headingNudgeRad + dxRad,
        tiltNudgeRad: clamp(state.tiltNudgeRad + dyRad, -HALF_PI, HALF_PI),
      };
    } else {
      state = {
        ...state,
        yawRad: state.yawRad + dxRad,
        pitchRad: clamp(state.pitchRad + dyRad, -HALF_PI, HALF_PI),
      };
    }
  }

  function resetOffset(): void {
    state = { ...DEFAULT_LOOK_STATE, fovDeg: state.fovDeg };
  }

  function pinchDistance(): number {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  return {
    onPointerDown(id, x, y) {
      pointers.set(id, { x, y });
    },

    onPointerMove(id, x, y, viewportHeight) {
      const previous = pointers.get(id);
      if (!previous) return;
      if (pointers.size === 1) {
        const radPerPixel = (state.fovDeg * DEG) / viewportHeight;
        turn((x - previous.x) * radPerPixel, (y - previous.y) * radPerPixel);
        pointers.set(id, { x, y });
      } else if (pointers.size === 2) {
        const before = pinchDistance();
        pointers.set(id, { x, y });
        const after = pinchDistance();
        // Fingers apart -> narrower field of view -> magnified.
        if (before > 0 && after > 0) zoom(before / after);
      } else {
        pointers.set(id, { x, y });
      }
    },

    onPointerUp(id) {
      pointers.delete(id);
    },

    onKeyDown(key) {
      switch (key) {
        case 'ArrowLeft':
          turn(KEY_STEP_RAD, 0);
          break;
        case 'ArrowRight':
          turn(-KEY_STEP_RAD, 0);
          break;
        case 'ArrowUp':
          turn(0, KEY_STEP_RAD);
          break;
        case 'ArrowDown':
          turn(0, -KEY_STEP_RAD);
          break;
        case '+':
        case '=':
          zoom(1 / KEY_ZOOM_FACTOR);
          break;
        case '-':
        case '_':
          zoom(KEY_ZOOM_FACTOR);
          break;
        case 'r':
        case 'R':
          resetOffset();
          break;
      }
    },

    updateCamera(camera, position, attitude, screenAngleDeg, eyeHeightM = GROUND_EYE_M) {
      gyroActive = attitude !== null;

      const enu = enuBasis({ lat: position.lat, lon: position.lon, alt: 0 });
      east.set(enu.e.x, enu.e.y, enu.e.z);
      north.set(enu.n.x, enu.n.y, enu.n.z);
      up.set(enu.u.x, enu.u.y, enu.u.z);
      standingPoint(up, eyeHeightM, camera.position);
      basisQuat.setFromRotationMatrix(basis.makeBasis(east, north, up));

      if (attitude) {
        // W3C device frame in ENU: Rz(alpha)·Rx(beta)·Ry(gamma). The camera
        // shares the device axes (looks out the back along -Z, +Y toward the
        // top edge), then rolls with the screen and takes the nudges: the tilt
        // about the screen's own horizontal, the heading about the local up.
        euler.set(attitude.beta * DEG, attitude.gamma * DEG, attitude.alpha * DEG, 'ZXY');
        localQuat.setFromEuler(euler);
        localQuat.multiply(stepQuat.setFromAxisAngle(Z_AXIS, -screenAngleDeg * DEG));
        localQuat.multiply(stepQuat.setFromAxisAngle(X_AXIS, state.tiltNudgeRad));
        localQuat.premultiply(stepQuat.setFromAxisAngle(Z_AXIS, state.headingNudgeRad));
      } else {
        // Rx(PI/2) turns a down-looking camera to face north on the horizon.
        localQuat.setFromAxisAngle(X_AXIS, HALF_PI + state.pitchRad);
        localQuat.premultiply(stepQuat.setFromAxisAngle(Z_AXIS, state.yawRad));
      }
      camera.quaternion.copy(basisQuat).multiply(localQuat);

      if (camera.fov !== state.fovDeg) {
        camera.fov = state.fovDeg;
        camera.updateProjectionMatrix();
      }
    },

    getState() {
      return state;
    },

    resetOffset,
    zoomIn(factor) {
      zoom(1 / factor);
    },
    zoomAt,

    setAim(yawRad, pitchRad, fovDeg) {
      state = {
        ...state,
        yawRad,
        pitchRad: clamp(pitchRad, -HALF_PI, HALF_PI),
        fovDeg: fovDeg === undefined ? state.fovDeg : clamp(fovDeg, MIN_FOV_DEG, MAX_FOV_DEG),
      };
    },
  };
}
