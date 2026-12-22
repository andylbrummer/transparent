import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EARTH_RADIUS_M } from '@transparent-earth/core';
import { GEOSTATIONARY_M } from '../satellites/geostationary-ring';
import { CHELYABINSK, chelyabinskLine } from './airbursts';
import { apophisAt, closest, heightText, type ApophisData } from './apophis';

const data = JSON.parse(readFileSync('public/space/apophis-2029.json', 'utf8')) as ApophisData;

describe('Apophis', () => {
  it('comes nearest when and where JPL says, nearer than the geostationary satellites', () => {
    const { ms, position } = closest(data);
    expect(new Date(ms).toISOString()).toBe('2029-04-13T21:45:00.000Z');
    expect(Math.abs(position.length() / 1000 - 38_011)).toBeLessThan(2);
    expect(position.length()).toBeLessThan(GEOSTATIONARY_M);
    expect(heightText(position)).toBe('31,600 km up');
  });

  it('moves past at 7.4 km/s, and is nowhere outside its table', () => {
    const at = Date.parse('2029-04-13T21:42:30Z');
    const [a, b] = [new THREE.Vector3(), new THREE.Vector3()];
    expect(apophisAt(data, at, a) && apophisAt(data, at + 60_000, b)).toBe(true);
    expect(a.distanceTo(b) / 60_000).toBeCloseTo(7.42, 1);
    expect(apophisAt(data, Date.parse('2026-12-22T00:00:00Z'), a)).toBe(false);
    expect(apophisAt(data, Date.parse('2029-04-14T12:00:01Z'), a)).toBe(false);
  });
});

describe('Chelyabinsk', () => {
  it('comes in from the east-southeast, over the length its slope gives', () => {
    const [first, brightest] = chelyabinskLine();
    expect((first.length() - EARTH_RADIUS_M) / 1000).toBeCloseTo(CHELYABINSK.firstSeenKm, 0);
    expect((brightest.length() - EARTH_RADIUS_M) / 1000).toBeCloseTo(CHELYABINSK.brightestKm, 0);
    // 73.7 km of height at 18.3 degrees is 235 km of path on a flat Earth, a little less on a round one.
    const km = first.distanceTo(brightest) / 1000;
    expect(km).toBeGreaterThan(215);
    expect(km).toBeLessThan(235);
    const lon = Math.atan2(first.y, first.x) * (180 / Math.PI);
    const lat = Math.asin(first.z / first.length()) * (180 / Math.PI);
    expect(lon).toBeGreaterThan(64);
    expect(lat).toBeLessThan(CHELYABINSK.lat);
  });
});
