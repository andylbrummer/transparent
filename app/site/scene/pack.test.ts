import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { FLIGHTS, placeAt, valueAt } from './flight';
import { landAt, readPlace, readSteps, type PlaceData } from './pack';
import { CELL_KM, CELLS, PERIOD_S, STEP_S, push, shearSpeed } from './los-angeles/wave';

function place(id: string): PlaceData {
  const file = gunzipSync(readFileSync(`site/public/scene/${id}.bin`));
  return readPlace(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
}

describe('the places the film flies over', () => {
  it('undoes the steps, back and forth over nothing', () => {
    // 3, 1, -300: steps of +3, -2 and -301, as 6, 3 and 601.
    expect([...readSteps(Uint8Array.from([6, 3, 601 & 255, 0, 0, 601 >> 8]))]).toEqual([3, 1, -300]);
  });

  it.each([['los-angeles', 23.4, -4.3, 3.07, 145], ['mount-fuji', 0, 0, 3.78, 3], ['everest', 0, 0, 8.85, 1]])('has %s where it is', (id, east, south, km, sheets) => {
    const data = place(id);
    let highest = -Infinity;
    for (let e = -1.5; e <= 1.5; e += 0.05) for (let s = -1.5; s <= 1.5; s += 0.05) highest = Math.max(highest, landAt(data, east + e, south + s));
    // Smoothed to the grid, a sharp top is a little lower; never higher.
    expect(highest).toBeGreaterThan(km - 0.15);
    expect(highest).toBeLessThan(km + 0.02);
    expect(data.sheets).toHaveLength(sheets);
    for (const sheet of data.sheets) expect(Math.max(...sheet.triangles)).toBeLessThan(sheet.positions.length / 3);
    for (let i = 0; i < data.quakes.count; i++) {
      expect(data.quakes.positions[3 * i + 1]).toBeLessThan(9);
      expect(data.quakes.years[i]).toBeGreaterThanOrEqual(1970);
    }
  });
});

describe('the flights', () => {
  it.each(FLIGHTS)('$id goes through its keys', (flight) => {
    for (const key of flight.keys) placeAt(flight.keys, key.t, 'eye').forEach((value, axis) => { expect(value).toBeCloseTo(key.eye[axis], 6); });
    expect(flight.keys[flight.keys.length - 1].t).toBe(flight.seconds);
    expect(valueAt(flight.glass, 0)).toBe(0);
    expect(valueAt(flight.glass, flight.seconds)).toBe(1);
  });
});

describe('the simulated wave', () => {
  it('keeps to the step a three-dimensional grid is stable at', () => {
    for (let depth = 0; depth < CELLS * CELL_KM; depth++) expect((shearSpeed(depth) * STEP_S) / CELL_KM).toBeLessThan(1 / Math.sqrt(3));
  });
  it('pushes one shock at a time', () => {
    const { shocks = [], waveRate = 1 } = FLIGHTS[0];
    shocks.slice(1).forEach((shock, i) => { expect(Math.abs(push((shock.at - shocks[i].at) * waveRate))).toBeLessThan(0.02); });
    expect(push(PERIOD_S)).toBe(1);
  });
});
