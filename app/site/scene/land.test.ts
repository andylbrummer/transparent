import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { comeBy, landGeometry, sheetGeometry } from './land';
import { readPlace, type Sheet } from './pack';

const sheet = (name: string, lift: number): Sheet => ({
  name, positions: Float32Array.from([0, lift, 0, 1, lift, 0, 0, lift - 2, 1]), triangles: Uint32Array.from([0, 1, 2]),
});

describe('the faults as one shape', () => {
  it('keeps every sheet its own points, brightness and floor', () => {
    const geometry = sheetGeometry([sheet('San Andreas', 0), sheet('Sierra Madre', -5)], /Andreas/);
    expect([...geometry.index!.array]).toEqual([0, 1, 2, 3, 4, 5]);
    expect([...geometry.attributes.aBright.array]).toEqual([1, 1, 1, 0, 0, 0]);
    expect([...geometry.attributes.aFloorKm.array]).toEqual([-2, -2, -2, -7, -7, -7]);
    expect(geometry.attributes.position.array[3 * 3 + 1]).toBe(-5);
  });
});

describe('the land', () => {
  const file = gunzipSync(readFileSync('site/public/scene/everest.bin'));
  const data = readPlace(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);

  it('draws each triangle once, whatever the order', () => {
    const grid = data.near;
    const index = landGeometry(grid, 0, 1).index!.array;
    const n = Math.sqrt(landGeometry(grid, 0, 1).attributes.position.count);
    expect(index.length).toBe(6 * (n - 1) ** 2);
    const seen = new Set<number>();
    for (let i = 0; i < index.length; i += 3) seen.add(index[i] * 4 + (index[i + 2] - index[i] === 1 ? 0 : 1));
    expect(seen.size).toBe(2 * (n - 1) ** 2);
  });
});

describe('the earthquakes that have come', () => {
  it('counts those not after the moment', () => {
    const seconds = Float32Array.from([1, 2, 2, 5]);
    expect([0, 1, 2, 4.9, 5, 9].map((t) => comeBy(seconds, t))).toEqual([0, 1, 3, 3, 4, 4]);
  });

  it.each(['los-angeles', 'mount-fuji', 'everest'])('has those of %s in order, or some would be left out', (id) => {
    const packed = gunzipSync(readFileSync(`site/public/scene/${id}.bin`));
    const { days } = readPlace(packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.byteLength) as ArrayBuffer).quakes;
    for (let i = 1; i < days.length; i++) if (days[i] < days[i - 1]) throw new Error(`${id}: earthquake ${i} is before the one ahead of it`);
  });
});
