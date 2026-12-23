import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { FLIGHTS, NORTHRIDGE, NORTHRIDGE_S, dayAt, placeAt, secondOf, valueAt } from './flight';
import { landAt, readPlace, readSteps, type PlaceData } from './pack';
import { dateAt } from './los-angeles';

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
      expect(data.quakes.days[i]).toBeGreaterThan(0);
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

describe('the earthquakes of Los Angeles', () => {
  const { quakes } = place('los-angeles');
  const { clock } = FLIGHTS[0];
  const northridge = Date.parse(NORTHRIDGE) / 86_400_000;
  it('has the Northridge earthquake at its minute, the largest of all', () => {
    const largest = quakes.magnitudes.indexOf(Math.max(...quakes.magnitudes));
    expect(quakes.magnitudes[largest]).toBeCloseTo(6.7, 2);
    expect(quakes.days[largest]).toBeCloseTo(northridge, 6);
    expect(secondOf(clock, quakes.days[largest])).toBeCloseTo(NORTHRIDGE_S, 4);
    expect(dateAt(NORTHRIDGE_S)).toMatch(/^Jan 17, 1994, 4:30\sAM$/);
  });
  it('plays them in the order they happened, the first day at two hours a second', () => {
    for (let i = 1; i < quakes.count; i++) expect(secondOf(clock, quakes.days[i])).toBeGreaterThanOrEqual(secondOf(clock, quakes.days[i - 1]));
    expect(secondOf(clock, northridge + 10 / 24) - NORTHRIDGE_S).toBeCloseTo(5, 4);
    expect(quakes.days.filter((day) => day >= northridge && day < northridge + 1).length).toBeGreaterThan(500);
  });
  it('reads the clock both ways', () => {
    for (const t of [8, 16, 20, 33, 40]) expect(secondOf(clock, dayAt(clock, t))).toBeCloseTo(t, 6);
  });
});
