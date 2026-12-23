/** Where the camera is on the way through each place, and what the scene does meanwhile. All in kilometres east, up and south. */

export type Vec3 = readonly [number, number, number];

export interface Key {
  /** Seconds into the place. */
  readonly t: number;
  readonly eye: Vec3;
  readonly look: Vec3;
}

/** A value that moves in straight lines between moments. */
export type Track = readonly (readonly [t: number, value: number])[];

/** Which moment (UTC) the earthquakes have got to at each of the flight's, running evenly in between. */
export type Clock = readonly (readonly [t: number, moment: string])[];

export interface Flight {
  readonly id: 'los-angeles' | 'mount-fuji' | 'everest';
  readonly seconds: number;
  readonly keys: readonly Key[];
  /** How tall the view is, degrees: a long lens brings far mountains up close. */
  readonly lens: Track;
  /** How far the land has turned to glass, 0 to 1. */
  readonly glass: Track;
  readonly clock: Clock;
  /** How fast an earthquake's flash dies away: the share lost in a second, as a rate. */
  readonly fade: number;
  /** Depth, km, over which their colours run. */
  readonly deepKm: number;
  /** Sheets drawn brighter than the rest. */
  readonly bright: RegExp;
  readonly labels: readonly { readonly id: string; readonly at: Vec3; readonly from: number; readonly to: number }[];
  /** The moment that stands for the whole: the still picture, and what someone who asked for less motion sees. */
  readonly poster: number;
}

/** When the Northridge earthquake began (USGS ComCat ci3144585), and its moment in the flight. */
export const NORTHRIDGE = '1994-01-17T12:30Z';
export const NORTHRIDGE_S = 17.5;

export const FLIGHTS: readonly Flight[] = [
  {
    id: 'los-angeles',
    seconds: 46,
    keys: [
      { t: 0, eye: [-40, 1.5, 27], look: [0, 1.5, -3] },
      { t: 5, eye: [-24, 1.1, 13], look: [4, 1.6, -4] },
      { t: 9, eye: [-12, 1.2, 4], look: [14, 0, -8] },
      { t: 13, eye: [0, -5, -5], look: [-14, -5, 14] },
      { t: 18, eye: [-12, -15, -10], look: [-54, -9, 6] },
      // Round the fault that broke while its aftershocks fill it in, first from below and then level; and up, for all of them at once.
      { t: 22, eye: [-28, -17, 26], look: [-57, -9, -2] },
      { t: 27, eye: [-58, -13, 38], look: [-59, -9, -5] },
      { t: 32, eye: [-92, -5, 22], look: [-60, -9, -5] },
      { t: 38, eye: [-98, 26, 34], look: [-56, -8, -2] },
      { t: 46, eye: [-66, 84, 62], look: [-50, -4, -2] },
    ],
    lens: [[0, 24], [5, 34], [10, 46]],
    glass: [[5, 0], [9, 1]],
    // Thirteen years in eight seconds; then the Northridge earthquake of 17 January 1994, and the day after it at two hours a second,
    // each earthquake at its own minute; the month after that; and on to now.
    clock: [
      [7, '1981-01-01T00:00Z'], [15.5, '1994-01-17T12:20Z'], [NORTHRIDGE_S, NORTHRIDGE], [29.5, '1994-01-18T12:30Z'], [36, '1994-02-17T00:00Z'], [44, '2026-12-22T00:00Z'],
    ],
    fade: 2.2,
    deepKm: 20,
    bright: /^San Andreas/,
    labels: [
      { id: 'los-angeles', at: [-31.6, 0.1, 22.2], from: 0, to: 46 },
      { id: 'mount-wilson', at: [-14.8, 1.74, 2.9], from: 0, to: 12 },
      { id: 'mount-baldy', at: [23.4, 3.07, -4.3], from: 0, to: 12 },
      { id: 'san-andreas', at: [2, -8, -22.5], from: 10, to: 18 },
      { id: 'northridge', at: [-58.6, -18.2, 4.1], from: 16.5, to: 34 },
    ],
    poster: 26,
  },
  {
    id: 'mount-fuji',
    seconds: 26,
    keys: [
      { t: 0, eye: [-14, 2.5, 15.5], look: [0, 2, 0] },
      { t: 6, eye: [-7, 2.4, 8], look: [0, 2, 0] },
      { t: 10, eye: [-3, -5, 12], look: [6, -9, -6] },
      { t: 15, eye: [-20, -34, 70], look: [40, -40, -20] },
      // From the south, along the plates' strike: they and their earthquakes are seen edge on, Fuji over them.
      { t: 20, eye: [10, -52, 170], look: [62, -58, -20] },
      { t: 26, eye: [85, -22, 270], look: [62, -66, -20] },
    ],
    lens: [[0, 26], [8, 46]],
    glass: [[4, 0], [8, 1]],
    clock: [[7, '1973-01-01T00:00Z'], [22, '2026-01-01T00:00Z']],
    fade: 5.6,
    deepKm: 180,
    bright: /^$/,
    labels: [
      { id: 'mount-fuji', at: [0, 3.78, 0], from: 0, to: 26 },
      { id: 'tokyo', at: [87.4, 0, -36], from: 12, to: 26 },
      { id: 'pacific-plate', at: [95, -105, 0], from: 13, to: 26 },
      { id: 'philippine-plate', at: [20, -21, 10], from: 13, to: 26 },
    ],
    poster: 22,
  },
  {
    id: 'everest',
    seconds: 24,
    keys: [
      { t: 0, eye: [-22, 9.2, 24], look: [0, 7.4, 0] },
      { t: 6.5, eye: [-7, 8.4, 12], look: [1, 6.5, -1] },
      { t: 9, eye: [-7, 3.5, 17], look: [2, -3, -10] },
      { t: 11.5, eye: [-24, -13, 42], look: [6, -20, -8] },
      // From the west, along the range: the Indian plate goes down under it from the right.
      { t: 17.5, eye: [-66, -17, 38], look: [6, -14, -6] },
      { t: 24, eye: [-104, -19, 26], look: [6, -14, -4] },
    ],
    lens: [[0, 26], [9, 46]],
    glass: [[5, 0], [9, 1]],
    clock: [[6, '1973-01-01T00:00Z'], [17, '2026-01-01T00:00Z']],
    fade: 7.7,
    deepKm: 90,
    bright: /^$/,
    labels: [
      { id: 'everest', at: [0, 8.85, 0], from: 0, to: 24 },
      { id: 'indian-plate', at: [0, -36, -22], from: 12, to: 24 },
    ],
    poster: 20,
  },
];

const daysOf = (moment: string): number => Date.parse(moment) / 86_400_000;

/** Days since 1970 at a moment of the flight. */
export function dayAt(clock: Clock, t: number): number {
  return valueAt(clock.map(([at, moment]) => [at, daysOf(moment)] as const), t);
}

/** The moment of the flight an earthquake comes at: before it starts for those before the clock does, never for those after it ends. */
export function secondOf(clock: Clock, day: number): number {
  const days = clock.map(([at, moment]) => [daysOf(moment), at] as const);
  if (day > days[days.length - 1][0]) return Infinity;
  return valueAt(days, day);
}

export function valueAt(track: Track, t: number): number {
  const after = track.findIndex(([at]) => at > t);
  if (after === 0) return track[0][1];
  if (after < 0) return track[track.length - 1][1];
  const [t0, v0] = track[after - 1];
  const [t1, v1] = track[after];
  return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
}

/** A smooth curve through the keys: cubic Hermite, with the slope at each from its neighbours, and at rest at neither end. */
export function placeAt(keys: readonly Key[], t: number, part: 'eye' | 'look'): Vec3 {
  const last = keys.length - 1;
  const i = Math.max(0, Math.min(last - 1, keys.findIndex((key) => key.t > t) - 1));
  const at = t >= keys[last].t ? last - 1 : i;
  const [a, b] = [keys[at], keys[at + 1]];
  const span = b.t - a.t;
  const u = Math.min(1, Math.max(0, (t - a.t) / span));
  const slope = (k: number, axis: number): number => {
    const from = keys[Math.max(0, k - 1)];
    const to = keys[Math.min(last, k + 1)];
    return (to[part][axis] - from[part][axis]) / (to.t - from.t);
  };
  const along = (axis: number): number =>
    (2 * u ** 3 - 3 * u ** 2 + 1) * a[part][axis] +
    (u ** 3 - 2 * u ** 2 + u) * span * slope(at, axis) +
    (3 * u ** 2 - 2 * u ** 3) * b[part][axis] +
    (u ** 3 - u ** 2) * span * slope(at + 1, axis);
  return [along(0), along(1), along(2)];
}
