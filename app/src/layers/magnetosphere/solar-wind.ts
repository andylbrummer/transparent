/**
 * The solar wind arriving at the Earth: streaks that run straight out from
 * the Sun at the speed SWPC measures now, as many as it measures protons,
 * to the bow shock, where the wind is suddenly slowed and turned aside.
 *
 * The shock is a MODEL surface: Jelínek et al. (2012). What the wind does
 * inside it, round the magnetopause, is not drawn. Nor is the 4° by which
 * the Earth's own motion makes the wind seem to come from the Sun's west.
 */

import * as THREE from 'three';
import { EARTH_RADIUS_M, sunGeocentricAu } from '@transparent-earth/core';
import { SpaceLines, skyDirectionOf } from '../../render/space-lines';
import { MovingLabel } from '../sun/moving-label';
import type { LayerContext, LayerInstance } from '../types';
import { dynamicPressureNPa, readingStatus, type SolarWind } from './space-weather';
import { createWindFeed } from './wind-feed';

/** The wind is drawn in a round beam this wide about the line to the Sun, between these distances along it: Earth radii. */
const BEAM_RADIUS = 32;
const BEAM_FROM = 60;
const BEAM_TO = -40;
/** The clock of the streaks against the real one, and how much real travel one streak is long. The caption gives both. */
export const SPEED_UP = 60;
export const STREAK_SECONDS = 120;
/** Streaks for each proton per cm³, and the most there are: past MAX_STREAKS / STREAKS_PER_CM3 no more are added. */
const STREAKS_PER_CM3 = 100;
export const MAX_STREAKS = 3000;
const EARTH_RADIUS_KM = EARTH_RADIUS_M / 1000;

const SHOCK_MERIDIANS = 16;
const SHOCK_STEPS = 32;
const SHOCK_RINGS = 6;
const RING_SEGMENTS = 64;
const WIND_COLOR = [1, 0.93, 0.7] as const;
/** The other planets' bow shocks are this colour too. */
const SHOCK_COLOR = [0.75, 0.65, 1] as const;
const SUN_INTERVAL_MS = 1000;
const STATUS_INTERVAL_MS = 1000;

/**
 * Distance of the bow shock's nose, Earth radii, for a dynamic pressure in
 * nPa: Jelínek, Němeček and Šafránková (2012), doi:10.1029/2011JA017252.
 */
export function bowShockNose(pressureNPa: number): number {
  return 15.02 * pressureNPa ** (-1 / 6.55);
}

/** Where along the line to the Sun that model's surface is, `rho` Earth radii off the line: a paraboloid, narrowed by its factor 1.17. */
export function bowShockX(nose: number, rho: number): number {
  return nose - (1.17 * rho) ** 2 / (4 * nose);
}

export function streakCount(densityCm3: number): number {
  return Math.min(MAX_STREAKS, Math.round(densityCm3 * STREAKS_PER_CM3));
}

/** Low-discrepancy fractions, so that the beam is even and the same every time. */
const fraction = (i: number, irrational: number): number => (0.5 + i * irrational) % 1;

/**
 * Writes the streaks at `realSeconds` of the wind's own time into
 * `positions`: x toward the Sun, metres, two points each, both in one
 * place for a streak the shock has swallowed.
 */
export function placeStreaks(positions: Float32Array, wind: Pick<SolarWind, 'speedKmS' | 'densityCm3'>, nose: number, realSeconds: number): void {
  const count = streakCount(wind.densityCm3);
  const radiiPerSecond = wind.speedKmS / EARTH_RADIUS_KM;
  const length = radiiPerSecond * STREAK_SECONDS;
  const span = BEAM_FROM - BEAM_TO;
  for (let i = 0; i < count; i++) {
    const rho = BEAM_RADIUS * Math.sqrt(fraction(i, 0.7548776662));
    const phi = 2 * Math.PI * fraction(i, 0.5698402910);
    const head = BEAM_FROM - ((fraction(i, 0.6180339887) * span + radiiPerSecond * realSeconds) % span);
    const shock = bowShockX(nose, rho);
    const from = Math.max(shock, head);
    const to = Math.max(shock, Math.min(BEAM_FROM, head + length));
    const y = rho * Math.cos(phi) * EARTH_RADIUS_M;
    const z = rho * Math.sin(phi) * EARTH_RADIUS_M;
    positions.set([from * EARTH_RADIUS_M, y, z, to * EARTH_RADIUS_M, y, z], i * 6);
  }
}

function shockPositions(positions: Float32Array, nose: number): void {
  let v = 0;
  const put = (rho: number, phi: number): void => {
    positions[v++] = bowShockX(nose, rho) * EARTH_RADIUS_M;
    positions[v++] = rho * Math.cos(phi) * EARTH_RADIUS_M;
    positions[v++] = rho * Math.sin(phi) * EARTH_RADIUS_M;
  };
  for (let m = 0; m < SHOCK_MERIDIANS; m++) {
    const phi = (m / SHOCK_MERIDIANS) * 2 * Math.PI;
    for (let i = 0; i < SHOCK_STEPS; i++) {
      put((i / SHOCK_STEPS) * BEAM_RADIUS, phi);
      put(((i + 1) / SHOCK_STEPS) * BEAM_RADIUS, phi);
    }
  }
  for (let ring = 1; ring <= SHOCK_RINGS; ring++) {
    for (let i = 0; i < RING_SEGMENTS; i++) {
      put((ring / SHOCK_RINGS) * BEAM_RADIUS, (i / RING_SEGMENTS) * 2 * Math.PI);
      put((ring / SHOCK_RINGS) * BEAM_RADIUS, ((i + 1) / RING_SEGMENTS) * 2 * Math.PI);
    }
  }
}

export async function createSolarWindLayer(context: LayerContext): Promise<LayerInstance> {
  const lineSet = (name: string, segments: number, color: readonly number[], alpha: (point: number) => number): { lines: SpaceLines; positions: Float32Array } => {
    const positions = new Float32Array(segments * 6);
    const colors = new Float32Array(segments * 6);
    const alphas = new Float32Array(segments * 2);
    for (let p = 0; p < segments * 2; p++) {
      colors.set(color, p * 3);
      alphas[p] = alpha(p);
    }
    const lines = new SpaceLines(positions, colors, alphas, context.skyUniforms, { name, dynamic: true });
    context.inertialRoot.add(lines.object);
    return { lines, positions };
  };
  // Bright at the leading end, gone at the trailing one: the way it runs shows even when it stands still.
  const wind = lineSet('solar-wind', MAX_STREAKS, WIND_COLOR, (p) => (p % 2 === 0 ? 1 : 0));
  const shock = lineSet('bow-shock', SHOCK_MERIDIANS * SHOCK_STEPS + SHOCK_RINGS * RING_SEGMENTS, SHOCK_COLOR, () => 0.4);
  const label = new MovingLabel(context, 6.324, { fontPx: 11, color: '#d6c8ff' });
  const still = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

  let shown: { wind: SolarWind; fromNetwork: boolean; nose: number } | null = null;
  let status = '';
  const feed = createWindFeed(context, 'solar-wind', (reading, fromNetwork) => {
    const nose = bowShockNose(dynamicPressureNPa(reading.densityCm3, reading.speedKmS));
    shown = { wind: reading, fromNetwork, nose };
    status = '';
    shockPositions(shock.positions, nose);
    shock.lines.positions.needsUpdate = true;
    wind.lines.object.geometry.setDrawRange(0, streakCount(reading.densityCm3) * 2);
  });
  const dispose = (): void => {
    feed.dispose();
    wind.lines.dispose();
    shock.lines.dispose();
    label.dispose();
  };
  try {
    await feed.first;
  } catch (error) {
    // The lines are already in the scene: a failed load must not leave a set behind for each retry.
    dispose();
    throw error;
  }

  const X = new THREE.Vector3(1, 0, 0);
  const sunDir = new THREE.Vector3(1, 0, 0);
  const nose = new THREE.Vector3();
  const toInertial = new THREE.Quaternion();
  let lastSunMs = NaN;
  let lastStatusWall = -Infinity;
  let lastWall = performance.now();
  let realSeconds = 0;

  return {
    setVisible(visible) {
      wind.lines.object.visible = visible;
      shock.lines.object.visible = visible;
      label.setVisible(visible);
    },
    update(frame) {
      const wall = performance.now();
      feed.tick(wall);
      const dateMs = frame.date.getTime();
      if (!(Math.abs(dateMs - lastSunMs) < SUN_INTERVAL_MS)) {
        lastSunMs = dateMs;
        const sun = sunGeocentricAu(frame.date);
        sunDir.set(sun[0], sun[1], sun[2]).normalize();
        wind.lines.object.quaternion.setFromUnitVectors(X, sunDir);
        shock.lines.object.quaternion.copy(wind.lines.object.quaternion);
      }
      if (!still?.matches) realSeconds += ((wall - lastWall) / 1000) * SPEED_UP;
      lastWall = wall;
      if (!shown) return;
      placeStreaks(wind.positions, shown.wind, shown.nose, realSeconds);
      wind.lines.positions.needsUpdate = true;
      if (wall - lastStatusWall > STATUS_INTERVAL_MS) {
        lastStatusWall = wall;
        const next = readingStatus('solar wind', shown.wind.timeMs, shown.fromNetwork, dateMs, `${Math.round(shown.wind.speedKmS)} km/s`);
        if (next.text !== status) {
          status = next.text;
          context.setStatus(next.text, next.tone);
          label.set(`Bow shock (model) · ${shown.nose.toFixed(1)} R⊕ out`, 14);
        }
      }
      nose.copy(sunDir).multiplyScalar(shown.nose * EARTH_RADIUS_M).applyQuaternion(context.inertialRoot.quaternion);
      toInertial.copy(context.inertialRoot.quaternion).invert();
      skyDirectionOf(nose, frame.camera, toInertial, label.position);
    },
    dispose,
  };
}
