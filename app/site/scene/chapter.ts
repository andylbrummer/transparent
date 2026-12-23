/** What a chapter of the landing page's film gives the stage (stage.ts), which owns the one canvas, the clock and the drag. */

import * as THREE from 'three';
import type { Vec3 } from './flight';

export interface ChapterView {
  /** Turned by hand away from the camera's own path, radians: easing back to 0 when let go. */
  readonly yaw: number;
  readonly pitch: number;
  /** Width over height. */
  readonly aspect: number;
}

/** A name pinned to a thing in the scene. The words are copy.json's, by id. */
export interface PinnedLabel {
  readonly id: string;
  /** Where it is on the canvas, 0 to 1 from the top left. */
  readonly x: number;
  readonly y: number;
  /** 0 hidden to 1. */
  readonly shown: number;
}

export interface ChapterFrame {
  /** What the counter reads: a height or depth under 0, or a distance, km; or, for the sky, how wide the view is, degrees. */
  readonly km?: number;
  readonly degrees?: number;
  /** How many times the picture's own differences are stretched, where they are: the counter then reads that. */
  readonly contrast?: number;
  /** The date the scene has got to, as the counter should put it. */
  readonly date?: string;
  readonly labels: readonly PinnedLabel[];
  /** The id of the line of copy that goes with this moment. */
  readonly caption: string;
}

export interface ChapterScene {
  /**
   * Draws the moment `t` seconds in, onto the renderer's current target, all of it cleared. `t` mostly moves on by a
   * frame, but may jump either way: a simulation then starts over and catches up. The same `t` gives the same picture.
   */
  draw(t: number, view: ChapterView): ChapterFrame;
  dispose(): void;
}

export interface Chapter {
  readonly id: string;
  readonly seconds: number;
  /** The moment that stands for the whole: the still picture. */
  readonly poster: number;
  /** Moments that between them draw with every shader the chapter has (ready.ts); its first, if not given. */
  readonly looks?: readonly number[];
  /** `base` is the folder of the site's own files (public/scene), ending in a slash. */
  load(renderer: THREE.WebGLRenderer, base: string): Promise<ChapterScene>;
}

/** Turns a camera by the hand's yaw and pitch, about where it stands. */
export function aim(camera: THREE.PerspectiveCamera, eye: Vec3, look: Vec3, view: ChapterView): void {
  camera.up.set(0, 1, 0);
  camera.position.set(...eye);
  camera.lookAt(...look);
  camera.rotateY(view.yaw);
  camera.rotateX(view.pitch);
  camera.aspect = view.aspect;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

/** Where the names of things in a scene fall on the canvas, each fading in and out over a second at its own times. */
export function pinned(
  labels: readonly { readonly id: string; readonly at: Vec3; readonly from: number; readonly to: number }[], t: number, camera: THREE.PerspectiveCamera,
): PinnedLabel[] {
  const at = new THREE.Vector3();
  return labels.map((label) => {
    at.set(...label.at).project(camera);
    const inView = at.z < 1 && Math.abs(at.x) < 0.98 && Math.abs(at.y) < 0.96;
    const shown = Math.min(1, Math.max(0, t - label.from), Math.max(0, label.to - t));
    return { id: label.id, x: (at.x + 1) / 2, y: (1 - at.y) / 2, shown: inView ? shown : 0 };
  });
}
