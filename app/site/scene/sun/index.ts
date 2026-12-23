/**
 * The Sun, from its corona down to its boiling surface; the Earth's magnetosphere, from outside; and from the ground, the
 * magnetospheres of the four giants where they are in the sky.
 */

import * as THREE from 'three';
import type { Chapter, ChapterFrame, ChapterScene, ChapterView, PinnedLabel } from '../chapter';
import type { Vec3 } from '../flight';
import { Glow } from '../post';
import { NIGHT_FROM, SECONDS, SUN_KM, add, captionAt, counter, cross, curve, earthHeight, pose, smooth, toSpot, unit, type Keys } from './course';
import { Granules } from './granules';
import { GIANT_LINES, Ground } from './ground';
import { traced } from './lines';
import { EARTH_LINES, Planet } from './planet';
import { SHELLS } from './shell';
import { Space } from './space';
import { Star } from './star';

/** How many of the Sun's seconds pass in one of ours over its surface: a granule's eight minutes in five seconds. */
const SUN_RATE = 100;
const GRANULES_FROM = 7;
const GRANULES_TO = 25;
/** Until here the Earth hung by the Sun would be a dark dot on its face, with nothing yet to say what it is. */
const EARTH_FROM = 12;

/** When the Earth's magnetosphere starts, and how bright its parts are drawn. */
const FIELD_FROM = 24.5;
const LINES: Keys = [[24.8, 0], [26.5, 1], [33, 0.8]];
const GROW: Keys = [[24.8, 0], [28.2, 1]];
const WIND: Keys = [[25.2, 0], [27.5, 1]];
const HAZE: Keys = [[25.5, 0], [28, 1]];

/** Half the height of the picture over its distance: a tall screen sees as wide as it can bear. */
function lens(aspect: number): number {
  return Math.tan((21 * Math.PI) / 180) * Math.min(1.75, Math.max(1, 1.2 / aspect));
}

class SunScene implements ChapterScene {
  private readonly size = new THREE.Vector2();
  private readonly labels: readonly { readonly id: string; readonly at: (t: number, eye: Vec3) => Vec3; readonly from: number; readonly to: number }[];

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly glow: Glow,
    private readonly star: Star,
    private readonly granules: Granules,
    private readonly space: Space,
    private readonly earth: Planet,
    private readonly ground: Ground,
  ) {
    const radius = earth.radiusKm;
    const nose = SHELLS.earth.nose * radius;
    // On the magnetopause, or on the bow shock as the simulation has it, `degrees` round from the Sun.
    const round = (degrees: number, out: number) => (): Vec3 => {
      const [a, r] = [(degrees * Math.PI) / 180, nose * out * (2 / (1 + Math.cos((degrees * Math.PI) / 180))) ** SHELLS.earth.flare];
      return [r * Math.cos(a), 0, r * Math.sin(a)];
    };
    this.labels = [
      // Beside the globe, then above it, or where that is too small to see, clear of its glow.
      { id: 'earth', at: (t, eye) => (t < 21.5 ? [-radius * 1.25, 0, 0] : [0, 0, Math.max(radius * 1.35, Math.hypot(...eye) * 0.035)]), from: 16.5, to: 34 },
      { id: 'magnetopause', at: round(75, 1), from: 28, to: 32 },
      { id: 'bow-shock', at: round(-70, 1.36), from: 28.6, to: 32 },
      { id: 'magnetotail', at: () => [-3.2 * nose, 0, 0], from: 29, to: 32.4 },
    ];
  }

  draw(t: number, view: ChapterView): ChapterFrame {
    const { renderer, size } = this;
    renderer.getDrawingBufferSize(size);
    const target = renderer.getRenderTarget();
    if (target) size.set(target.width, target.height);
    if (t >= NIGHT_FROM) return this.fromTheGround(t, view);
    const over = t > GRANULES_FROM - 1 && t < GRANULES_TO;
    if (over) this.granules.seek((t - GRANULES_FROM) * SUN_RATE);
    const here = pose(t);
    const height = earthHeight(t);
    const tan = lens(view.aspect);
    const fov = (2 * Math.atan(tan) * 180) / Math.PI;
    // The camera's own axes, turned by the hand.
    const look = new THREE.Vector3(...here.look);
    const right = new THREE.Vector3(...unit(cross(here.look, here.up)));
    const up = new THREE.Vector3().crossVectors(right, look);
    look.applyAxisAngle(up, view.yaw);
    right.applyAxisAngle(up, view.yaw);
    look.applyAxisAngle(right, view.pitch);
    up.applyAxisAngle(right, view.pitch);
    const turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, look.clone().negate()));
    const spot = (v: THREE.Vector3): Vec3 => [-v.y, v.z, -v.x];

    this.glow.render(0.9, smooth(NIGHT_FROM - 0.7, NIGHT_FROM, t), () => {
      renderer.setClearColor(0x000000, 1);
      renderer.clear();
      // From the Earth on the Sun is a point of light: worked out only if the camera is turned to it.
      const cone = Math.cos(Math.atan(tan * Math.hypot(1, view.aspect)) + 0.1);
      if (t < 29 || look.x > cone) {
        this.star.draw(
          {
            eye: toSpot(here.eye, height), right: spot(right), up: spot(up), look: spot(look), tan, aspect: view.aspect,
            moment: curve([[0.5, 0], [7, 5]], t), white: smooth(7, 9.4, t), corona: 1 - smooth(9, 11, t), grain: smooth(9, 11.3, t) * (1 - smooth(22.6, 24.2, t)),
          },
          this.granules, size.x, size.y,
        );
      }
      const stars = smooth(22.5, 26, t);
      const rush = smooth(20.8, 22.5, t) * (1 - smooth(26.5, 29, t));
      if (stars > 0 || rush > 0) this.space.draw(renderer, turn, fov, view.aspect, stars * 0.8, rush * 0.8, t * 0.55, size.y);
      if (t <= EARTH_FROM) return;
      // Seen whole, a magnetosphere's thousands of lines and grains fall on few pixels: each is drawn fainter.
      const noses = Math.hypot(...here.eye) / (SHELLS.earth.nose * this.earth.radiusKm);
      if (noses > 900) return;
      const small = Math.min(1, 9 / noses);
      const close = smooth(0.15, 1.2, noses);
      const wind = curve(WIND, t);
      this.earth.draw(renderer, {
        from: here.eye, turn, fovDeg: fov, aspect: view.aspect, t: Math.max(0, t - FIELD_FROM),
        lines: curve(LINES, t) * (0.3 + 0.5 * smooth(1.5, 5, noses)) * (0.5 + 0.5 * small), grow: curve(GROW, t), wind: wind * 0.55 * small * (0.35 + 0.65 * close), haze: curve(HAZE, t) * 0.3 * smooth(1.2, 5, noses),
        skin: wind * close, near: 1 / (1 + height / SUN_KM) ** 2,
      });
    });

    const camera = new THREE.PerspectiveCamera(fov, view.aspect, 1e-3, 10);
    camera.quaternion.copy(turn);
    camera.updateMatrixWorld();
    const place = new THREE.Vector3();
    const labels: PinnedLabel[] = this.labels.map((label) => {
      // Scaled to the distance: near enough to 1 for the projection to keep its digits.
      place.set(...add(label.at(t, here.eye), here.eye, -1)).normalize();
      const ahead = place.dot(look) > 0;
      place.project(camera);
      const inView = ahead && Math.abs(place.x) < 0.96 && Math.abs(place.y) < 0.94;
      return { id: label.id, x: (place.x + 1) / 2, y: (1 - place.y) / 2, shown: inView ? Math.min(1, Math.max(0, t - label.from), Math.max(0, label.to - t)) : 0 };
    });
    return { km: counter(t), labels, caption: captionAt(t) };
  }

  private fromTheGround(t: number, view: ChapterView): ChapterFrame {
    const { renderer, size } = this;
    let seen: ReturnType<Ground['draw']> = { degrees: 0, labels: [] };
    this.glow.render(0.5, 1 - smooth(NIGHT_FROM, NIGHT_FROM + 1, t), () => {
      renderer.setClearColor(0x000000, 1);
      renderer.clear();
      seen = this.ground.draw(renderer, t, view, size);
    });
    return { ...seen, caption: captionAt(t) };
  }

  dispose(): void {
    for (const each of [this.glow, this.star, this.granules, this.space, this.earth, this.ground]) each.dispose();
  }
}

export const chapter: Chapter = {
  id: 'sun',
  seconds: SECONDS,
  poster: 44.5,
  // The star, the Earth's field in the wind, and the night sky over the ground.
  looks: [0, 27, 45],
  async load(renderer, base) {
    const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
    // The worker traces while the page's own thread and the graphics card run the simulations.
    const lines = traced([EARTH_LINES, ...GIANT_LINES]);
    const ground = Ground.load(base, lines);
    ground.catch(() => undefined);
    const [star, space] = await Promise.all([Star.load(renderer, base), Space.load(base)]);
    const granules = new Granules(renderer, 192);
    await granules.prepare((GRANULES_TO - GRANULES_FROM) * SUN_RATE, pause);
    const earth = await Planet.load(renderer, `${base}sun/earth.jpg`, lines.get('earth')!, NIGHT_FROM - FIELD_FROM, pause);
    return new SunScene(renderer, new Glow(renderer), star, granules, space, earth, await ground);
  },
};
