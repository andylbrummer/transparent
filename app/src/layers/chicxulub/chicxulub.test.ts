import { readFileSync, statSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { EARTH_RADIUS_M } from '@transparent-earth/core';
import { ecefAtAltitude } from '../../render/geo-markers';
import { buttonText } from './control';
import chicxulub, { FRAME_KEYS } from './layer';
import { CENTRE, momentText, parseSurface, placeOnEarth, sectionGeometry, surfaceGeometry, type ChicxulubManifest } from './shape';

const FOLDER = 'public/geo/chicxulub';
const manifest = JSON.parse(readFileSync(`${FOLDER}/chicxulub.json`, 'utf8')) as ChicxulubManifest;
const surfaces = manifest.frames.map((frame) => parseSurface(frame, new Uint8Array(gunzipSync(readFileSync(`${FOLDER}/surface-${frame.key}.bin`))).buffer));
const at = (key: string): number => manifest.frames.findIndex((frame) => frame.key === key);

describe('the baked simulation', () => {
  it('has the moments the layer offers, each with its section', () => {
    expect(manifest.frames.map((frame) => frame.key)).toEqual([...FRAME_KEYS]);
    for (const key of FRAME_KEYS) expect(statSync(`${FOLDER}/section-${key}.png`).size).toBeGreaterThan(1000);
  });

  it('starts flat, under an impactor 17 km across that touches the ground', () => {
    const heights = surfaces[0].packed.filter((_, i) => i % 3 === 2);
    const zero = -manifest.originKm[2] / manifest.unitKm;
    expect(heights.every((height) => Math.abs(height - zero) <= 1)).toBe(true);
    expect(2 * manifest.impactor.radius).toBeCloseTo(17, 0);
    expect(Math.abs(manifest.impactor.z - manifest.impactor.radius)).toBeLessThan(0.5);
  });

  it('is a bowl about 30 km deep at 20 s, and has risen since', () => {
    expect(manifest.frames[at('20')].lowestKm).toBeLessThan(-28);
    expect(manifest.frames[at('20')].lowestKm).toBeGreaterThan(-35);
    expect(manifest.frames[at('final')].lowestKm).toBeGreaterThan(-6);
  });

  it('turns down a file of the wrong size', () => {
    expect(() => parseSurface(manifest.frames[0], new ArrayBuffer(12))).toThrow(/12 bytes/);
  });
});

describe('placeOnEarth', () => {
  it('puts the middle of the crater where the crater is', () => {
    const expected = ecefAtAltitude(CENTRE.lon, CENTRE.lat, 0, new THREE.Vector3());
    expect(placeOnEarth(0, 0, 0, new THREE.Vector3()).distanceTo(expected)).toBeLessThan(1);
  });

  it('keeps distances along the ground and heights over it, with x to the northeast and y to the northwest', () => {
    const middle = placeOnEarth(0, 0, 0, new THREE.Vector3());
    const x = placeOnEarth(100, 0, 5, new THREE.Vector3());
    expect(x.length() - EARTH_RADIUS_M).toBeCloseTo(5000, 3);
    expect((x.angleTo(middle) * EARTH_RADIUS_M) / 1000).toBeCloseTo(100, 6);
    const lonLat = (p: THREE.Vector3): [number, number] => [(Math.atan2(p.y, p.x) * 180) / Math.PI, (Math.asin(p.z / p.length()) * 180) / Math.PI];
    expect(lonLat(x)[0]).toBeGreaterThan(CENTRE.lon);
    expect(lonLat(x)[1]).toBeGreaterThan(CENTRE.lat);
    const y = lonLat(placeOnEarth(0, 100, 0, new THREE.Vector3()));
    expect(y[0]).toBeLessThan(CENTRE.lon);
    expect(y[1]).toBeGreaterThan(CENTRE.lat);
  });
});

describe('the geometry', () => {
  it('has every index in range, and faces that look up from flat ground', () => {
    for (const { packed, quads } of surfaces) expect(quads.reduce((most, index) => Math.max(most, index), 0)).toBeLessThan(packed.length / 3);
    const geometry = surfaceGeometry(manifest, surfaces[0]);
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    const normal = geometry.getAttribute('normal') as THREE.BufferAttribute;
    let least = 1;
    for (let i = 0; i < position.count; i += 97) {
      const out = new THREE.Vector3().fromBufferAttribute(position, i).normalize();
      least = Math.min(least, new THREE.Vector3().fromBufferAttribute(normal, i).dot(out));
    }
    expect(least).toBeGreaterThan(0.99);
  });

  it('hangs the section from its top to its bottom', () => {
    const position = sectionGeometry(manifest).getAttribute('position') as THREE.BufferAttribute;
    const height = (i: number): number => (new THREE.Vector3().fromBufferAttribute(position, i).length() - EARTH_RADIUS_M) / 1000;
    expect(height(0)).toBeCloseTo(manifest.sectionZKm[0], 2);
    expect(height(1)).toBeCloseTo(manifest.sectionZKm[1], 2);
  });
});

describe('the words', () => {
  it('names each moment and calls it a simulation', () => {
    expect(manifest.frames.map((frame) => buttonText(frame.seconds))).toEqual(['Impact', '20 s', '3 min', '5 min', 'End']);
    expect(momentText(20)).toBe('20 s after the impact');
    expect(momentText(null)).toBe('the end of the simulation');
    expect(chicxulub.label).toContain('simulation');
    expect(chicxulub.caption).toContain('not a measurement');
  });
});
