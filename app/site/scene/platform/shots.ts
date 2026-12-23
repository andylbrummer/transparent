/** Where the camera is through the chapter, and what the water, the floor and the wells do meanwhile. Metres: x east, y up of the sea, z south. */

import type { Key, Track, Vec3 } from '../flight';
import { FLARE_TIP, FLOOR_PEOPLE, FLOOR_Y } from './jacket';

export const SECONDS = 50;
/** How far round the platform the water is taken away, m. */
export const PIT_R = 340;

const [px, , pz] = FLOOR_PEOPLE;

export const KEYS: readonly Key[] = [
  { t: 0, eye: [176, 2.6, 62], look: [0, 53, 0] },
  { t: 5.5, eye: [112, 3, 76], look: [0, 50, 0] },
  { t: 8, eye: [116, 4, 102], look: [0, 16, 0] },
  { t: 11, eye: [92, -74, 112], look: [0, -96, 0] },
  { t: 14, eye: [66, -262, 140], look: [0, -238, 0] },
  { t: 17, eye: [px + 9, FLOOR_Y + 14, pz + 34], look: [0, FLOOR_Y + 66, 0] },
  { t: 18.3, eye: [px + 4.4, FLOOR_Y + 3.4, pz + 15.5], look: [0, FLOOR_Y + 28, 0] },
  { t: 19.4, eye: [px + 2.8, FLOOR_Y + 1.5, pz + 10.4], look: [0, FLOOR_Y + 17, 0] },
  { t: 21.6, eye: [px + 2.4, FLOOR_Y + 1.5, pz + 9], look: [0, FLOOR_Y + 180, 0] },
  { t: 22, eye: [px + 4, FLOOR_Y + 4.2, pz + 16], look: [0, FLOOR_Y + 174, 0] },
  { t: 24, eye: [-150, FLOOR_Y + 190, 520], look: [0, FLOOR_Y + 110, 0] },
  { t: 27, eye: [-1900, 900, 3500], look: [500, -480, -900] },
  { t: 31, eye: [-3900, 2100, 5600], look: [1800, -600, -2600] },
  { t: 34.5, eye: [-3300, -260, 5200], look: [500, -700, -900] },
  { t: 37, eye: [-2500, -1500, 5000], look: [-100, -1700, 0] },
  { t: 41, eye: [-1500, -2300, 5700], look: [-250, -2050, 0] },
  { t: 45, eye: [1200, -2700, 5400], look: [-200, -2420, 300] },
  { t: 50, eye: [3300, -2850, 4300], look: [-200, -2460, 500] },
];

export const LENS: Track = [[0, 48], [6, 50], [11, 58], [17, 62], [21.6, 66], [24, 58], [31, 50], [37, 48], [50, 46]];
export const NEAR: Track = [[0, 0.5], [22, 0.5], [24.5, 2], [28, 12]];
/** The rest of the sea gone from the picture too, and the floor under it bare. */
export const BARE: Track = [[21.8, 0], [23.8, 1]];
/** The sea floor turned to glass. */
export const GLASS: Track = [[31.4, 0], [34, 1]];
/** How far along themselves the wells have got, m from the drill floor. */
export const DRILLED: Track = [[32.6, 440], [35.4, 1500], [42, 5300]];
/** How far the reported intervals have lit, and the bowl of sand. */
export const LIT: Track = [[41, 0], [43, 1]];
export const SAND: Track = [[41.4, 0], [45, 1]];
/** When the deepest well is named: it has got there. */
export const LOWEST_LABEL_AT = 42;
/** And when its name gives way to the sand's, which would lie on it. */
export const SAND_LABEL_AT = 46.2;

const DRAIN_FROM = 6;
const DRAIN_TO = 16.8;

/** How much farther off an upright screen stands, so the whole fan of wells is in it. */
export const UPRIGHT: Track = [[24, 1], [27, 1.35], [36, 1.35], [42, 1.75]];

/** How far the picture is moved over, parts of its width and of its height: the words lie at the lower left of a wide one and at the foot of an upright one. */
export const ASIDE: Track = [[32.5, 0], [37, 1]];
export const ASIDE_BY = { wide: { right: 0.13, up: 0.16 }, upright: { right: 0, up: 0.06 } } as const;

/** The eye never goes lower than this over the floor before it is glass, m. */
export const STANDING = 1.45;

/** The height of the water round the platform, m: it goes slowly, then fast, and settles on the floor. */
export function waterAt(t: number): number {
  const u = Math.min(1, Math.max(0, (t - DRAIN_FROM) / (DRAIN_TO - DRAIN_FROM)));
  return (FLOOR_Y - 3) * u * u * (3 - 2 * u);
}

export function captionAt(t: number): string {
  return t < 6 ? 'sea' : t < 17 ? 'drain' : t < 23 ? 'floor' : t < 32.5 ? 'mounds' : t < 41.5 ? 'wells' : 'bowl';
}

/** Names at places the survey file does not give; the ends of the wells are added where it is read. */
export const LABELS: readonly { id: string; at: Vec3; from: number; to: number }[] = [
  { id: 'platform-height', at: FLARE_TIP, from: 0.9, to: 4.6 },
  { id: 'platform-people', at: [px, FLOOR_Y + 2.1, pz], from: 18.2, to: 21.4 },
  // The top of the mound north-east of the platform, and the floor of the basin behind it, on the surveyed sea floor.
  { id: 'platform-mound', at: [2240, -236, -2960], from: 26.4, to: 33 },
  { id: 'platform-basin', at: [6000, -428, -8000], from: 27.6, to: 33 },
  { id: 'platform-itself', at: [0, 60, 0], from: 25.4, to: SECONDS + 1 },
];
