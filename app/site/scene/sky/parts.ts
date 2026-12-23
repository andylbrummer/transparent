/** What the sky chapter shares with the Sun chapter's last part, the same sky from the same place: its files, its stars and its eye. */

import * as THREE from 'three';
import { starRgb } from '../../../src/render/star-color';
import type { Vec3 } from '../flight';
import { fromIcrs, type Looking } from './path';

type Column = readonly [offset: number, count: number];
export interface Manifest {
  readonly temperatures: { readonly planckFull: number; readonly microwaveSoft: number; readonly microwaveFull: number };
  readonly pictures: Record<string, { readonly ra: number; readonly dec: number; readonly width: number; readonly height: number; readonly turn?: number }>;
  readonly layout: Record<'starRa' | 'starDec' | 'starMag' | 'starBv' | 'lineRa' | 'lineDec' | 'skyline', Column>;
  readonly orionLines: number;
  readonly ground: { readonly lat: number; readonly low: number; readonly high: number };
}

export async function texture(url: string, make: (t: THREE.Texture) => void = () => undefined): Promise<THREE.Texture> {
  const loaded = await new THREE.TextureLoader().loadAsync(url);
  loaded.generateMipmaps = true;
  loaded.minFilter = THREE.LinearMipmapLinearFilter;
  make(loaded);
  return loaded;
}

export async function fetched(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response;
}

export const packedDirection = (a: number, d: number): Vec3 => fromIcrs((a * 360) / 65536, (d * 90) / 32767);

/** A thing that shines as a star does, beside those of the file. */
export interface ExtraStar {
  readonly at: Vec3;
  readonly magnitude: number;
  /** Its colour index, B - V. */
  readonly bv: number;
}

/** The stars of sky.bin, and any others, as STARS_VERTEX takes them. */
export function starPoints({ layout }: Manifest, data: ArrayBuffer, extra: readonly ExtraStar[] = []): THREE.BufferGeometry {
  const dec = new Int16Array(data, ...layout.starDec);
  const at = Array.from(new Uint16Array(data, ...layout.starRa), (a, i) => packedDirection(a, dec[i])).concat(extra.map((each) => each.at));
  const magnitudes = Array.from(new Int16Array(data, ...layout.starMag), (m) => m / 100).concat(extra.map((each) => each.magnitude));
  const colours = Array.from(new Int8Array(data, ...layout.starBv), (b) => b / 50).concat(extra.map((each) => each.bv));
  const points = new THREE.BufferGeometry();
  points.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(at.flat()), 3));
  points.setAttribute('tint', new THREE.BufferAttribute(Float32Array.from(colours.flatMap((bv) => starRgb(bv, 0.95).map((c) => c ** 2.2))), 3));
  points.setAttribute('magnitude', new THREE.BufferAttribute(Float32Array.from(magnitudes), 1));
  return points;
}

/** The skyline's height, degrees, all the way round from north by east. */
export function skylineTexture({ layout }: Manifest, data: ArrayBuffer): THREE.DataTexture {
  const heights = Uint16Array.from(new Int16Array(data, ...layout.skyline), (h) => THREE.DataUtils.toHalfFloat(h / 1000));
  const skyline = new THREE.DataTexture(heights, heights.length, 1, THREE.RedFormat, THREE.HalfFloatType);
  skyline.wrapS = THREE.RepeatWrapping;
  skyline.magFilter = skyline.minFilter = THREE.LinearFilter;
  skyline.needsUpdate = true;
  return skyline;
}

/** The eye and the sweep, shared by every material of a sky. */
export const eyeUniforms = () => ({
  uAhead: { value: new THREE.Vector3() },
  uRight: { value: new THREE.Vector3() },
  uUp: { value: new THREE.Vector3() },
  uHalf: { value: 1 },
  uAspect: { value: 1 },
  uSwept: { value: 1 },
  uZenith: { value: new THREE.Vector3() },
  uAir: { value: 1 },
  /** One pixel in the middle of the picture, radians; the picture's height in pixels; and how large to draw points. */
  uPixel: { value: 0.001 },
  uPixels: { value: 700 },
  uScale: { value: 1 },
});

export function aimEye(eye: ReturnType<typeof eyeUniforms>, look: Looking, aspect: number, size: THREE.Vector2, zenith: Vec3): void {
  eye.uAhead.value.set(...look.ahead);
  eye.uRight.value.set(...look.right);
  eye.uUp.value.set(...look.up);
  eye.uHalf.value = look.half;
  eye.uAspect.value = aspect;
  eye.uZenith.value.set(...zenith);
  eye.uPixel.value = (2 * look.half) / size.y;
  eye.uPixels.value = size.y;
  eye.uScale.value = Math.max(0.8, Math.min(size.y, size.x * 1.4) / 760);
}
