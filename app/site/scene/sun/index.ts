/** The Sun, from its corona down to its boiling surface, then the magnetospheres of the Earth and the four giants. */

import * as THREE from 'three';
import type { Chapter, ChapterFrame, ChapterScene, ChapterView, PinnedLabel } from '../chapter';
import type { Vec3 } from '../flight';
import { Glow } from '../post';
import { BODIES, SECONDS, STAND_KM, SUN_KM, add, captionAt, counter, cross, curve, earthHeight, pose, smooth, toSpot, unit, type BodyId, type Keys } from './course';
import { Granules } from './granules';
import { Planet } from './planet';
import { SHELLS } from './shell';
import { Space } from './space';
import { Star } from './star';

/** How many of the Sun's seconds pass in one of ours over its surface: a granule's eight minutes in five seconds. */
const SUN_RATE = 100;
const GRANULES_FROM = 7;
const GRANULES_TO = 25;
/** Until here the Earth hung by the Sun would be a dark dot on its face, with nothing yet to say what it is. */
const EARTH_FROM = 12;

/** When each planet's own clock runs, and how bright its parts are drawn. */
interface Part {
  readonly from: number;
  readonly to: number;
  readonly lines: Keys;
  readonly grow: Keys;
  readonly wind: Keys;
  readonly haze: Keys;
}
const PARTS: Readonly<Record<BodyId, Part>> = {
  earth: { from: 24.5, to: SECONDS, lines: [[24.8, 0], [26.5, 1], [33, 0.8]], grow: [[24.8, 0], [28.2, 1]], wind: [[25.2, 0], [27.5, 1]], haze: [[25.5, 0], [28, 1]] },
  jupiter: { from: 30.6, to: SECONDS, lines: [[30.8, 0], [32.4, 1]], grow: [[31, 0], [34, 1]], wind: [[30.8, 0], [32.4, 1]], haze: [[30.8, 0], [32.4, 1]] },
  saturn: { from: 40, to: SECONDS, lines: [[40, 0], [41.5, 1]], grow: [[40, 0], [42, 1]], wind: [[40, 0], [41.5, 1]], haze: [[40, 0], [41.5, 1]] },
  uranus: { from: 45.4, to: SECONDS, lines: [[45.4, 0], [46.4, 1]], grow: [[45.4, 0], [47, 1]], wind: [[45.4, 0], [46.4, 1]], haze: [[45.4, 0], [46.4, 1]] },
  neptune: { from: 48.8, to: SECONDS, lines: [[48.8, 0], [49.8, 1]], grow: [[48.8, 0], [50.4, 1]], wind: [[48.8, 0], [49.8, 1]], haze: [[48.8, 0], [49.8, 1]] },
};

const at = (id: BodyId, from: Vec3 = [0, 0, 0]): Vec3 => add([0, -STAND_KM[id], 0], from);
const nose = (id: BodyId, radius: number): number => SHELLS[id].nose * radius;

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
    private readonly planets: ReadonlyMap<BodyId, Planet>,
  ) {
    const radius = (id: BodyId): number => planets.get(id)?.radiusKm ?? 0;
    // Above the globe, or where that is too small to see, clear of its glow.
    const over = (id: BodyId, up = 1.35) => (_: number, eye: Vec3): Vec3 => at(id, [0, 0, Math.max(radius(id) * up, Math.hypot(...add(eye, at(id), -1)) * 0.035)]);
    // On the magnetopause, or on the bow shock as the simulation has it, `degrees` round from the Sun.
    const round = (degrees: number, out: number) => (): Vec3 => {
      const [a, r] = [(degrees * Math.PI) / 180, nose('earth', radius('earth')) * out * (2 / (1 + Math.cos((degrees * Math.PI) / 180))) ** SHELLS.earth.flare];
      return at('earth', [r * Math.cos(a), 0, r * Math.sin(a)]);
    };
    this.labels = [
      { id: 'earth', at: (t, eye) => (t < 21.5 ? [-radius('earth') * 1.25, 0, 0] : over('earth')(t, eye)), from: 16.5, to: 34 },
      { id: 'magnetopause', at: round(75, 1), from: 28, to: 32 },
      { id: 'bow-shock', at: round(-70, 1.36), from: 28.6, to: 32 },
      { id: 'magnetotail', at: () => at('earth', [-3.2 * nose('earth', radius('earth')), 0, 0]), from: 29, to: 32.4 },
      { id: 'jupiter', at: over('jupiter'), from: 33.5, to: SECONDS + 1 },
      { id: 'saturn', at: over('saturn', 1.6), from: 41, to: SECONDS + 1 },
      { id: 'uranus', at: over('uranus'), from: 46.4, to: SECONDS + 1 },
      { id: 'neptune', at: over('neptune'), from: 49.8, to: SECONDS + 1 },
      { id: 'earth-magnetosphere', at: () => at('earth'), from: 53, to: SECONDS + 1 },
    ];
  }

  draw(t: number, view: ChapterView): ChapterFrame {
    const { renderer, size } = this;
    const over = t > GRANULES_FROM - 1 && t < GRANULES_TO;
    if (over) this.granules.seek((t - GRANULES_FROM) * SUN_RATE);
    const here = pose(t, view.aspect);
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
    renderer.getDrawingBufferSize(size);
    const target = renderer.getRenderTarget();
    if (target) size.set(target.width, target.height);

    this.glow.render(0.9, 0, () => {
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
      const away = (id: BodyId): number => Math.hypot(...add(here.eye, at(id), -1));
      const order = BODIES.filter((id) => t > (id === 'earth' ? EARTH_FROM : PARTS[id].from)).sort((a, b) => away(b) - away(a));
      for (const id of order) {
        const part = PARTS[id];
        const planet = this.planets.get(id);
        if (!planet) continue;
        // Seen whole, a magnetosphere's thousands of lines and grains fall on few pixels: each is drawn fainter.
        const noses = away(id) / nose(id, planet.radiusKm);
        const small = Math.min(1, 9 / noses);
        const close = smooth(0.15, 1.2, noses);
        if (noses > 900) continue;
        const wind = curve(part.wind, t);
        planet.draw(renderer, {
          from: add(here.eye, at(id), -1), turn, fovDeg: fov, aspect: view.aspect, t: Math.max(0, t - part.from),
          lines: curve(part.lines, t) * (0.3 + 0.5 * smooth(1.5, 5, noses)) * (0.5 + 0.5 * small), grow: curve(part.grow, t), wind: wind * 0.55 * small * (0.35 + 0.65 * close), haze: curve(part.haze, t) * 0.3 * smooth(1.2, 5, noses),
          skin: wind * close, near: id === 'earth' ? 1 / (1 + height / SUN_KM) ** 2 : 0,
        });
      }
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

  dispose(): void {
    for (const each of [this.glow, this.star, this.granules, this.space, ...this.planets.values()]) each.dispose();
  }
}

export const chapter: Chapter = {
  id: 'sun',
  seconds: SECONDS,
  poster: 29.5,
  async load(renderer, base) {
    const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
    const [star, space] = await Promise.all([Star.load(renderer, base), Space.load(base)]);
    const granules = new Granules(renderer, 192);
    await granules.prepare((GRANULES_TO - GRANULES_FROM) * SUN_RATE, pause);
    const planets = new Map<BodyId, Planet>();
    for (const id of BODIES) {
      // Uranus's and Neptune's magnetopauses are given the Earth's shape, so its settled wind is theirs too.
      const like = SHELLS[id].flare === SHELLS.earth.flare ? planets.get('earth') : undefined;
      planets.set(id, await Planet.load(renderer, id, id === 'earth' ? `${base}sun/earth.jpg` : undefined, PARTS[id].to - PARTS[id].from, pause, like));
    }
    return new SunScene(renderer, new Glow(renderer), star, granules, space, planets);
  },
};
