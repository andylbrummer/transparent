/**
 * The Bullwinkle platform, Green Canyon 65, Gulf of Mexico, at its own size: from a boat's height on the sea, the water is drawn away from round it
 * down to the floor 412 m below, and then from the whole sea floor for 16 km each way, with its mounds and basins. That turns to glass, and
 * the wells go on down along the paths their drillers surveyed, to the bowl of sand many of them were drilled for.
 *
 * The wells, their places, what was reported in them and the shape of the sea floor are data (platform.json, platform-floor.bin). The bowl is a
 * model: the round one nearest to the depths the wells met the sand at. The steel is a schematic to published dimensions: see jacket.ts.
 * The floor within 400 m of the platform, its mud and the light are drawn, not measured. Everything is to one scale; pipes too thin to see are drawn a pixel or so wide.
 */

import * as THREE from 'three';
import { aim, pinned, type Chapter, type ChapterScene } from '../chapter';
import { placeAt, valueAt, type Vec3 } from '../flight';
import { Glow, SAMPLES } from '../post';
import { backMesh, boxMesh, floorMesh, GLOWERS, lampPoints, reliefMesh, sandMesh, seaMesh, steelMesh, wellMesh, type Shared, type Strand } from './gpu';
import { fetchRelief, readSand } from './ground';
import { buildPlatform, FLOOR_Y, turned } from './jacket';
import {
  ASIDE, ASIDE_BY, BARE, captionAt, DRILLED, GLASS, KEYS, LABELS, LENS, LIT, LOWEST_LABEL_AT, NEAR, SAND, SAND_LABEL_AT, SECONDS, STANDING, UPRIGHT, waterAt,
} from './shots';
import { alongBore, bearingPieces, pipes, readWells, type Bore, type WellFile } from './wells';
import { makeWaves, seaAt } from './waves';

const FADE_S = 0.9;
/** The rings that mark each kilometre under the sea are this wide, m. */
const MARK_R = 3400;

/** What lights the platform: along its rows of wells, up, and across them, m. */
const LIGHTS: readonly Vec3[] = [[-24, 20, 18], [-8, 28, 23], [10, 20, 22], [25, 28, 12], [27, 20, -14], [6, 30, -22], [-20, 24, -22], [-9, 58, 0]];

/** How deep the deepest of the drills has got, m, up being positive. */
function deepest(bores: readonly Bore[], drilled: number): number {
  let y = FLOOR_Y;
  for (const bore of bores) {
    const md = Math.min(drilled, bore.path[bore.path.length - 1]!.md);
    y = Math.min(y, alongBore(bore, md)?.[1] ?? 0);
  }
  return y;
}

/** A level circle round the platform. */
function ring(y: number, r: number, count: number): Strand[] {
  const at = (i: number): Vec3 => [r * Math.cos((2 * Math.PI * i) / count), y, r * Math.sin((2 * Math.PI * i) / count)];
  return Array.from({ length: count }, (_, i) => ({ a: at(i), b: at(i + 1), radius: 0.2, from: 0, to: 0, kind: 2 }));
}

async function load(renderer: THREE.WebGLRenderer, base: string): Promise<ChapterScene> {
  const [file, relief] = await Promise.all([
    fetch(`${base}platform.json`).then((response) => {
      if (!response.ok) throw new Error(`platform.json: ${response.status}`);
      return response.json() as Promise<WellFile>;
    }),
    fetchRelief(`${base}platform-floor.bin`),
  ]);
  const bores = readWells(file);
  const sand = readSand(file.sand);
  // One conductor for each slot: the first bore from it starts at the drill floor.
  const slots = new Map(bores.filter((bore) => bore.path[0]!.md < 50).map((bore) => [bore.name.split(' ')[0], bore.path[0]!.at] as const));
  const platform = buildPlatform([...slots.values()]);
  const waves = makeWaves();

  const strands: Strand[] = bores.flatMap((bore) => [
    ...pipes(bore, FLOOR_Y).map((p): Strand => ({ a: p.a.at, b: p.b.at, radius: p.radius, from: p.a.md, to: p.b.md, kind: 0 })),
    ...bearingPieces(bore).map((p): Strand => ({ a: p.a, b: p.b, radius: 0.3, from: p.md, to: p.md, kind: 1 })),
  ]);
  for (const km of [1, 2, 3, 4]) strands.push(...ring(-1000 * km, MARK_R, 160));

  // Named at the edge nearest the last of the flight, clear of the wells.
  const [sx, sz] = [900, 1500];
  const lowest = bores.flatMap((b) => b.path).reduce((a, b) => (b.at[1] < a.at[1] ? b : a)).at;
  const farthest = bores.flatMap((b) => b.path).reduce((a, b) => (Math.hypot(b.at[0], b.at[2]) > Math.hypot(a.at[0], a.at[2]) ? b : a)).at;
  const labels = [
    ...LABELS,
    ...[1, 2, 3].map((km) => ({ id: `platform-${km}km`, at: [MARK_R * 0.62, -1000 * km, -MARK_R * 0.78] as Vec3, from: LOWEST_LABEL_AT - 3.4 + km * 0.6, to: SECONDS + 1 })),
    { id: 'platform-sand', at: [sx, sand.at(sx, sz), sz] as Vec3, from: SAND_LABEL_AT, to: SECONDS + 1 },
    { id: 'platform-deepest', at: lowest, from: LOWEST_LABEL_AT, to: SAND_LABEL_AT - 0.4 },
    { id: 'platform-farthest', at: farthest, from: LOWEST_LABEL_AT + 0.5, to: SECONDS + 1 },
  ];

  const shared: Shared = {
    uTime: { value: 0 }, uEye: { value: new THREE.Vector3() }, uLevel: { value: 0 }, uSea: { value: 1 }, uUnder: { value: 0 }, uPixel: { value: 0.001 },
    uKey: { value: new THREE.Vector3() }, uKeyLight: { value: 0 }, uDrilled: { value: 0 }, uLit: { value: 0 },
    uGlowers: { value: LIGHTS.map(([along, y, across]) => new THREE.Vector3(...turned(along, y, across))) },
  };
  if (LIGHTS.length !== GLOWERS) throw new Error(`the shaders light the platform with ${GLOWERS} lights, not ${LIGHTS.length}`);
  const glass = { value: 0 };
  const bare = { value: 0 };
  const lit = { value: 0 };
  const unproject = { value: new THREE.Matrix4() };
  const sea = seaMesh(waves, shared);
  const floor = floorMesh(shared, glass);
  const mounds = reliefMesh(relief, shared, glass, bare);
  const bowl = sandMesh(sand, shared, lit);
  const wells = wellMesh(strands, shared, glass);
  const scene = new THREE.Scene();
  const meshes = [
    backMesh(shared, unproject, glass), steelMesh(platform.pipes, false, shared), steelMesh(platform.rounds, true, shared), boxMesh(platform.boxes, shared),
    wells, bowl, sea, mounds, floor, lampPoints(platform.lamps, shared),
  ];
  scene.add(...meshes);

  const glow = new Glow(renderer);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 45000);
  const size = new THREE.Vector2();
  // Every shader is made ready now, for the kind of target Glow draws into, or the film would stop where each first shows.
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: SAMPLES });
  const into = (draw: () => void): void => {
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    draw();
    renderer.setRenderTarget(before);
  };
  let ready: Promise<unknown> = Promise.resolve();
  into(() => { ready = renderer.compileAsync(scene, camera); });
  await ready;
  // Some drivers finish a shader only when it is first drawn with: one at a time, so the page is never held up for all of them.
  for (const mesh of meshes) {
    for (const other of meshes) other.visible = other === mesh;
    into(() => { renderer.render(scene, camera); });
    await new Promise((done) => { setTimeout(done, 0); });
  }
  for (const mesh of meshes) mesh.visible = true;
  target.dispose();
  return {
    draw(t, view) {
      const eye = [...placeAt(KEYS, t, 'eye')] as [number, number, number];
      const level = waterAt(t);
      // The boat we stand in rides the longest waves, and is never under them.
      if (t < 12) eye[1] = Math.max(eye[1] + (level > -2 ? 0.5 : 0) * seaAt(waves, eye[0], eye[2], t), level + seaAt(waves, eye[0], eye[2], t) + 1.4);
      const look = placeAt(KEYS, t, 'look');
      if (view.aspect < 1) for (const axis of [0, 1, 2]) eye[axis] = look[axis]! + (eye[axis]! - look[axis]!) * valueAt(UPRIGHT, t);
      if (t < 21.6) eye[1] = Math.max(eye[1], FLOOR_Y + STANDING);
      camera.fov = valueAt(LENS, t) * (view.aspect < 1 ? 1.35 : 1);
      camera.near = valueAt(NEAR, t);
      aim(camera, eye, look, view);
      renderer.getDrawingBufferSize(size);
      const aside = valueAt(ASIDE, t);
      const { right, up } = view.aspect < 1 ? ASIDE_BY.upright : ASIDE_BY.wide;
      camera.setViewOffset(view.aspect, 1, -right * aside * view.aspect, up * aside, view.aspect, 1);
      glass.value = valueAt(GLASS, t);
      const drilled = valueAt(DRILLED, t);
      shared.uTime.value = t;
      shared.uEye.value.copy(camera.position);
      shared.uLevel.value = level;
      bare.value = valueAt(BARE, t);
      lit.value = valueAt(SAND, t);
      shared.uSea.value = 1 - bare.value;
      shared.uUnder.value = eye[1] < FLOOR_Y ? 1 : 0;
      shared.uPixel.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / size.y;
      shared.uDrilled.value = drilled;
      shared.uLit.value = valueAt(LIT, t);
      // A warm light over the camera's shoulder, once there is only the water's light left.
      shared.uKey.value.set(-26, 34, 10).applyQuaternion(camera.quaternion).add(camera.position);
      shared.uKeyLight.value = 1.0 * Math.min(1, Math.max(0, (t - 7) / 4));
      unproject.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      sea.visible = bare.value < 1;
      mounds.visible = bare.value > 0;
      bowl.visible = lit.value > 0;
      wells.visible = glass.value > 0;
      floor.visible = level < FLOOR_Y + 60 && bare.value < 1;
      floor.renderOrder = eye[1] < FLOOR_Y ? 0.5 : 2;
      mounds.renderOrder = floor.renderOrder + 0.1;
      const dark = Math.max(0, 1 - t / FADE_S, 1 - (SECONDS - t) / FADE_S);
      glow.render(0.8, dark, () => { renderer.render(scene, camera); });
      const km = (glass.value === 0 ? eye[1] : Math.min(eye[1] > FLOOR_Y ? eye[1] : FLOOR_Y, deepest(bores, drilled))) / 1000;
      return { km, labels: pinned(labels, t, camera), caption: captionAt(t) };
    },
    dispose() {
      for (const mesh of meshes) {
        (mesh as THREE.Mesh).geometry.dispose();
        ((mesh as THREE.Mesh).material as THREE.Material).dispose();
      }
      glow.dispose();
    },
  };
}

export const chapter: Chapter = { id: 'platform', seconds: SECONDS, poster: 15, load };
