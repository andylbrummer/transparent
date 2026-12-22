/** Where the camera is through the chapter, and what the water, the floor and the wells do meanwhile. Metres: x east, y up of the sea, z south. */

import type { Key, Track, Vec3 } from '../flight';
import { FLARE_TIP, FLOOR_PEOPLE, FLOOR_Y } from './jacket';

export const SECONDS = 38;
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
  { t: 22, eye: [px + 3, FLOOR_Y + 2.4, pz + 11], look: [0, FLOOR_Y + 174, 0] },
  { t: 24, eye: [px + 60, FLOOR_Y + 32, pz + 110], look: [0, FLOOR_Y - 60, 0] },
  { t: 26.5, eye: [300, -760, 760], look: [-160, -960, 0] },
  { t: 30, eye: [1500, -1900, 2700], look: [-520, -2080, 200] },
  { t: 34, eye: [1800, -2200, 6000], look: [-300, -2130, 0] },
  { t: 38, eye: [-300, -2300, 6700], look: [-300, -2130, 0] },
];

export const LENS: Track = [[0, 48], [6, 50], [11, 58], [17, 62], [21.6, 66], [24, 56], [30, 46], [38, 42]];
export const NEAR: Track = [[0, 0.5], [22, 0.5], [24.5, 2], [30, 12]];
/** The sea floor turned to glass, and the water round it gone from the picture. */
export const GLASS: Track = [[21.8, 0], [24.2, 1]];
/** How far along themselves the wells have got, m from the drill floor. */
export const DRILLED: Track = [[23, 440], [26.5, 1500], [33, 5300]];
/** How far the reported intervals have lit. */
export const LIT: Track = [[31, 0], [34.5, 1]];

const DRAIN_FROM = 6;
const DRAIN_TO = 16.8;

/** How much farther off an upright screen stands, so the whole fan of wells is in it. */
export const UPRIGHT: Track = [[26, 1], [33, 1.75]];

/** The eye never goes lower than this over the floor before it is glass, m. */
export const STANDING = 1.45;

/** The height of the water round the platform, m: it goes slowly, then fast, and settles on the floor. */
export function waterAt(t: number): number {
  const u = Math.min(1, Math.max(0, (t - DRAIN_FROM) / (DRAIN_TO - DRAIN_FROM)));
  return (FLOOR_Y - 3) * u * u * (3 - 2 * u);
}

export function captionAt(t: number): string {
  return t < 6 ? 'sea' : t < 17 ? 'drain' : t < 23 ? 'floor' : t < 31 ? 'wells' : 'bearing';
}

/** Names at places the survey file does not give; the ends of the wells are added where it is read. */
export const LABELS: readonly { id: string; at: Vec3; from: number; to: number }[] = [
  { id: 'platform-height', at: FLARE_TIP, from: 0.9, to: 4.6 },
  { id: 'platform-people', at: [px, FLOOR_Y + 2.1, pz], from: 18.2, to: 21.4 },
  { id: 'platform-piles', at: [px, FLOOR_Y - 90, pz - 30], from: 23.8, to: 26.4 },
  { id: 'platform-itself', at: [0, 60, 0], from: 32, to: 39 },
];
