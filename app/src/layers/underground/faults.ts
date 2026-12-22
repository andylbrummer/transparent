/**
 * Faults as the sheets they are: from the line they make on the surface, or the edge they start from, down at the angle they
 * dip to the depth they are thought to break to. Only the faults a catalogue gives all of that for
 * (tools/pipeline/generate_fault_planes.py); the rest stay the lines of the Active faults switch.
 */

import * as THREE from 'three';
import { EARTH_RADIUS_M } from '@transparent-earth/core';
import type { NearEyes } from '../../render/near-eyes';
import type { LayerContext, LayerInstance } from '../types';
import { apartM, createLocalLayer, type LocalContent, type LocalFrame } from './place';
import { sheetPasses } from './sheets';

const REACH_M = 150_000;
const LABELLED = 10;
const DEG = Math.PI / 180;
/** The lines' own colours (render/outlines.ts) say how a fault slips; a sheet says which way it leans: from steep to flat. */
export const STEEP_COLOR = 0xffc06b;
export const FLAT_COLOR = 0xff5fa2;

/** The shape of app/public/geo/fault-planes.json: columns, one entry a fault but for `lon` and `lat`. */
export interface FaultPlaneData {
  readonly quantumPerDegree: number;
  readonly name: readonly string[];
  readonly dip: readonly number[];
  /** Degrees from north the fault dips toward. */
  readonly azimuth: readonly number[];
  readonly top10: readonly number[];
  readonly bottom10: readonly number[];
  /** 1: the line is the fault's upper edge, at its top. 0: it is the trace on the surface. */
  readonly edge: readonly number[];
  readonly points: readonly number[];
  readonly lon: readonly number[];
  readonly lat: readonly number[];
}

export interface FaultPlane {
  readonly name: string;
  readonly dip: number;
  readonly azimuth: number;
  readonly topM: number;
  readonly bottomM: number;
  readonly edge: boolean;
  readonly line: readonly { readonly lat: number; readonly lon: number }[];
}

export function decodeFaultPlanes(data: FaultPlaneData): FaultPlane[] {
  let at = 0;
  return data.points.map((count, i) => {
    let lon = 0;
    let lat = 0;
    const line = Array.from({ length: count }, () => {
      lon += data.lon[at];
      lat += data.lat[at];
      at++;
      return { lat: lat / data.quantumPerDegree, lon: lon / data.quantumPerDegree };
    });
    return { name: data.name[i], dip: data.dip[i], azimuth: data.azimuth[i], topM: data.top10[i] * 100, bottomM: data.bottom10[i] * 100, edge: data.edge[i] === 1, line };
  });
}

/** Where the fault is at a depth under a point of its line: moved over toward the dip by as much as the dip asks. */
export function pointAtDepth(fault: FaultPlane, vertex: { lat: number; lon: number }, depthM: number): { lat: number; lon: number } {
  const down = depthM - (fault.edge ? fault.topM : 0);
  const across = fault.dip >= 90 ? 0 : down / Math.tan(fault.dip * DEG);
  const lat = vertex.lat + (across * Math.cos(fault.azimuth * DEG)) / EARTH_RADIUS_M / DEG;
  return { lat, lon: vertex.lon + (across * Math.sin(fault.azimuth * DEG)) / (EARTH_RADIUS_M * Math.cos(vertex.lat * DEG)) / DEG };
}

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

export function faultLabel(fault: FaultPlane): string {
  const lean = fault.dip >= 85 ? 'upright' : `dips ${String(fault.dip)}° ${COMPASS[Math.round(fault.azimuth / 45) % 8]}`;
  const depth = `to ${String(Math.round(fault.bottomM / 1000))} km`;
  return [fault.name, lean, depth].filter((part) => part !== '').join(' · ');
}

function build(frame: LocalFrame, nearEyes: NearEyes, faults: readonly FaultPlane[]): LocalContent {
  const vertices = faults.reduce((sum, fault) => sum + 2 * fault.line.length, 0);
  const positions = new Float32Array(vertices * 3);
  const colors = new Float32Array(vertices * 3);
  const elevations = new Float32Array(vertices);
  const indices: number[] = [];
  const point = new THREE.Vector3();
  const color = new THREE.Color();
  const steep = new THREE.Color(STEEP_COLOR);
  const flat = new THREE.Color(FLAT_COLOR);
  let v = 0;
  for (const fault of faults) {
    color.copy(flat).lerp(steep, Math.min(1, Math.max(0, (fault.dip - 20) / 70)));
    fault.line.forEach((vertex, i) => {
      for (const depthM of [fault.topM, fault.bottomM]) {
        const { lat, lon } = pointAtDepth(fault, vertex, depthM);
        frame.at(lat, lon, -depthM, point).toArray(positions, v * 3);
        color.toArray(colors, v * 3);
        elevations[v++] = -depthM;
      }
      if (i > 0) indices.push(v - 4, v - 3, v - 2, v - 3, v - 1, v - 2);
    });
  }
  const passes = sheetPasses({ positions, colors, elevations, indices: Uint32Array.from(indices) }, { opacity: 0.28, intervalM: 5_000, reachM: REACH_M, holeM: 1_500, order: 1 }, nearEyes);
  const named = faults.filter((fault) => fault.name !== '').slice(0, LABELLED);
  return {
    objects: passes.meshes,
    labels: named.map((fault, priority) => {
      const midM = (fault.topM + fault.bottomM) / 2;
      const { lat, lon } = pointAtDepth(fault, fault.line[Math.floor(fault.line.length / 2)], midM);
      return { text: faultLabel(fault), priority, position: frame.at(lat, lon, -midM, new THREE.Vector3()) };
    }),
    status: faults.length === 0 ? 'none known with a dip here' : `${String(faults.length)} here`,
    dispose: () => passes.dispose(),
  };
}

export async function createFaultPlanesLayer(context: LayerContext): Promise<LayerInstance> {
  const all = decodeFaultPlanes(await context.fetchJson<FaultPlaneData>(context.assetUrl('geo/fault-planes.json')));
  return createLocalLayer(context, {
    name: 'fault-planes',
    movedM: 10_000,
    labelRank: 4.6,
    labelColor: '#ffd08a',
    load(frame, nearEyes) {
      const near = all
        .map((fault) => ({ fault, distanceM: Math.min(...fault.line.map((vertex) => apartM(frame, vertex))) }))
        .filter(({ distanceM }) => distanceM < REACH_M)
        .sort((a, b) => a.distanceM - b.distanceM);
      return Promise.resolve(build(frame, nearEyes, near.map(({ fault }) => fault)));
    },
  });
}
