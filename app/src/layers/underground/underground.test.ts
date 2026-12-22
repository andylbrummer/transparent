import * as THREE from 'three';
import { describe, it, expect } from 'vitest';
import { EARTH_RADIUS_M } from '@transparent-earth/core';
import { NO_AQUIFER, aquiferBody, aquiferLabel, nearestCell, type AquiferGrid } from './aquifers';
import { decodeFaultPlanes, faultLabel, pointAtDepth, type FaultPlane } from './faults';
import { LocalFrame, apartM } from './place';
import { farFirst, regionOf, ruptureLengthM } from './quakes';
import { rockLabel, rockSheet, surfaceUnder } from './rock-layers';
import { sedimentLabel, sedimentSheet, tilesNear } from './sediment';
import { joinSheets } from './sheets';

describe('LocalFrame', () => {
  it('measures heights from the ground the viewer stands on', () => {
    const denver = new LocalFrame(39.74, -104.99, 1_600);
    const height = (elevationM: number): number => denver.at(39.74, -104.99, elevationM, new THREE.Vector3()).add(denver.origin).length() - EARTH_RADIUS_M;
    expect(height(1_600)).toBeCloseTo(0, 3);
    expect(height(0)).toBeCloseTo(-1_600, 3);
  });

  it('finds the way apart across the date line', () => {
    expect(apartM({ lat: 0, lon: 179.5 }, { lat: 0, lon: -179.5 })).toBeCloseTo(111_195, -2);
  });
});

describe('local earthquakes', () => {
  it('asks for the region, to half a degree, and not for the place', () => {
    expect(regionOf(30.2672, -97.7431)).toEqual({ latitude: 30.5, longitude: -97.5 });
  });

  it('draws a magnitude 7 some fifty kilometres long and a 5 about three', () => {
    expect(ruptureLengthM(7) / 1000).toBeCloseTo(48.98, 1);
    expect(ruptureLengthM(5) / 1000).toBeCloseTo(3.24, 1);
  });

  it('puts the far ones first', () => {
    expect([...farFirst(Float32Array.from([1, 0, 0, 9, 0, 0, 4, 0, 0]), new THREE.Vector3())]).toEqual([1, 2, 0]);
  });
});

describe('fault planes', () => {
  const fault: FaultPlane = { name: 'Test', dip: 45, azimuth: 90, topM: 2_000, bottomM: 15_000, edge: false, line: [] };

  it('decodes the columns, each line on its own', () => {
    const columns = { name: ['A', 'B'], dip: [60, 90], azimuth: [0, 90], top10: [0, 20], bottom10: [150, 120], edge: [0, 1] };
    const planes = decodeFaultPlanes({ quantumPerDegree: 100, ...columns, points: [2, 1], lon: [1000, 10, -500], lat: [3000, 5, 100] });
    expect(planes.map((plane) => plane.line)).toEqual([[{ lat: 30, lon: 10 }, { lat: 30.05, lon: 10.1 }], [{ lat: 1, lon: -5 }]]);
    expect(planes[1]).toMatchObject({ name: 'B', topM: 2_000, bottomM: 12_000, edge: true });
  });

  it('goes as far over toward the dip as it goes down, at 45 degrees', () => {
    const deep = pointAtDepth(fault, { lat: 0, lon: 0 }, 10_000);
    expect(apartM({ lat: 0, lon: 0 }, deep)).toBeCloseTo(10_000, 0);
    expect(deep.lon).toBeGreaterThan(0);
    // Measured from its upper edge when that is what the line is.
    expect(apartM({ lat: 0, lon: 0 }, pointAtDepth({ ...fault, edge: true }, { lat: 0, lon: 0 }, 10_000))).toBeCloseTo(8_000, 0);
    expect(pointAtDepth({ ...fault, dip: 90 }, { lat: 3, lon: 4 }, 10_000)).toEqual({ lat: 3, lon: 4 });
  });

  it('says which way it leans and how deep it goes', () => {
    expect(faultLabel(fault)).toBe('Test · dips 45° east · to 15 km');
    expect(faultLabel({ ...fault, name: '', dip: 90 })).toBe('upright · to 15 km');
  });
});

describe('aquifers', () => {
  const grid: AquiferGrid = { id: 'x', name: 'X', west: 0, south: 0, stepDeg: 0.01, cols: 3, rows: 2 };
  const none = NO_AQUIFER;
  const values = Int16Array.from([100, 100, none, 100, 100, none, 40, 40, none, 40, 40, none]);

  it('closes the body: a top, a bottom and four walls round one square', () => {
    const body = aquiferBody(grid, values, new LocalFrame(0, 0, 0))!;
    expect(body.elevations).toHaveLength(8);
    expect(body.indices).toHaveLength(6 * 6);
  });

  it('is nothing far from the place', () => {
    expect(aquiferBody(grid, values, new LocalFrame(40, 40, 0))).toBeNull();
  });

  it('names the nearest of it by its depth under the viewer, or by how far it is', () => {
    expect(nearestCell(grid, values, 0, 0.02)).toMatchObject({ lat: 0, lon: 0.01, topM: 100, bottomM: 40 });
    expect(aquiferLabel('X', 300, { topM: 100, bottomM: 40, distanceM: 0 })).toBe('X · 200 m to 260 m down');
    expect(aquiferLabel('X', 100, { topM: 100, bottomM: 40, distanceM: 0 })).toBe('X · from the surface to 60 m down');
    expect(aquiferLabel('X', 100, { topM: 100, bottomM: 40, distanceM: 12_000 })).toBe('X · 60 m thick · 12 km away');
  });
});

describe('joinSheets', () => {
  it('keeps each sheet on its own vertices', () => {
    const sheet = { positions: new Float32Array(9), colors: new Float32Array(9), elevations: new Float32Array(3), indices: Uint32Array.from([0, 1, 2]) };
    expect([...joinSheets([sheet, sheet]).indices]).toEqual([0, 1, 2, 3, 4, 5]);
  });
});

describe('sediment', () => {
  const index = { tileDeg: 1, stepsPerDegree: 1, tiles: [[0, 0], [0, 179], [0, -180]] as const };

  it('finds the tiles within reach, over the date line too', () => {
    expect(tilesNear(index, 0.5, 179.9, 50_000)).toEqual([[0, 179], [0, -180]]);
    expect(tilesNear(index, 0.5, 90, 50_000)).toEqual([]);
  });

  it('lies as far under the sea floor as it is thick, and leaves out the land', () => {
    const at = new LocalFrame(0.5, 0.5, 0);
    const part = sedimentSheet(index, [0, 0], Int16Array.from([500, 500, 2_000, 500]), at, () => -3_000)!;
    expect([...part.sheet.elevations]).toEqual([-3_500, -3_500, -5_000, -3_500]);
    expect(part.sheet.indices).toHaveLength(6);
    expect(sedimentSheet(index, [0, 0], Int16Array.from([500, 500, -32768, 500]), at, () => -3_000)).toBeNull();
  });

  it('says how thick', () => {
    expect([sedimentLabel(13_505), sedimentLabel(104)]).toEqual(['13.5 km of sediment', '100 m of sediment']);
  });
});

describe('rock layers', () => {
  const grid = { west: 0, south: 0, stepDeg: 0.1, cols: 2, rows: 2, unitM: 10, surfaces: ['moho'] };
  const values = Int16Array.from([-3_600, -3_600, -3_500, -3_500]);

  it('puts a surface at its height, in metres', () => {
    expect([...rockSheet(grid, values, 0xffffff, new LocalFrame(0, 0, 0))!.elevations]).toEqual([-36_000, -36_000, -35_000, -35_000]);
    expect(surfaceUnder(grid, values, 0.1, 0)).toBe(-35_000);
    expect(surfaceUnder(grid, values, 5, 5)).toBeNull();
    expect(rockSheet(grid, values, 0xffffff, new LocalFrame(40, 40, 0))).toBeNull();
  });

  it('says how deep', () => {
    expect([rockLabel('X', 36_334), rockLabel('X', 2_140), rockLabel('X', 20)]).toEqual(['X · 36 km down', 'X · 2.1 km down', 'X · at the surface']);
  });
});
