/**
 * What the layers of the rock round the viewer share: the place they are drawn for, when it is loaded again, and the
 * frame they are drawn in.
 *
 * The app's sphere passes through the ground where the viewer stands (view/standing-place.ts), so a depth given from
 * the sea is measured here from the height of that ground, and everything lies as deep under the land drawn over it
 * (layers/terrain) as it really does.
 */

import * as THREE from 'three';
import { EARTH_RADIUS_M } from '@transparent-earth/core';
import { ecefAtDepth } from '../../render/interior';
import type { GroupLabel, LabelGroup } from '../../render/labels';
import { NearEyes } from '../../render/near-eyes';
import { layeredSampler } from '../../render/skyline';
import { loadMosaic } from '../../render/skyline-loader';
import type { SurfacePosition } from '../../sensors';
import type { FrameState, LayerContext, LayerInstance } from '../types';

/** Beyond this height, over the ground or under it, one region's rock is a speck on the globe: neither asked for nor drawn. */
export const REACH_M = 300_000;
/** Names keep the planet's eye spacing in the viewer: until the two spacings agree they would lie off what they name. */
const NAMES_IN_VIEWER_FROM_M = 1_000;
/** Data that failed are asked for again after this long. */
const RETRY_MS = 20_000;

/** Metres along the ground between two places. */
export function apartM(a: Pick<SurfacePosition, 'lat' | 'lon'>, b: Pick<SurfacePosition, 'lat' | 'lon'>): number {
  const dLat = THREE.MathUtils.degToRad(b.lat - a.lat);
  const dLon = THREE.MathUtils.degToRad(((b.lon - a.lon + 540) % 360) - 180) * Math.cos(THREE.MathUtils.degToRad(a.lat));
  return Math.hypot(dLat, dLon) * EARTH_RADIUS_M;
}

/** A place with the height of its ground, and metres from its point on the sphere. */
export class LocalFrame {
  /** The place's point on the sphere, ECEF. */
  readonly origin: THREE.Vector3;

  constructor(
    readonly lat: number,
    readonly lon: number,
    /** Height of the ground at the place over the sea, metres; the sea counts as 0. */
    readonly groundM: number,
  ) {
    this.origin = ecefAtDepth(lon, lat, 0, new THREE.Vector3());
  }

  /** A point `elevationM` over the sea (negative under it), ECEF axes, from the origin: small enough for float32. */
  at(lat: number, lon: number, elevationM: number, target: THREE.Vector3): THREE.Vector3 {
    return ecefAtDepth(lon, lat, (this.groundM - elevationM) / 1000, target).sub(this.origin);
  }
}

async function frameAt(place: SurfacePosition, signal: AbortSignal): Promise<LocalFrame> {
  const mosaic = await loadMosaic(place.lat, place.lon, { z: 10, radiusM: 100 }, signal);
  const groundM = layeredSampler([mosaic])(place.lat, place.lon);
  // Without it everything would hang at the wrong depth, by a kilometre and a half in Denver.
  if (Number.isNaN(groundM)) throw new Error('no elevation for the place');
  return new LocalFrame(place.lat, place.lon, Math.max(0, groundM));
}

export interface LocalContent {
  /** Drawn in the frame's metres. Materials take their eye shift from the NearEyes they were given. */
  readonly objects: readonly THREE.Object3D[];
  /** Positions in the frame's metres. */
  readonly labels: readonly GroupLabel[];
  /** For the chip beside the switch; null for none. */
  readonly status: string | null;
  update?(frame: FrameState): void;
  dispose(): void;
}

export interface LocalLayerOptions {
  readonly name: string;
  /** Loaded again when the viewer has gone this far. */
  readonly movedM: number;
  readonly labelRank: number;
  readonly labelColor: string;
  load(frame: LocalFrame, nearEyes: NearEyes, signal: AbortSignal): Promise<LocalContent>;
}

/** A layer of what lies round the viewer: `load` builds it for a place, and this keeps it to where the viewer is. */
export function createLocalLayer(context: LayerContext, options: LocalLayerOptions): LayerInstance {
  const nearEyes = new NearEyes();
  const group = new THREE.Group();
  group.name = options.name;
  group.visible = false;
  context.earthRoot.add(group);
  let visible = false;
  let content: LocalContent | null = null;
  let labels: LabelGroup | null = null;
  let wanted: SurfacePosition | null = null;
  let abort: AbortController | null = null;
  let retryAtMs = Infinity;

  function clear(): void {
    labels?.remove();
    labels = null;
    group.clear();
    content?.dispose();
    content = null;
  }

  function show(frame: LocalFrame, next: LocalContent): void {
    clear();
    content = next;
    group.position.copy(frame.origin);
    for (const object of next.objects) {
      object.frustumCulled = false;
      nearEyes.attach(object);
      group.add(object);
    }
    labels = context.addLabels({
      rank: options.labelRank,
      style: { fontPx: 11, color: options.labelColor, offsetYPx: 0 },
      frame: 'earth',
      terse: false,
      labels: next.labels.map((label) => ({ ...label, position: label.position.clone().add(frame.origin) })),
    });
    labels.setVisible(false);
    context.setStatus(next.status);
  }

  function follow(place: SurfacePosition): void {
    if (wanted && apartM(wanted, place) < options.movedM && performance.now() < retryAtMs) return;
    abort?.abort();
    const mine = (abort = new AbortController());
    wanted = place;
    retryAtMs = Infinity;
    // Another place's rock is not shown under this one while this one's is on its way.
    clear();
    context.setStatus('loading…');
    frameAt(place, mine.signal)
      .then(async (frame) => ({ frame, next: await options.load(frame, nearEyes, mine.signal) }))
      .then(
        ({ frame, next }) => {
          if (mine.signal.aborted) next.dispose();
          else show(frame, next);
        },
        (error: unknown) => {
          if (mine.signal.aborted) return;
          console.warn(`${options.name}:`, error);
          context.setStatus('unavailable · will try again', 'error');
          retryAtMs = performance.now() + RETRY_MS;
        },
      );
  }

  return {
    setVisible(next) {
      visible = next;
      if (next) return;
      group.visible = false;
      labels?.setVisible(false);
    },
    update(frame) {
      const heightM = Math.abs(frame.camera.position.length() - EARTH_RADIUS_M);
      const inReach = heightM < REACH_M;
      if (inReach) follow(frame.position);
      const inViewer = frame.eyes === 2;
      group.visible = visible && inReach;
      labels?.setVisible(group.visible && (!inViewer || heightM >= NAMES_IN_VIEWER_FROM_M));
      if (!group.visible) return;
      nearEyes.update(frame.camera, inViewer);
      content?.update?.(frame);
    },
    dispose() {
      abort?.abort();
      clear();
      group.removeFromParent();
    },
  };
}
