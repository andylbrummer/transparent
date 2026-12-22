/**
 * How far a storm pushes in the edge of the Earth's magnetic field: Shue et al.'s model magnetopause for the wind of a
 * quiet day, for the measured wind of May 2024 as the clock runs through it, and for what is reckoned of 1859 - with the
 * ring that television and weather satellites stand in, to scale.
 */

import * as THREE from 'three';
import { EARTH_RADIUS_M, sunGeocentricAu } from '@transparent-earth/core';
import { SpaceLines, skyDirectionOf } from '../../render/space-lines';
import { MagnetopauseCage } from '../magnetosphere/cage';
import { dynamicPressureNPa, shueMagnetopause } from '../magnetosphere/space-weather';
import { formatImageDate, formatImageTime } from '../sun/products';
import { MovingLabel } from '../sun/moving-label';
import type { LayerContext, LayerInstance } from '../types';
import { StormChoice } from './control';
import { STORM_FOLDER, windAt, windTimeMs, type ShieldKey, type StormData, type WindRow } from './data';

const GEOSTATIONARY_M = 42_164_000;
const RING_SEGMENTS = 256;
const SUN_INTERVAL_MS = 1000;

const QUIET = { bzNt: 0, speedKmS: 400, densityCm3: 5 };
/**
 * Nobody measured the wind of 1859. Its speed at the Earth and its field are Tsurutani et al.'s (2003) rules applied to
 * the 17 h 40 min it took; its density is anybody's guess, so three are drawn.
 */
export const WIND_1859 = [5, 20, 50].map((densityCm3) => ({ bzNt: -87, speedKmS: 1850, densityCm3 }));

type Model = ReturnType<typeof shueMagnetopause>;
const modelOf = (wind: { bzNt: number; speedKmS: number; densityCm3: number }): Model =>
  shueMagnetopause(wind.bzNt, dynamicPressureNPa(wind.densityCm3, wind.speedKmS));

/** From the pressure OMNI gives, which counts the helium in the wind too. */
export const modelOfRow = (row: WindRow): Model => shueMagnetopause(row[1], row[4]);

/** The reading that pushed the shield in furthest. */
export function strongest(data: StormData): WindRow {
  return data.wind.reduce((least, row) => (modelOfRow(row).r0 < modelOfRow(least).r0 ? row : least));
}

export async function createStormShieldLayer(context: LayerContext): Promise<LayerInstance> {
  const data = await context.fetchJson<StormData>(context.assetUrl(`${STORM_FOLDER}storm.json`));
  const worst = strongest(data);
  const group = new THREE.Group();
  group.name = 'storm-shield';
  const cages = [0, 1, 2].map((i) => new MagnetopauseCage(`storm-shield-${i}`, [1, 0.62 - 0.12 * i, 0.42], context.skyUniforms));
  // The quiet day's edge, faint and blue, for the others to be seen against.
  const quiet = new MagnetopauseCage('storm-shield-quiet', [0.32, 0.46, 0.8], context.skyUniforms);
  quiet.build(modelOf(QUIET));

  const ringPositions = new Float32Array(RING_SEGMENTS * 6);
  for (let i = 0; i < RING_SEGMENTS * 2; i++) {
    const angle = (Math.ceil(i / 2) / RING_SEGMENTS) * 2 * Math.PI;
    // The Earth's equator, in inertial axes.
    ringPositions.set([GEOSTATIONARY_M * Math.cos(angle), GEOSTATIONARY_M * Math.sin(angle), 0], i * 3);
  }
  const ringColors = new Float32Array(RING_SEGMENTS * 6);
  for (let i = 0; i < RING_SEGMENTS * 2; i++) ringColors.set([0.5, 1, 0.85], i * 3);
  const ring = new SpaceLines(ringPositions, ringColors, new Float32Array(RING_SEGMENTS * 2).fill(1), context.skyUniforms, { name: 'geostationary-ring' });

  group.add(quiet.object, ...cages.map((cage) => cage.object), ring.object);
  context.inertialRoot.add(group);
  const noseLabel = new MovingLabel(context, 6.32, { fontPx: 12, color: '#ffc8a8', bold: true });
  const quietLabel = new MovingLabel(context, 6.33, { fontPx: 11, color: '#a8c4ff' });
  const ringLabel = new MovingLabel(context, 6.34, { fontPx: 11, color: '#9cf5dc' });
  quietLabel.set(`Edge on a quiet day (model) · ${modelOf(QUIET).r0.toFixed(1)} Earth radii`, 14);
  ringLabel.set('Ring of television and weather satellites · 6.6 Earth radii', 14);

  let shown: ShieldKey = 'may-2024';
  let row: WindRow | null = null;
  let noseRadii = 0;
  let lastSunMs = NaN;
  let visible = false;
  const sunDir = new THREE.Vector3(1, 0, 0);
  const ringPoint = new THREE.Vector3();
  const world = new THREE.Vector3();
  const toInertial = new THREE.Quaternion();
  const control = new StormChoice<ShieldKey>(
    context.renderer.domElement.parentElement ?? document.body,
    'Magnetic shield',
    [
      ['quiet', 'on a quiet day'],
      ['may-2024', 'in the storm of May 2024'],
      ['september-1859', 'in the storm of September 1859'],
    ],
    show,
  );

  function draw(models: readonly Model[], label: string, status: string): void {
    cages.forEach((cage, i) => {
      cage.object.visible = i < models.length;
      if (i < models.length) cage.build(models[i]);
    });
    if (models.length > 0) noseRadii = models[0].r0;
    noseLabel.set(label, 14);
    context.setStatus(status, 'info');
  }

  function drawRow(next: WindRow): void {
    if (row === next) return;
    row = next;
    const model = modelOfRow(next);
    const ms = windTimeMs(data, next);
    draw([model], `Edge in the storm (model) · ${model.r0.toFixed(1)} Earth radii`, `${formatImageDate(ms)}, ${formatImageTime(ms).replace(/^\d+ \w+ /, '')} · wind ${Math.round(next[2])} km/s`);
  }

  function show(key: ShieldKey): void {
    shown = key;
    row = null;
    control.update(key);
    if (key === 'quiet') draw([], '', 'wind 400 km/s');
    if (key === 'september-1859') {
      const models = WIND_1859.map(modelOf);
      draw(models, `Edge in 1859 (model) · between ${models[0].r0.toFixed(1)} and ${models[2].r0.toFixed(1)} Earth radii: the wind’s density is not known`, '2 September 1859, reckoned');
    }
    if (key === 'may-2024') drawRow(windAt(data, context.now().getTime()) ?? worst);
  }
  show(shown);

  return {
    setParams(values) {
      if (typeof values.storm === 'string') show(values.storm as ShieldKey);
    },
    setVisible(next) {
      visible = next;
      group.visible = next;
      for (const label of [noseLabel, quietLabel, ringLabel]) label.setVisible(visible);
      control.setVisible(next);
    },
    update(frame) {
      const ms = frame.date.getTime();
      if (!(Math.abs(ms - lastSunMs) < SUN_INTERVAL_MS)) {
        lastSunMs = ms;
        const sun = sunGeocentricAu(frame.date);
        sunDir.set(sun[0], sun[1], sun[2]).normalize();
        for (const cage of [quiet, ...cages]) cage.face(sunDir);
        if (shown === 'may-2024') drawRow(windAt(data, ms) ?? worst);
      }
      toInertial.copy(context.inertialRoot.quaternion).invert();
      const place = (at: THREE.Vector3, label: MovingLabel): void => {
        world.copy(at).applyQuaternion(context.inertialRoot.quaternion);
        skyDirectionOf(world, frame.camera, toInertial, label.position);
      };
      place(world.copy(sunDir).multiplyScalar(noseRadii * EARTH_RADIUS_M), noseLabel);
      place(world.copy(sunDir).multiplyScalar(modelOf(QUIET).r0 * EARTH_RADIUS_M), quietLabel);
      // The ring where it passes nearest the Sun's direction.
      ringPoint.set(sunDir.x, sunDir.y, 0).normalize().multiplyScalar(GEOSTATIONARY_M);
      place(ringPoint, ringLabel);
    },
    dispose() {
      control.dispose();
      for (const cage of [quiet, ...cages]) cage.dispose();
      ring.dispose();
      for (const label of [noseLabel, quietLabel, ringLabel]) label.dispose();
      group.removeFromParent();
    },
  };
}
