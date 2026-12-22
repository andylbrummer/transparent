/**
 * The magnetospheres of the planets, at their places in the sky: field
 * lines traced through each planet's own published field model, and the
 * boundary the solar wind presses that field into, pointed at the Sun.
 *
 * Everything is MAGNIFICATION times life size, the same as the discs of
 * planet-discs, around which it is drawn. Jupiter's would be about
 * two Moons wide in the real sky if it could be seen.
 *
 * The models hold the INTERNAL field only, which the solar wind and the
 * giants' own ring currents bend far out. So lines are followed only
 * through the inner part of each magnetosphere, those that leave it fade,
 * and none is joined to the boundary, which comes from other papers.
 */

import * as THREE from 'three';
import {
  AU_KM,
  MAGNETIC_PLANETS,
  PLANET_NAMES,
  julianEphemerisDate,
  planetDisc,
  planetField,
  planetFieldToIcrs,
  planetShape,
  type MagneticPlanet,
  type PlanetName,
} from '@transparent-earth/core';
import { RENDER_ORDER } from '../../render/order';
import { axisFootpoints, outwardSign, strengthColor, traceFieldLine, type TracedLine } from '../magnetosphere/field-lines';
import { MAGNIFICATION } from '../planet-discs/discs';
import { SATURN_RING_REACH } from '../planets/planets';
import { MovingLabel, labelDropPx } from '../sun/moving-label';
import type { LayerContext, LayerInstance } from '../types';
import { BOUNDARIES, type Boundary } from './boundaries';

const DEG = Math.PI / 180;
/** Just over the planets' discs and moons: the lines on the near side cross them, the far ones are cut by the shader. */
const LINE_RENDER_ORDER = RENDER_ORDER.sky + 0.054;
const BOUNDARY_RENDER_ORDER = RENDER_ORDER.sky + 0.049;
const EPHEMERIS_INTERVAL_MS = 1000;
const FOOT_LONGITUDES = 12;
/** The field of view, degrees, from which the planets' magnetospheres are described. */
const LABEL_FOV_DEG = 50;
/** The line under a planet's own name, CSS px further down. */
const UNDER_NAME_PX = 18;

/**
 * How far out a dipole's lines from each ring of feet would arch, planet
 * radii: all well inside the planet's magnetopause.
 */
export const ARCHES: Readonly<Record<MagneticPlanet, readonly number[]>> = {
  mercury: [1.12, 1.25],
  jupiter: [2, 4, 7, 12, 20],
  saturn: [2, 3.5, 6, 10],
  uranus: [1.6, 2.5, 4, 7],
  neptune: [1.6, 2.5, 4, 7],
};

/** Every line of a planet's cage, in the model's axes and planet radii. `pause` is awaited between rings. */
export async function tracePlanet(planet: MagneticPlanet, pause?: () => Promise<void>): Promise<TracedLine[]> {
  const field = planetField(planet);
  const arches = ARCHES[planet];
  // From the poles' depth: what lies inside the flattened planet is hidden by its disc.
  const foot = planetShape(planet).axisRatio;
  const bounds = { minRadius: foot, maxRadius: arches[arches.length - 1] * 1.15, step: (r: number): number => 0.03 * r };
  const lines: TracedLine[] = [];
  const ring = (latitude: number): TracedLine[] =>
    axisFootpoints(field.dipole, [latitude], FOOT_LONGITUDES, foot * 1.0001).map((start) => traceFieldLine(start, outwardSign(start, field.at), field.at, bounds));
  for (const arch of arches) {
    // A dipole line from latitude λ reaches 1/cos²λ radii.
    const latitude = Math.acos(Math.sqrt(foot / arch)) / DEG;
    const north = ring(latitude);
    lines.push(...north);
    // Lines that leave in the north have twins in the south that no northern foot reaches.
    if (north.some((line) => line.end === 'outer')) lines.push(...ring(-latitude).filter((line) => line.end === 'outer'));
    await pause?.();
  }
  return lines;
}

const VERTEX = `
  attribute float aAlpha;
  attribute vec3 aColor;
  uniform vec3 uObserverUp;
  uniform float uHorizonSin;
  uniform float uBelowHorizon;
  varying vec4 vColor;
  varying vec3 vBody;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vec3 dir = normalize(world.xyz - cameraPosition);
    float above = smoothstep(-0.005, 0.005, dot(dir, uObserverUp) - uHorizonSin);
    vColor = vec4(aColor, aAlpha * mix(uBelowHorizon, 1.0, above));
    vBody = position;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

/** Cuts what the planet hides: the sight line meets the spheroid before it gets here. */
const FRAGMENT = `
  uniform vec3 uEye;
  uniform float uAxisRatio;
  varying vec4 vColor;
  varying vec3 vBody;
  void main() {
    vec3 squash = vec3(1.0, 1.0, 1.0 / uAxisRatio);
    vec3 p = vBody * squash;
    vec3 back = normalize(uEye * squash - p);
    float along = dot(p, back);
    float miss = dot(p, p) - along * along;
    if (dot(p, p) < 1.0 || (miss < 1.0 && along < 0.0)) discard;
    gl_FragColor = vColor;
  }
`;

interface LineSet {
  readonly object: THREE.LineSegments;
  /** The eye's place, in the lines' own axes, planet radii. */
  readonly eye: THREE.Vector3;
  dispose(): void;
}

function lineSet(context: LayerContext, name: string, positions: number[], colors: number[], alphas: number[], axisRatio: number, renderOrder: number): LineSet {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('aAlpha', new THREE.Float32BufferAttribute(alphas, 1));
  const eye = new THREE.Vector3();
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uEye: { value: eye },
      uAxisRatio: { value: axisRatio },
      uObserverUp: context.skyUniforms.uObserverUp,
      uHorizonSin: context.skyUniforms.uHorizonSin,
      uBelowHorizon: context.skyUniforms.uBelowHorizon,
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const object = new THREE.LineSegments(geometry, material);
  object.name = name;
  object.frustumCulled = false;
  object.matrixAutoUpdate = false;
  object.renderOrder = renderOrder;
  context.skyRoot.add(object);
  return {
    object,
    eye,
    dispose() {
      object.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

function fieldLineSet(context: LayerContext, planet: MagneticPlanet, traced: readonly TracedLine[]): LineSet {
  const positions: number[] = [];
  const colors: number[] = [];
  const alphas: number[] = [];
  const color = [0, 0, 0];
  for (const line of traced) {
    const n = line.strengths.length;
    for (let i = 0; i < n - 1; i++) {
      for (const p of [i, i + 1]) {
        positions.push(line.points[p * 3], line.points[p * 3 + 1], line.points[p * 3 + 2]);
        const t = strengthColor(line.strengths[p], color);
        colors.push(...color);
        alphas.push((0.45 + 0.5 * t) * (line.end === 'outer' ? 1 - (p / (n - 1)) ** 2 : 1));
      }
    }
  }
  return lineSet(context, `planet-field-${planet}`, positions, colors, alphas, planetShape(planet).axisRatio, LINE_RENDER_ORDER);
}

const COLORS: Readonly<Record<Boundary['kind'], readonly [number, number, number]>> = {
  // The Earth's magnetopause is this colour too.
  magnetopause: [1, 0.72, 0.5],
  'bow-shock': [0.75, 0.65, 1],
};

/** A planet's boundary about its own +x, the direction of the Sun; z is as near its spin as that allows. */
export function boundarySegments(planet: PlanetName): { positions: number[]; colors: number[]; alphas: number[] } {
  const { surface, nose, terminatorRings } = BOUNDARIES[planet];
  const positions: number[] = [];
  const colors: number[] = [];
  const alphas: number[] = [];
  const put = (x: number, y: number, z: number, color: readonly number[], alpha: number): void => {
    positions.push(x, y, z);
    colors.push(...color);
    alphas.push(alpha);
  };
  const ring = (x: number, radius: number, z: number, color: readonly number[], alpha: number): void => {
    for (let i = 0; i < 64; i++) {
      for (const k of [i, i + 1]) {
        const phi = (k / 64) * 2 * Math.PI;
        put(x, radius * Math.cos(phi), z + radius * Math.sin(phi), color, alpha);
      }
    }
  };
  if (surface) {
    const color = COLORS[surface.kind];
    const dx = surface.sunward ?? 0;
    const dz = surface.northward ?? 0;
    const alpha = (theta: number): number => 0.5 * (1 - 0.75 * (theta / surface.toAngle));
    for (let m = 0; m < 16; m++) {
      const phi = (m / 16) * 2 * Math.PI;
      for (let i = 0; i < 40; i++) {
        for (const k of [i, i + 1]) {
          const theta = (k / 40) * surface.toAngle;
          const r = surface.radius(theta);
          put(dx + r * Math.cos(theta), r * Math.sin(theta) * Math.cos(phi), dz + r * Math.sin(theta) * Math.sin(phi), color, alpha(theta));
        }
      }
    }
    for (let i = 1; i <= 7; i++) {
      const theta = (i / 7) * surface.toAngle;
      const r = surface.radius(theta);
      ring(dx + r * Math.cos(theta), r * Math.sin(theta), dz, color, alpha(theta));
    }
  }
  if (nose !== undefined) ring(nose, 1.5, 0, COLORS.magnetopause, 0.9);
  for (const radius of terminatorRings ?? []) ring(0, radius, 0, COLORS['bow-shock'], 0.7);
  return { positions, colors, alphas };
}

interface PlanetSet {
  readonly planet: PlanetName;
  readonly field: LineSet | null;
  readonly boundary: LineSet;
  readonly label: MovingLabel;
  /** Its drawn diameter, radians; Saturn's with its rings. */
  widthRad: number;
}

export async function createPlanetMagnetospheresLayer(context: LayerContext): Promise<LayerInstance> {
  const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
  const traced = new Map<PlanetName, TracedLine[]>();
  for (const planet of MAGNETIC_PLANETS) traced.set(planet, await tracePlanet(planet, pause));

  const sets: PlanetSet[] = PLANET_NAMES.map((planet) => {
    const lines = traced.get(planet);
    const { positions, colors, alphas } = boundarySegments(planet);
    return {
      planet,
      field: lines ? fieldLineSet(context, planet as MagneticPlanet, lines) : null,
      // The boundary's axes are not the planet's, so its cut is made for a sphere; the giants' flattening is a tenth of a radius at most.
      boundary: lineSet(context, `planet-boundary-${planet}`, positions, colors, alphas, 1, BOUNDARY_RENDER_ORDER),
      label: new MovingLabel(context, 6.34, { fontPx: 11, color: '#ffc8a8' }),
      widthRad: 0,
    };
  });

  const toEarth = new THREE.Vector3();
  const sun = new THREE.Vector3();
  const side = new THREE.Vector3();
  const north = new THREE.Vector3();
  const at = new THREE.Vector3();
  const turn = new THREE.Matrix4();

  /** Turn a set of lines whose axes are the columns of `turn`, shrink it to the sky's sphere and put it at the planet. */
  const place = (lines: LineSet, scale: number): void => {
    lines.eye.copy(toEarth).applyMatrix4(turn.clone().transpose()).divideScalar(scale);
    lines.object.matrix.copy(turn).scale(new THREE.Vector3(scale, scale, scale)).setPosition(at);
    lines.object.matrixWorldNeedsUpdate = true;
  };

  const placeAll = (date: Date): void => {
    const jde = julianEphemerisDate(date);
    for (const set of sets) {
      const { planet, field, boundary, label } = set;
      const disc = planetDisc(planet, date);
      const { positionAu, heliocentricAu, distanceAu, lightTimeDays } = disc.ephemeris;
      const scale = (planetShape(planet).equatorialRadiusKm * MAGNIFICATION) / (distanceAu * AU_KM);
      set.widthRad = 2 * scale * (planet === 'saturn' ? SATURN_RING_REACH : 1);
      at.set(positionAu[0], positionAu[1], positionAu[2]).divideScalar(distanceAu);
      toEarth.copy(at).negate();
      label.position.copy(at);
      if (field) {
        const m = planetFieldToIcrs(planet as MagneticPlanet, disc.bodyToIcrs, jde - lightTimeDays);
        turn.set(m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, 0, 0, 0, 1);
        place(field, scale);
      }
      sun.set(-heliocentricAu[0], -heliocentricAu[1], -heliocentricAu[2]).normalize();
      const b = disc.bodyToIcrs;
      side.set(b[2], b[5], b[8]).cross(sun).normalize();
      north.crossVectors(sun, side);
      turn.makeBasis(sun, side, north);
      place(boundary, scale);
    }
  };

  let lastMs = NaN;
  let heightCss = window.innerHeight;
  return {
    setResolution(_width, height) {
      heightCss = height;
    },
    setVisible(visible) {
      for (const { field, boundary, label } of sets) {
        if (field) field.object.visible = visible;
        boundary.object.visible = visible;
        label.setVisible(visible);
      }
    },
    update(frame) {
      const ms = frame.date.getTime();
      if (!(Math.abs(ms - lastMs) < EPHEMERIS_INTERVAL_MS)) {
        lastMs = ms;
        placeAll(frame.date);
      }
      // Named in the closer views only: seven sentences on the whole sky would be a clutter.
      const pxPerRad = heightCss / (frame.camera.fov * DEG);
      for (const { planet, label, widthRad } of sets) {
        label.set(frame.camera.fov <= LABEL_FOV_DEG ? BOUNDARIES[planet].text : '', labelDropPx(widthRad * pxPerRad, 12) + UNDER_NAME_PX);
      }
    },
    dispose() {
      for (const { field, boundary, label } of sets) {
        field?.dispose();
        boundary.dispose();
        label.dispose();
      }
    },
  };
}
