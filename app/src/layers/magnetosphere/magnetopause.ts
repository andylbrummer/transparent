/**
 * The magnetopause: where the solar wind's pressure stops the Earth's
 * magnetic field. A MODEL surface - Shue et al. (1998) - sized by the
 * solar wind SWPC measures at L1 right now and pointed at where the Sun
 * really is. The real boundary ripples and breathes around it; this is
 * its average place for the present wind.
 */

import * as THREE from 'three';
import { EARTH_RADIUS_M, sunGeocentricAu } from '@transparent-earth/core';
import { skyDirectionOf } from '../../render/space-lines';
import { MovingLabel } from '../sun/moving-label';
import type { LayerContext, LayerInstance } from '../types';
import { MagnetopauseCage } from './cage';
import {
  dynamicPressureNPa,
  readingStatus,
  shueMagnetopause,
  type SolarWind,
} from './space-weather';
import { createWindFeed } from './wind-feed';

const SUN_INTERVAL_MS = 1000;
const COLOR = [1, 0.72, 0.5] as const;

/** "nose 10.4 R⊕ · wind 676 km/s, 1.6 /cm³, Bz +2.1 nT". */
export function windText(wind: SolarWind): string {
  const model = shueMagnetopause(wind.bzNt, dynamicPressureNPa(wind.densityCm3, wind.speedKmS));
  const bz = `${wind.bzNt >= 0 ? '+' : '−'}${Math.abs(wind.bzNt).toFixed(1)}`;
  return `nose ${model.r0.toFixed(1)} R⊕ · wind ${Math.round(wind.speedKmS)} km/s, ${wind.densityCm3.toFixed(1)} /cm³, Bz ${bz} nT`;
}

/**
 * How often the status chip is worked out again, wall-clock ms. Its text
 * changes with a new reading or a new minute, and building it formats
 * dates through Intl: not something to do sixty times a second.
 */
const STATUS_INTERVAL_MS = 1000;

export async function createMagnetopauseLayer(context: LayerContext): Promise<LayerInstance> {
  const cage = new MagnetopauseCage('magnetopause', COLOR, context.skyUniforms);
  // Inertial axes; turned each second so that its nose looks at the Sun.
  context.inertialRoot.add(cage.object);
  const label = new MovingLabel(context, 6.325, { fontPx: 11, color: '#ffc8a8' });

  const nose = new THREE.Vector3();
  const noseWorld = new THREE.Vector3();
  const sunDir = new THREE.Vector3(1, 0, 0);
  const toInertial = new THREE.Quaternion();
  let shown: { wind: SolarWind; fromNetwork: boolean } | null = null;
  let noseRadii = 10;
  let lastSunMs = NaN;
  let status = '';

  function show(wind: SolarWind, fromNetwork: boolean): void {
    shown = { wind, fromNetwork };
    const model = shueMagnetopause(wind.bzNt, dynamicPressureNPa(wind.densityCm3, wind.speedKmS));
    noseRadii = model.r0;
    cage.build(model);
    status = '';
  }

  const feed = createWindFeed(context, 'magnetopause', show);
  try {
    await feed.first;
  } catch (error) {
    // The cage is already in the scene: a failed load must not leave one behind for each retry.
    feed.dispose();
    cage.dispose();
    label.dispose();
    throw error;
  }
  let lastStatusWall = -Infinity;

  return {
    setVisible(visible) {
      cage.object.visible = visible;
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
        cage.face(sunDir);
      }
      if (shown && wall - lastStatusWall > STATUS_INTERVAL_MS) {
        lastStatusWall = wall;
        const next = readingStatus('solar wind', shown.wind.timeMs, shown.fromNetwork, dateMs, `nose ${noseRadii.toFixed(1)} R⊕`);
        if (next.text !== status) {
          status = next.text;
          context.setStatus(next.text, next.tone);
          label.set(`Magnetopause (model) · ${windText(shown.wind)}`, 14);
        }
      }
      // The nose, in the world, as a direction from the eye among the stars.
      nose.copy(sunDir).multiplyScalar(noseRadii * EARTH_RADIUS_M);
      noseWorld.copy(nose).applyQuaternion(context.inertialRoot.quaternion);
      toInertial.copy(context.inertialRoot.quaternion).invert();
      skyDirectionOf(noseWorld, frame.camera, toInertial, label.position);
    },
    dispose() {
      feed.dispose();
      cage.dispose();
      label.dispose();
    },
  };
}
