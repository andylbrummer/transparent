import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  AIA_GEOMETRY,
  CLOUD_KEYS,
  HMI_GEOMETRY,
  STORM_FOLDER,
  SUN_PICTURE_KEYS,
  sightingAlpha,
  sightingColor,
  sunPictureFile,
  windAt,
  windTimeMs,
  type StormData,
} from './data';
import { WIND_1859, modelOfRow, strongest } from './shield';
import { dynamicPressureNPa, shueMagnetopause } from '../magnetosphere/space-weather';
import { solarRadiusPx } from '../sun/products';
import { computeSunState } from '../sun/solar-frame';

const folder = `public/${STORM_FOLDER}`;
const data = JSON.parse(readFileSync(`${folder}storm.json`, 'utf8')) as StormData;

describe('the pictures', () => {
  it('has a file of 9 May 2024 for every choice offered', () => {
    const pictures = [...SUN_PICTURE_KEYS.map((key) => sunPictureFile(data, key)), ...data.cloud];
    for (const picture of pictures) {
      expect(existsSync(folder + picture.file)).toBe(true);
      expect(picture.time.startsWith('2024-05-09T')).toBe(true);
    }
    expect(data.cloud.map((frame) => frame.key)).toEqual([...CLOUD_KEYS]);
  });

  it('draws the disc at the size a limb fit finds it in the files', () => {
    const { radiusArcsec } = computeSunState(new Date('2024-05-09T09:15:00Z'));
    expect(Math.abs(solarRadiusPx(AIA_GEOMETRY, radiusArcsec) / 396.1 - 1)).toBeLessThan(0.01);
    expect(Math.abs(solarRadiusPx(HMI_GEOMETRY, radiusArcsec) / 471.4 - 1)).toBeLessThan(0.01);
  });
});

describe('the wind', () => {
  it('pushes the edge inside the ring of geostationary satellites, and not before the shock', () => {
    const shock = Date.parse('2024-05-10T17:05:00Z');
    for (const row of data.wind.filter((r) => windTimeMs(data, r) < shock)) expect(modelOfRow(row).r0).toBeGreaterThan(8);
    expect(modelOfRow(strongest(data)).r0).toBeCloseTo(4.73, 1);
  });

  it('holds a reading until the next, and has none away from the storm', () => {
    const [first, second] = data.wind;
    expect(windAt(data, windTimeMs(data, first))).toBe(first);
    expect(windAt(data, windTimeMs(data, second) - 1)).toBe(first);
    expect(windAt(data, windTimeMs(data, first) - 1)).toBeNull();
    expect(windAt(data, Date.parse('2026-12-22T00:00:00Z'))).toBeNull();
  });

  it('gives 1859 the range the caption and the guide state', () => {
    const noses = WIND_1859.map((wind) => shueMagnetopause(wind.bzNt, dynamicPressureNPa(wind.densityCm3, wind.speedKmS)).r0);
    expect(noses[0]).toBeCloseTo(5.3, 1);
    expect(noses[2]).toBeCloseTo(3.7, 1);
  });
});

describe('the sightings', () => {
  const [first] = data.sightings;
  const madeMs = Date.parse(data.start) + first[0] * 60_000;

  it('are in order, on the Earth, and none from before the storm reached it', () => {
    let last = 305;
    for (const [minutes, lon, lat, colours] of data.sightings) {
      expect(minutes).toBeGreaterThanOrEqual(last);
      last = minutes;
      expect(Math.abs(lat)).toBeLessThanOrEqual(90);
      expect(Math.abs(lon)).toBeLessThanOrEqual(180);
      expect(colours).toMatch(/^[rgbp]*$/);
    }
  });

  it('appear when made, dim after an hour, and all show away from the storm', () => {
    expect(sightingAlpha(data, first, madeMs - 60_000)).toBe(0);
    expect(sightingAlpha(data, first, madeMs)).toBe(1);
    expect(sightingAlpha(data, first, madeMs + 2 * 3_600_000)).toBeLessThan(1);
    expect(sightingAlpha(data, first, Date.parse('2026-12-22T00:00:00Z'))).toBe(1);
  });

  it('take the colour of the red when red was seen', () => {
    expect(sightingColor('gr')).toBe(sightingColor('r'));
    expect(sightingColor('')).not.toBe(sightingColor('g'));
  });
});
