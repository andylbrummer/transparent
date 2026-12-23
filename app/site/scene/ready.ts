/** Has a chapter's shaders made before it shows: made at the first frame that needs them, they stop the page for up to a second. */

import type * as THREE from 'three';
import type { Chapter, ChapterScene } from './chapter';

/**
 * Goes through the chapter's looks with every drawing asked for turned into "make what this needs": the graphics driver does that beside
 * the page. Done when all of them are.
 */
export async function ready(renderer: THREE.WebGLRenderer, chapter: Chapter, scene: ChapterScene): Promise<void> {
  const making: Promise<unknown>[] = [];
  const { render } = renderer;
  const target = renderer.getRenderTarget();
  renderer.render = (what, camera) => { making.push(renderer.compileAsync(what, camera)); };
  try {
    for (const t of chapter.looks ?? [0]) scene.draw(t, { yaw: 0, pitch: 0, aspect: 1.6 });
  } finally {
    renderer.render = render;
    renderer.setRenderTarget(target);
  }
  await Promise.all(making);
}
