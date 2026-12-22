/**
 * The platform's steel as lists of pipes, boxes, lamps and people, metres: x east, y up of the sea, z south.
 *
 * Published, and kept to: the depth of water, 1,353 ft; the jacket's plan, 135 by 158 ft at 15 ft over the sea and 400 by 480 ft at the sea floor;
 * twenty-eight skirt piles 84 in across, driven up to 437 ft into the floor; 1,736 ft from the floor to the tip of the flare boom; two deck sections;
 * a helicopter deck. The conductors stand at the wells' own surveyed places, and the way the platform is turned is that of their rows. The sources
 * are in docs/data-sources/landing-platform.md. All else is a SCHEMATIC of a platform of this kind: how many legs, the bracing and its sizes, where
 * the piles stand, the decks, cranes, derrick, lamps and helicopter.
 */

import type { Vec3 } from '../flight';
import { FT } from './wells';

export const WATER_M = 1353 * FT;
export const FLOOR_Y = -WATER_M;
export const TIP_Y = 1736 * FT - WATER_M;
const TOP_Y = 15 * FT;
/** The rows of wells run this far east of north, radians: read off their slots. */
export const TURN = (25 * Math.PI) / 180;

export const Finish = { Steel: 0, Bright: 1, Person: 2, Conductor: 3, Skin: 4, Pile: 5 } as const;

export interface Pipe {
  readonly a: Vec3;
  readonly b: Vec3;
  readonly ra: number;
  readonly rb: number;
  readonly finish: number;
}

export interface Box {
  readonly at: Vec3;
  readonly half: Vec3;
  /** 0 bare steel, 1 a cabin with windows, 2 a deck. */
  readonly finish: number;
}

export interface Lamp {
  readonly at: Vec3;
  /** 0 warm, 1 the red of an obstruction light. */
  readonly red: number;
  readonly size: number;
}

export interface Platform {
  readonly pipes: Pipe[];
  /** Pipes with round ends: people and the helicopter. */
  readonly rounds: Pipe[];
  readonly boxes: Box[];
  readonly lamps: Lamp[];
}

/** From the platform's own axes, along its long side and across it, to the scene's. */
export function turned(along: number, y: number, across: number): Vec3 {
  return [along * Math.sin(TURN) + across * Math.cos(TURN), y, -along * Math.cos(TURN) + across * Math.sin(TURN)];
}

/** The tip of the flare boom: its height is published, the way it leans is a drawing choice. */
export const FLARE_TIP: Vec3 = turned(43, TIP_Y, 0);

/** Half the jacket's size at a height, along and across: straight sides from the plan at the top to the plan at the floor. */
export function halfPlan(y: number): [number, number] {
  const s = (TOP_Y - y) / (TOP_Y - FLOOR_Y);
  return [((158 + (480 - 158) * s) / 2) * FT, ((135 + (400 - 135) * s) / 2) * FT];
}

const ROWS = [-1, -1 / 3, 1 / 3, 1];
const COLUMNS = [-1, 0, 1];
const BAYS = 12;

/** The heights of the jacket's level frames, top to floor: bays grow with the jacket's width. */
export function levels(): number[] {
  const weights = Array.from({ length: BAYS }, (_, i) => 1 + (1.7 * i) / (BAYS - 1));
  const sum = weights.reduce((a, b) => a + b, 0);
  const at = [TOP_Y];
  for (const w of weights) at.push(at[at.length - 1]! - ((TOP_Y - FLOOR_Y) * w) / sum);
  at[BAYS] = FLOOR_Y;
  return at;
}

const joint = (row: number, column: number, y: number): Vec3 => {
  const [along, across] = halfPlan(y);
  return turned(row * along, y, column * across);
};

function jacket(pipes: Pipe[]): void {
  const at = levels();
  const add = (a: Vec3, b: Vec3, r: number) => pipes.push({ a, b, ra: r, rb: r, finish: Finish.Steel });
  for (let i = 0; i < at.length; i++) {
    const y = at[i]!;
    const next = at[i + 1];
    const deep = i / BAYS;
    const leg = 0.75 + 0.75 * deep;
    const brace = 0.34 + 0.4 * deep;
    // Long faces and the rows between them, then the short ones: a level frame, and a cross in every panel of the bay below.
    const panels: [number, number, number, number][] = [];
    for (const c of COLUMNS) for (let r = 0; r < 3; r++) panels.push([ROWS[r]!, c, ROWS[r + 1]!, c]);
    for (const r of ROWS) for (let c = 0; c < 2; c++) panels.push([r, COLUMNS[c]!, r, COLUMNS[c + 1]!]);
    for (const [r0, c0, r1, c1] of panels) {
      add(joint(r0, c0, y), joint(r1, c1, y), brace * 0.85);
      if (next === undefined) continue;
      add(joint(r0, c0, y), joint(r1, c1, next), brace);
      add(joint(r1, c1, y), joint(r0, c0, next), brace);
    }
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 2; c++) add(joint(ROWS[r + ((r + c + i) % 2)]!, COLUMNS[c]!, y), joint(ROWS[r + 1 - ((r + c + i) % 2)]!, COLUMNS[c + 1]!, y), brace * 0.6);
    }
    // The frames that hold the conductors in place: two grids of thin pipe round the wells.
    if (i > 0) {
      for (const middle of [9, -9]) {
        for (let k = -2; k <= 2; k++) {
          add(turned(middle + k * 3, y, -8), turned(middle + k * 3, y, 8), 0.16);
          add(turned(middle - 6.5, y, k * 3.6), turned(middle + 6.5, y, k * 3.6), 0.16);
        }
      }
      const reach = halfPlan(y)[1];
      for (const along of [15.5, 2.5, -2.5, -15.5]) add(turned(along, y, -reach), turned(along, y, reach), 0.24 + 0.1 * deep);
    }
    if (next !== undefined) {
      for (const r of ROWS) for (const c of COLUMNS) pipes.push({ a: joint(r, c, y), b: joint(r, c, next), ra: leg, rb: leg + 0.75 / BAYS, finish: Finish.Steel });
    }
  }
}

const PILE_R = (84 * 0.0254) / 2;
const PILES = 28;

/** Skirt piles round the foot, in their sleeves, and on down into the floor. */
function piles(pipes: Pipe[]): void {
  const [along, across] = halfPlan(FLOOR_Y);
  const top = FLOOR_Y + 34;
  for (let i = 0; i < PILES; i++) {
    // Seven to a corner leg, in an arc round its outside.
    const corner = Math.floor(i / 7);
    const sa = corner < 2 ? 1 : -1;
    const sc = corner % 2 === 0 ? 1 : -1;
    const turn = ((i % 7) - 3) * 0.36 + Math.PI / 4;
    const reach = 8.5;
    const [u, v] = [sa * (along + reach * Math.cos(turn)), sc * (across + reach * Math.sin(turn))];
    pipes.push({ a: turned(u, top, v), b: turned(u, FLOOR_Y, v), ra: PILE_R + 0.32, rb: PILE_R + 0.32, finish: Finish.Steel });
    pipes.push({ a: turned(u, top + 3, v), b: turned(u, top, v), ra: PILE_R, rb: PILE_R, finish: Finish.Steel });
    pipes.push({ a: turned(u, FLOOR_Y, v), b: turned(u, FLOOR_Y - 437 * FT, v), ra: PILE_R, rb: PILE_R, finish: Finish.Pile });
    for (const y of [top - 3, FLOOR_Y + 5]) {
      const [la, lc] = halfPlan(y);
      pipes.push({ a: turned(sa * la, y, sc * lc), b: turned(u, y, v), ra: 0.42, rb: 0.42, finish: Finish.Steel });
      if (i % 7 < 6) {
        const after = turn + 0.36;
        pipes.push({
          a: turned(u, y, v), b: turned(sa * (along + reach * Math.cos(after)), y, sc * (across + reach * Math.sin(after))), ra: 0.3, rb: 0.3, finish: Finish.Steel,
        });
      }
    }
  }
}

/** A square lattice of four legs and crosses, for the derrick, the crane jibs and the flare boom. */
function lattice(pipes: Pipe[], from: Vec3, to: Vec3, w0: number, w1: number, bays: number, r: number, finish: number): void {
  const d: Vec3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const length = Math.hypot(...d);
  const n: Vec3 = [d[0] / length, d[1] / length, d[2] / length];
  const up: Vec3 = Math.abs(n[1]) > 0.98 ? turned(1, 0, 0) : [0, 1, 0];
  const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const side = cross(n, up);
  const long = Math.hypot(...side);
  const u: Vec3 = [side[0] / long, side[1] / long, side[2] / long];
  const v = cross(u, n);
  const corner = (s: number, k: number): Vec3 => {
    const w = (w0 + (w1 - w0) * s) / 2;
    const [p, q] = [[1, 1], [1, -1], [-1, -1], [-1, 1]][k % 4] as [number, number];
    return [0, 1, 2].map((i) => from[i]! + d[i]! * s + (u[i]! * p + v[i]! * q) * w) as unknown as Vec3;
  };
  for (let i = 0; i < bays; i++) {
    for (let k = 0; k < 4; k++) {
      const [s0, s1] = [i / bays, (i + 1) / bays];
      pipes.push({ a: corner(s0, k), b: corner(s1, k), ra: r, rb: r, finish });
      pipes.push({ a: corner(s0, k), b: corner(s1, k + 1), ra: r * 0.6, rb: r * 0.6, finish });
      pipes.push({ a: corner(s1, k), b: corner(s1, k + 1), ra: r * 0.6, rb: r * 0.6, finish });
    }
  }
}

/** Someone 1.75 m tall standing at a place, facing `turn`. */
export function person(rounds: Pipe[], at: Vec3, turn: number, headUp = 0): void {
  const place = (forward: number, y: number, side: number): Vec3 => [
    at[0] + forward * Math.cos(turn) - side * Math.sin(turn), at[1] + y, at[2] + forward * Math.sin(turn) + side * Math.cos(turn),
  ];
  const limb = (a: Vec3, b: Vec3, ra: number, rb: number, finish: number) => rounds.push({ a, b, ra, rb, finish });
  for (const s of [-1, 1]) {
    limb(place(0.03 * s, 0.08, 0.1 * s), place(0, 0.86, 0.085 * s), 0.065, 0.09, Finish.Person);
    limb(place(0.1, 0.04, 0.1 * s), place(-0.05, 0.05, 0.1 * s), 0.05, 0.055, Finish.Person);
    limb(place(0.02, 1.38, 0.2 * s), place(0.04, 1.1, 0.26 * s), 0.055, 0.045, Finish.Person);
    limb(place(0.04, 1.1, 0.26 * s), place(0.14, 0.86, 0.24 * s), 0.045, 0.04, Finish.Person);
  }
  limb(place(0, 0.92, 0), place(0, 1.33, 0), 0.15, 0.17, Finish.Person);
  limb(place(0, 1.4, 0), place(-0.03 * headUp, 1.52, 0), 0.05, 0.05, Finish.Skin);
  limb(place(-0.04 * headUp, 1.6, 0), place(0.02 - 0.05 * headUp, 1.65, 0), 0.095, 0.1, Finish.Skin);
  // A hard hat.
  limb(place(-0.06 * headUp, 1.665, 0), place(-0.075 * headUp, 1.685, 0), 0.112, 0.1, Finish.Bright);
}

function helicopter(rounds: Pipe[], pipes: Pipe[], at: Vec3): void {
  const p = (a: number, y: number, c: number): Vec3 => {
    const o = turned(a, y, c);
    return [at[0] + o[0], at[1] + o[1], at[2] + o[2]];
  };
  // The size of the medium twins that serve platforms: a body near 13 m long under a rotor 14 m across.
  rounds.push({ a: p(3.2, 1.6, 0), b: p(-1.2, 1.75, 0), ra: 0.95, rb: 1.15, finish: Finish.Bright });
  rounds.push({ a: p(-1.5, 2.0, 0), b: p(-8.2, 2.5, 0), ra: 0.75, rb: 0.16, finish: Finish.Bright });
  rounds.push({ a: p(0.9, 2.75, 0), b: p(-1.4, 2.7, 0), ra: 0.4, rb: 0.45, finish: Finish.Bright });
  pipes.push({ a: p(-8.1, 2.4, 0), b: p(-9.0, 4.1, 0), ra: 0.22, rb: 0.1, finish: Finish.Bright });
  pipes.push({ a: p(0, 2.9, 0), b: p(0, 3.5, 0), ra: 0.1, rb: 0.1, finish: Finish.Steel });
  for (const turn of [0.5, 0.5 + Math.PI / 2]) {
    pipes.push({ a: p(7 * Math.cos(turn), 3.45, 7 * Math.sin(turn)), b: p(-7 * Math.cos(turn), 3.45, -7 * Math.sin(turn)), ra: 0.1, rb: 0.1, finish: Finish.Steel });
  }
  for (const s of [-1.2, 1.2]) {
    pipes.push({ a: p(2.6, 0.1, s), b: p(-1.9, 0.1, s), ra: 0.06, rb: 0.06, finish: Finish.Steel });
    for (const a of [1.6, -0.8]) pipes.push({ a: p(a, 0.1, s), b: p(a, 1, s * 0.6), ra: 0.05, rb: 0.05, finish: Finish.Steel });
  }
}

const DECKS = [16, 24, 32];
export const DECK_Y = DECKS[2]! + 0.4;

function topsides(platform: Platform): void {
  const { pipes, rounds, boxes, lamps } = platform;
  const [along, across] = halfPlan(TOP_Y);
  const box = (a: number, y: number, c: number, ha: number, hy: number, hc: number, finish: number) => boxes.push({ at: turned(a, y, c), half: [ha, hy, hc], finish });
  const tube = (a: Vec3, b: Vec3, r: number, finish: number = Finish.Steel) => pipes.push({ a, b, ra: r, rb: r, finish });
  // Two deck sections, side by side along the platform.
  for (const s of [-1, 1]) {
    const middle = s * 14.6;
    for (const y of DECKS) {
      box(middle, y, 0, 13.4, 0.4, across + 5, 2);
      for (let a = -13; a <= 13; a += 6.5) tube(turned(middle + a, y - 0.8, -across - 4.8), turned(middle + a, y - 0.8, across + 4.8), 0.22);
      // Hand rails, 1.1 m high.
      for (const h of [0.55, 1.1]) {
        const e = across + 4.9;
        tube(turned(middle - 13.3, y + 0.4 + h, e), turned(middle + 13.3, y + 0.4 + h, e), 0.03);
        tube(turned(middle - 13.3, y + 0.4 + h, -e), turned(middle + 13.3, y + 0.4 + h, -e), 0.03);
        tube(turned(middle + s * 13.3, y + 0.4 + h, -e), turned(middle + s * 13.3, y + 0.4 + h, e), 0.03);
      }
      for (let a = -13.3; a <= 13.4; a += 2.66) {
        for (const e of [-across - 4.9, across + 4.9]) tube(turned(middle + a, y + 0.4, e), turned(middle + a, y + 1.5, e), 0.03);
      }
      for (let c = -20; c <= 20; c += 10) lamps.push({ at: turned(middle + s * 13.2, y + 3.4, c), red: 0, size: 1 });
      for (let a = -10; a <= 10; a += 6.7) for (const e of [-1, 1]) lamps.push({ at: turned(middle + a, y - 1.1, e * (across + 4)), red: 0, size: 0.8 });
    }
    for (const r of s < 0 ? [ROWS[0]!, ROWS[1]!] : [ROWS[2]!, ROWS[3]!]) {
      for (const c of COLUMNS) tube(turned(r * along, TOP_Y, c * across), turned(r * along, DECKS[2]!, c * across), 0.7);
      for (const [y0, y1] of [[TOP_Y, DECKS[0]!], [DECKS[0]!, DECKS[1]!], [DECKS[1]!, DECKS[2]!]] as const) {
        tube(turned(r * along, y0, -across), turned(r * along, y1, 0), 0.3);
        tube(turned(r * along, y0, across), turned(r * along, y1, 0), 0.3);
      }
    }
  }
  // Plant between the decks and on top: vessels lying down, cabins, tanks.
  const plant: [number, number, number, number, number, number, number][] = [
    [-21, 27.4, 13, 5, 2.6, 7, 0], [-9, 27, -14, 4, 2.2, 6, 0], [9, 27.6, 12, 5, 2.8, 6, 0], [21, 27.2, -13, 5, 2.4, 6, 0], [-20, 19.4, -10, 5, 2.6, 8, 0],
    [8, 19.2, 10, 4, 2.4, 9, 0], [21, 19.4, 12, 4, 2.6, 5, 0], [-9, 19.2, 14, 4, 2.4, 5, 0], [20.5, 37.4, -11.5, 6.6, 5, 10.5, 1], [20.5, 35.4, 13, 5, 3, 6, 0], [-22, 34.9, -13, 4, 2.5, 7, 0],
    [4.5, 34.7, 16, 3, 2.3, 5, 0], [-21, 34.7, 14, 5, 2.3, 5, 0],
  ];
  for (const [a, y, c, ha, hy, hc, finish] of plant) box(a, y, c, ha, hy, hc, finish);
  for (const [a, y, c] of [[-15, 27.2, 3], [-15, 27.2, -3], [14, 27.2, 1], [14, 19.2, -8], [-14, 19.2, 3], [3.5, 34.8, -14]] as const) {
    rounds.push({ a: turned(a - 4, y, c), b: turned(a + 4, y, c), ra: 1.25, rb: 1.25, finish: Finish.Bright });
  }
  // The derrick over the southern wells, its floor at the 122 ft the first surveys are measured from.
  const drill = 122 * FT;
  box(-9.5, drill - 1.6, -1, 7, 1.6, 7, 0);
  lattice(pipes, turned(-9.5, drill, -1), turned(-9.5, drill + 45, -1), 9.5, 2.4, 11, 0.16, Finish.Bright);
  tube(turned(-9.5, drill, -1), turned(-9.5, drill + 34, -1), 0.09, Finish.Bright);
  for (let i = 1; i <= 5; i++) lamps.push({ at: turned(-9.5 + (i % 2 ? 3.6 - i * 0.55 : i * 0.55 - 3.6), drill + i * 8.4, -1), red: 0, size: 1.1 });
  lamps.push({ at: turned(-9.5, drill + 46, -1), red: 1, size: 1.2 });
  // Two cranes.
  for (const [a, c, turn, rise] of [[2, across + 3, 0.5, 0.75], [-26, -across - 1, 3.6, 0.6]] as const) {
    const post = turned(a, DECK_Y, c);
    const top = turned(a, DECK_Y + 13, c);
    pipes.push({ a: post, b: top, ra: 1.1, rb: 0.95, finish: Finish.Bright });
    box(a, DECK_Y + 13.6, c, 1.8, 1.4, 1.6, 0);
    const tip = turned(a + 36 * Math.cos(rise) * Math.cos(turn), DECK_Y + 13 + 36 * Math.sin(rise), c + 36 * Math.cos(rise) * Math.sin(turn));
    lattice(pipes, top, tip, 1.7, 0.8, 12, 0.07, Finish.Bright);
    lamps.push({ at: tip, red: 1, size: 0.8 });
  }
  // The flare boom leans out to the published height.
  const foot = turned(26, DECK_Y, 20);
  const tip = FLARE_TIP;
  lattice(pipes, foot, tip, 4.6, 1.4, 16, 0.15, Finish.Bright);
  tube(foot, tip, 0.24);
  lamps.push({ at: tip, red: 1, size: 1.3 });
  // Helicopter deck over the cabins.
  const pad: [number, number, number] = [23, 44.2, -14];
  for (let k = 0; k < 8; k++) {
    const [t0, t1] = [((k + 0.5) * Math.PI) / 4, ((k + 1.5) * Math.PI) / 4];
    const e0 = turned(pad[0] + 11.4 * Math.cos(t0), pad[1], pad[2] + 11.4 * Math.sin(t0));
    tube(e0, turned(pad[0] + 11.4 * Math.cos(t1), pad[1], pad[2] + 11.4 * Math.sin(t1)), 0.16);
    tube(e0, turned(pad[0] + 5 * Math.cos(t0), pad[1] - 3, pad[2] + 5 * Math.sin(t0)), 0.18);
    lamps.push({ at: e0, red: 0, size: 0.6 });
  }
  box(pad[0], pad[1], pad[2], 10.4, 0.2, 4.4, 2);
  box(pad[0], pad[1], pad[2], 4.4, 0.2, 10.4, 2);
  box(pad[0], pad[1], pad[2], 7.9, 0.2, 7.9, 2);
  helicopter(rounds, pipes, turned(pad[0], pad[1] + 0.2, pad[2]));
  // The deck's people, along its rails.
  for (const [a, y, c, turn] of [
    [-6, DECKS[0]!, across + 4.2, 1], [-7.2, DECKS[0]!, across + 4.1, 0.6], [12, DECKS[1]!, across + 4.2, 1.2],
    [27, DECKS[0]!, 6, 0], [27.1, DECKS[2]!, 3, 0.2], [18, pad[1] - 0.2, -7, 2],
  ] as const) {
    person(rounds, turned(a, y + 0.4, c), turn);
  }
  // The landing for boats, at the sea.
  for (const y of [1.6, 3.8]) {
    tube(turned(-10, y, across + 3), turned(10, y, across + 3), 0.3);
    for (let a = -10; a <= 10; a += 4) tube(turned(a, y, across + 3), turned(a, y, across - 1), 0.2);
  }
  for (let a = -10; a <= 10; a += 2) tube(turned(a, -1.5, across + 3), turned(a, 4, across + 3), 0.16);
}

/** Where the people stand on the sea floor, by the jacket's south corner. */
export const FLOOR_PEOPLE: Vec3 = turned(-halfPlan(FLOOR_Y)[0] - 24, FLOOR_Y, halfPlan(FLOOR_Y)[1] + 5);

export function buildPlatform(slots: readonly Vec3[]): Platform {
  const platform: Platform = { pipes: [], rounds: [], boxes: [], lamps: [] };
  jacket(platform.pipes);
  piles(platform.pipes);
  topsides(platform);
  // 26 in is the hole the surface casing of these wells was run in: the conductor's own size is in no report found.
  for (const [x, , z] of slots) platform.pipes.push({ a: [x, DECKS[0]! + 1, z], b: [x, FLOOR_Y, z], ra: 0.33, rb: 0.33, finish: Finish.Conductor });
  const [x, y, z] = FLOOR_PEOPLE;
  person(platform.rounds, [x, y, z], -2.4, 1);
  person(platform.rounds, [x + 0.9, y, z + 0.75], -2.1, 1);
  person(platform.rounds, [x - 7, y, z - 9], -1.2, 1);
  return platform;
}
