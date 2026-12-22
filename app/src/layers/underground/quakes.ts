/**
 * The earthquakes under one region, from a magnitude of 2.5: small ones, and many, where the catalogue the app always
 * carries starts at 5. Each is a ball as wide as the stretch of fault that broke, at its true size, so that among them the
 * near ones are large and the far ones small; none shrinks below a few pixels.
 *
 * Asked of the USGS for the region the viewer is in, not for the viewer: the centre is rounded to half a degree.
 */

import * as THREE from 'three';
import { USGS_FDSN_EVENT_URL, buildQueryUrl, parseEventCollection, type EventRecord } from '@transparent-earth/core';
import { depthColor } from '../../render/interior';
import { EYE_SHIFT_GLSL, type NearEyes } from '../../render/near-eyes';
import { RENDER_ORDER } from '../../render/order';
import type { LayerContext, LayerInstance } from '../types';
import { createLocalLayer, type LocalContent, type LocalFrame } from './place';

const RADIUS_KM = 250;
const MIN_MAGNITUDE = 2.5;
const LIMIT = 2000;
const SINCE = '1973-01-01';
const TIMEOUT_MS = 30_000;
const LABELLED = 12;
const YEAR_MS = 365.25 * 86_400_000;

/** The centre asked for: to the nearest half degree, up to 40 km from the viewer. */
export function regionOf(lat: number, lon: number): { latitude: number; longitude: number } {
  return { latitude: Math.round(lat * 2) / 2, longitude: Math.round(lon * 2) / 2 };
}

/** Length of the fault that breaks, metres: Wells & Coppersmith (1994), subsurface rupture length, all kinds of slip. */
export function ruptureLengthM(magnitude: number): number {
  return 1000 * 10 ** (0.59 * magnitude - 2.44);
}

const VERTEX_SHADER = `
  attribute vec3 aColor;
  attribute float aSizeM;
  attribute float aYear;
  uniform float uYear;
  // Pixels one metre covers a metre away, before the projection's own scale.
  uniform float uHalfHeightPx;
  uniform float uPixelRatio;
  ${EYE_SHIFT_GLSL}
  varying vec3 vColor;
  varying float vNear;
  // How large it is on the screen: one that fills it is looked through, to what is behind.
  varying float vLarge;
  void main() {
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    viewPosition.xyz += uEyeShift;
    float distanceM = length(viewPosition.xyz);
    float px = aSizeM / distanceM * projectionMatrix[1][1] * uHalfHeightPx;
    vColor = aColor;
    vLarge = smoothstep(40.0, 200.0, px / uPixelRatio);
    vNear = 1.0 - smoothstep(20000.0, 250000.0, distanceM);
    gl_PointSize = clamp(px, mix(2.5, 5.0, vNear) * uPixelRatio, 220.0);
    gl_Position = projectionMatrix * viewPosition;
    // Not yet happened on the app clock.
    if (aYear > uYear) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  varying vec3 vColor;
  varying float vNear;
  // How large it is on the screen: one that fills it is looked through, to what is behind.
  varying float vLarge;
  void main() {
    vec2 at = 2.0 * gl_PointCoord - 1.0;
    float r2 = dot(at, at);
    if (r2 > 1.0) discard;
    // A lit ball, dark at its edge, so one stands out from the one behind it.
    float light = dot(vec3(at.x, -at.y, sqrt(1.0 - r2)), normalize(vec3(-0.5, 0.7, 0.8)));
    gl_FragColor = vec4(vColor * mix(0.35, 1.25, clamp(0.5 + 0.5 * light, 0.0, 1.0)), mix(0.55, 0.92, vNear) * mix(1.0, mix(0.35, 0.9, r2), vLarge) * (1.0 - smoothstep(0.85, 1.0, r2)));
    #include <colorspace_fragment>
  }
`;

/** The far ones first, so the near ones lie over them. `positions` are metres from the point `eye` is given from. */
export function farFirst(positions: Float32Array, eye: THREE.Vector3): Uint32Array {
  const count = positions.length / 3;
  const distance = new Float64Array(count);
  for (let i = 0; i < count; i++) distance[i] = (positions[i * 3] - eye.x) ** 2 + (positions[i * 3 + 1] - eye.y) ** 2 + (positions[i * 3 + 2] - eye.z) ** 2;
  return Uint32Array.from({ length: count }, (_, i) => i).sort((a, b) => distance[b] - distance[a]);
}

export function quakeLabel(event: EventRecord): string {
  return `M${event.mag.toFixed(1)} · ${event.time.slice(0, 4)} · ${Math.max(0, event.depthKm).toFixed(0)} km down`;
}

function build(context: LayerContext, frame: LocalFrame, nearEyes: NearEyes, events: readonly EventRecord[]): LocalContent {
  const positions = new Float32Array(events.length * 3);
  const colors = new Float32Array(events.length * 3);
  const sizes = new Float32Array(events.length);
  const years = new Float32Array(events.length);
  const point = new THREE.Vector3();
  const color = new THREE.Color();
  events.forEach((event, i) => {
    frame.at(event.lat, event.lon, -event.depthKm * 1000, point).toArray(positions, i * 3);
    depthColor(event.depthKm, color).toArray(colors, i * 3);
    sizes[i] = ruptureLengthM(event.mag);
    years[i] = Date.parse(event.time) / YEAR_MS;
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aSizeM', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aYear', new THREE.BufferAttribute(years, 1));
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    uniforms: { uEyeShift: nearEyes.uEyeShift, uYear: { value: 0 }, uHalfHeightPx: { value: 1 }, uPixelRatio: context.skyUniforms.uPixelRatio },
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.renderOrder = RENDER_ORDER.quakes + 0.2;
  const eye = new THREE.Vector3();
  const sortedFrom = new THREE.Vector3(Infinity, 0, 0);
  const drawn = new THREE.Vector2();
  const largest = [...events].sort((a, b) => b.mag - a.mag).slice(0, LABELLED);
  return {
    objects: [points],
    labels: largest.map((event, priority) => ({ text: quakeLabel(event), priority, position: frame.at(event.lat, event.lon, -event.depthKm * 1000, new THREE.Vector3()) })),
    status: events.length === 0 ? `none of M${String(MIN_MAGNITUDE)}+ within ${String(RADIUS_KM)} km` : `${events.length.toLocaleString('en-US')} here`,
    update({ camera, date }) {
      material.uniforms.uYear.value = date.getTime() / YEAR_MS;
      material.uniforms.uHalfHeightPx.value = context.renderer.getDrawingBufferSize(drawn).y / 2;
      eye.copy(camera.position).sub(frame.origin);
      if (eye.distanceTo(sortedFrom) < 200) return;
      sortedFrom.copy(eye);
      geometry.setIndex(new THREE.BufferAttribute(farFirst(positions, eye), 1));
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

export async function createLocalQuakesLayer(context: LayerContext): Promise<LayerInstance> {
  return createLocalLayer(context, {
    name: 'quakes-local',
    movedM: 25_000,
    labelRank: 4.4,
    labelColor: '#ffd9c2',
    async load(frame, nearEyes, signal) {
      const url = buildQueryUrl(USGS_FDSN_EVENT_URL, {
        startTime: SINCE,
        endTime: new Date().toISOString().slice(0, 10),
        minMagnitude: MIN_MAGNITUDE,
        circle: { ...regionOf(frame.lat, frame.lon), radiusKm: RADIUS_KM },
        eventType: 'earthquake',
        orderBy: 'magnitude',
        limit: LIMIT,
      });
      const { events } = parseEventCollection(await context.fetchJson<unknown>(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) }));
      return build(context, frame, nearEyes, events);
    },
  });
}
