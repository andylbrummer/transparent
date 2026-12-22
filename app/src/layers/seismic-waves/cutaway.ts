/**
 * The cutaway: the slice through the earthquake and the Earth's centre, the textbook picture of why the waves go
 * where they go. Rock is stiffer the deeper it is, so a wave goes faster the deeper it gets, and its path bows
 * back up towards the surface; at the liquid outer core a P wave drops from 13.7 to 8.0 km/s and bends in, and an S
 * wave cannot go on at all; in the solid inner core P speeds up again. The fronts are coloured by how fast they are
 * going where they are, from the same ak135 model the rays are traced in (tools/pipeline/generate_ak135_profile.py),
 * and the playback slows as a front reaches each boundary, so the change can be watched.
 *
 * Drawn on a 2-D canvas in the playback control, not in the 3-D scene: from where the user stands, inside the
 * globe, any plane through the centre is seen at a slant, and this picture needs to be seen square on.
 */

import { isLive, rayPoint, type RayPoint, type WaveData, type WaveSlice } from './data';

/** The shape of app/public/geo/ak135-profile.json: a boundary is two rows at one depth, above it then below. */
export interface Ak135Profile {
  readonly model: string;
  readonly earthRadiusKm: number;
  readonly depthKm: readonly number[];
  readonly vpKmS: readonly number[];
  readonly vsKmS: readonly number[];
}

export type Family = 'P' | 'S';

/** The wave speed at a radius, km/s. At a boundary, the speed below it: a front there has just gone through. */
export function speedAt(profile: Ak135Profile, radiusKm: number, family: Family): number {
  const depth = Math.min(Math.max(profile.earthRadiusKm - radiusKm, 0), profile.earthRadiusKm);
  const v = family === 'P' ? profile.vpKmS : profile.vsKmS;
  const d = profile.depthKm;
  // The last row at or above the depth: below a boundary, its second row.
  let lo = 0;
  let hi = d.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (d[mid] <= depth) lo = mid;
    else hi = mid;
  }
  if (d[hi] <= depth) return v[hi];
  const span = d[hi] - d[lo];
  return span > 0 ? v[lo] + ((v[hi] - v[lo]) * (depth - d[lo])) / span : v[hi];
}

/** When the first P reaches the outer core, then the inner core, and when the first wave through the core comes out on the far side. */
export interface KeyMoments {
  readonly outerCoreS: number;
  readonly innerCoreS: number;
  readonly farSideS: number;
}

/** The first time any ray of the slice's P family is at or inside `radiusKm`, to a second. */
function firstInside(data: WaveData, slice: WaveSlice, radiusKm: number, point: RayPoint): number {
  const { stepS, steps } = data.manifest;
  const end = (steps - 1) * stepS;
  for (let t = 0; t <= end; t += 1) {
    for (const branch of data.manifest.branches) {
      if (branch.family !== 'P') continue;
      // The steepest ray of a branch goes deepest soonest: the first of the PKIKP branch, straight down.
      rayPoint(data, slice, branch.start, t, point);
      if (point.radiusKm <= radiusKm) return t;
    }
  }
  return Infinity;
}

export function keyMoments(data: WaveData, slice: WaveSlice): KeyMoments {
  const point: RayPoint = { radiusKm: 0, deltaDeg: 0 };
  const core = data.manifest.branches.find((branch) => branch.phase === 'PKIKP');
  let farSideS = Infinity;
  if (core) for (let i = core.start; i < core.start + core.count; i++) if (slice.arrivalS[i] < farSideS) farSideS = slice.arrivalS[i];
  return {
    outerCoreS: firstInside(data, slice, data.manifest.cmbRadiusKm, point),
    innerCoreS: firstInside(data, slice, data.manifest.icbRadiusKm, point),
    farSideS,
  };
}

/** How much slower playback runs at a key moment, and for how long either side of it (s of wave travel). */
export const SLOWEST = 0.2;
export const SLOW_HALF_WIDTH_S = 45;

/** The playback rate at a time, 1 well away from the key moments, SLOWEST on them. */
export function paceAt(timeS: number, moments: KeyMoments): number {
  const slow = Math.max(bump(timeS, moments.outerCoreS), bump(timeS, moments.innerCoreS), bump(timeS, moments.farSideS));
  return 1 - (1 - SLOWEST) * slow;
}

function bump(timeS: number, momentS: number): number {
  if (!Number.isFinite(momentS)) return 0;
  const x = (timeS - momentS) / SLOW_HALF_WIDTH_S;
  return Math.exp(-x * x);
}

export type Stage = 'mantle' | 'outer-core' | 'inner-core' | 'far-side';

export function stageAt(timeS: number, moments: KeyMoments): Stage {
  if (timeS < moments.outerCoreS) return 'mantle';
  if (timeS < moments.innerCoreS) return 'outer-core';
  if (timeS < moments.farSideS) return 'inner-core';
  return 'far-side';
}

export const STAGE_TEXT: Record<Stage, string> = {
  mantle: 'Deeper rock is stiffer, so the waves speed up as they go down, and their paths bow back up to the surface.',
  'outer-core':
    'The outer core is liquid: P drops from 13.7 to 8.0 km/s and bends inward. S cannot travel in a liquid and stops at its edge.',
  'inner-core': 'The inner core is solid again: P speeds up to 11 km/s on its way through the centre.',
  'far-side': 'The waves that crossed the core reach the far side, about 20 minutes after the earthquake.',
};

/** Slow (deep red) to fast (pale yellow): the colour of a speed, in steps. */
export const SPEED_MIN = 3;
export const SPEED_MAX = 14;
const STOPS: readonly (readonly [number, number, number])[] = [
  [70, 20, 110],
  [180, 40, 90],
  [240, 100, 40],
  [255, 190, 60],
  [255, 250, 200],
];
export const SPEED_STEPS = 48;

export function speedColors(): string[] {
  const colors: string[] = [];
  for (let i = 0; i < SPEED_STEPS; i++) {
    const x = (i / (SPEED_STEPS - 1)) * (STOPS.length - 1);
    const k = Math.min(Math.floor(x), STOPS.length - 2);
    const w = x - k;
    const c = STOPS[k].map((value, j) => Math.round(value + (STOPS[k + 1][j] - value) * w));
    colors.push(`rgb(${c[0]},${c[1]},${c[2]})`);
  }
  return colors;
}

export function speedStep(speedKmS: number): number {
  const x = (speedKmS - SPEED_MIN) / (SPEED_MAX - SPEED_MIN);
  return Math.min(Math.max(Math.round(x * (SPEED_STEPS - 1)), 0), SPEED_STEPS - 1);
}

/** Two points of a front further apart than this (km) are not joined: a fold or a gap, not one front. */
const JOIN_KM = 700;
/** The slice is the same either side of the axis: each ray is drawn and mirrored. */
const SIDES = [1, -1] as const;
/** The comet tail behind each point of a P front: how far back in time it reaches. */
const TAIL_S = 40;

/** The cutaway's canvas, its caption and its live readout: a block for the playback control to show. */
export class CutawayView {
  readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly caption: HTMLElement;
  private readonly readout: HTMLElement;
  private readonly background = document.createElement('canvas');
  private readonly colors = speedColors();
  private readonly point: RayPoint = { radiusKm: 0, deltaDeg: 0 };
  private readonly previous: RayPoint = { radiusKm: 0, deltaDeg: 0 };
  private readonly tail: RayPoint = { radiusKm: 0, deltaDeg: 0 };
  private readonly resize: ResizeObserver | null;
  private widthPx = 0;
  private heightPx = 0;
  private backgroundFor: WaveSlice | null = null;
  private drawnAt = NaN;
  private captionText = '';
  private readoutText = '';
  private readoutDepth = NaN;
  private readoutSpeed = NaN;

  constructor(
    parent: HTMLElement,
    private readonly data: WaveData,
    private readonly profile: Ak135Profile,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'seismic-cutaway';
    this.root.hidden = true;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'seismic-cutaway__canvas';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', 'Cutaway of the Earth through the earthquake, with the waves coloured by their speed');
    this.caption = document.createElement('div');
    this.caption.className = 'seismic-cutaway__caption';
    this.caption.setAttribute('aria-live', 'polite');
    this.readout = document.createElement('div');
    this.readout.className = 'seismic-cutaway__readout';
    this.root.append(this.canvas, this.readout, this.caption);
    parent.prepend(this.root);
    this.resize =
      typeof ResizeObserver === 'function'
        ? new ResizeObserver(() => {
            this.drawnAt = NaN;
            this.backgroundFor = null;
          })
        : null;
    this.resize?.observe(this.canvas);
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
    this.drawnAt = NaN;
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  /** Draws the slice at a time, if anything has changed. */
  draw(slice: WaveSlice, timeS: number, moments: KeyMoments): void {
    if (this.root.hidden) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(this.canvas.clientWidth * dpr);
    const h = Math.round(this.canvas.clientHeight * dpr);
    if (w === 0 || h === 0) return;
    if (w !== this.widthPx || h !== this.heightPx) {
      this.widthPx = this.canvas.width = this.background.width = w;
      this.heightPx = this.canvas.height = this.background.height = h;
      this.backgroundFor = null;
    }
    if (this.backgroundFor !== slice) this.paintBackground(slice, dpr);
    if (timeS === this.drawnAt) return;
    this.drawnAt = timeS;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(this.background, 0, 0);
    // The deepest point of the P front now, by radius: Infinity before the earthquake and after the waves are out.
    const deepestRadius = this.paintFronts(ctx, slice, timeS, dpr);
    this.setCaption(STAGE_TEXT[stageAt(timeS, moments)]);
    if (!Number.isFinite(deepestRadius)) {
      this.setReadout('');
    } else {
      // Rebuilt only when the words would change, not every frame.
      const depth = Math.round((this.data.manifest.earthRadiusKm - deepestRadius) / 10) * 10;
      const speed = Math.round(speedAt(this.profile, deepestRadius, 'P') * 10);
      if (depth !== this.readoutDepth || speed !== this.readoutSpeed) {
        this.readoutDepth = depth;
        this.readoutSpeed = speed;
        this.setReadout(`Deepest P now: ${depth.toLocaleString('en')} km down, ${(speed / 10).toFixed(1)} km/s`);
      }
    }
  }

  /** The disc's centre and scale on the canvas: the Earth fills the height, the key sits to the right. */
  private readonly frame = { cx: 0, cy: 0, scale: 1 };
  private layout(): { cx: number; cy: number; scale: number } {
    const radius = Math.min(this.heightPx * 0.47, this.widthPx * 0.4);
    this.frame.cx = this.widthPx * 0.44;
    this.frame.cy = this.heightPx * 0.5;
    this.frame.scale = radius / this.data.manifest.earthRadiusKm;
    return this.frame;
  }

  private paintBackground(slice: WaveSlice, dpr: number): void {
    this.backgroundFor = slice;
    const ctx = this.background.getContext('2d');
    if (!ctx) return;
    const { cx, cy, scale } = this.layout();
    const { earthRadiusKm, cmbRadiusKm, icbRadiusKm, stepS, steps } = this.data.manifest;
    ctx.clearRect(0, 0, this.widthPx, this.heightPx);
    const disc = (r: number, fill: string): void => {
      ctx.beginPath();
      ctx.arc(cx, cy, r * scale, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
    };
    disc(earthRadiusKm, '#2a2235');
    disc(cmbRadiusKm, '#3a2a1e');
    disc(icbRadiusKm, '#4d4030');
    ctx.strokeStyle = 'rgba(232, 236, 255, 0.35)';
    ctx.lineWidth = dpr;
    for (const r of [earthRadiusKm, cmbRadiusKm, icbRadiusKm]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * scale, 0, Math.PI * 2);
      ctx.stroke();
    }

    // The paths, faint, every fourth ray: the shape the speeds give them.
    ctx.lineWidth = dpr;
    ctx.globalAlpha = 0.28;
    for (const branch of this.data.manifest.branches) {
      if (branch.family !== 'P') continue;
      for (let ray = branch.start; ray < branch.start + branch.count; ray += 4) {
        for (const side of SIDES) {
          let drawing = false;
          for (let step = 0; step < steps; step++) {
            rayPoint(this.data, slice, ray, step * stepS, this.point);
            if (!isLive(this.data, branch, this.point)) break;
            this.xy(this.point, side, cx, cy, scale);
            if (drawing) {
              ctx.strokeStyle = this.colors[speedStep(speedAt(this.profile, this.point.radiusKm, 'P'))];
              ctx.lineTo(this.x, this.y);
              ctx.stroke();
            }
            ctx.beginPath();
            ctx.moveTo(this.x, this.y);
            drawing = true;
          }
        }
      }
    }
    ctx.globalAlpha = 1;

    // Names, and the key.
    ctx.font = `${Math.round(10 * dpr)}px system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(232, 236, 255, 0.75)';
    ctx.textAlign = 'center';
    ctx.fillText('mantle', cx, cy - (cmbRadiusKm + 0.45 * (earthRadiusKm - cmbRadiusKm)) * scale);
    ctx.fillText('outer core', cx, cy - (icbRadiusKm + 0.5 * (cmbRadiusKm - icbRadiusKm)) * scale - 5 * dpr);
    ctx.fillText('(liquid)', cx, cy - (icbRadiusKm + 0.5 * (cmbRadiusKm - icbRadiusKm)) * scale + 7 * dpr);
    ctx.fillText('inner', cx, cy - 2 * dpr);
    ctx.fillText('core', cx, cy + 10 * dpr);
    this.paintKey(ctx, dpr);
  }

  private paintKey(ctx: CanvasRenderingContext2D, dpr: number): void {
    const x = this.widthPx * 0.86;
    const top = this.heightPx * 0.12;
    const bottom = this.heightPx * 0.88;
    const barW = 8 * dpr;
    for (let i = 0; i < SPEED_STEPS; i++) {
      const y0 = bottom - ((bottom - top) * (i + 1)) / SPEED_STEPS;
      ctx.fillStyle = this.colors[i];
      ctx.fillRect(x, y0, barW, (bottom - top) / SPEED_STEPS + 1);
    }
    ctx.fillStyle = 'rgba(232, 236, 255, 0.8)';
    ctx.textAlign = 'right';
    ctx.font = `${Math.round(9 * dpr)}px system-ui, sans-serif`;
    for (const v of [4, 6, 8, 10, 12, 14]) {
      const y = bottom - ((bottom - top) * (v - SPEED_MIN)) / (SPEED_MAX - SPEED_MIN);
      ctx.fillText(String(v), x - 3 * dpr, y + 3 * dpr);
    }
    ctx.textAlign = 'center';
    ctx.fillText('km/s', x + barW / 2, top - 6 * dpr);
  }

  /** Canvas position of a ray point, into x and y: the source at the top, one side or its mirror. */
  private x = 0;
  private y = 0;
  private xy(point: RayPoint, side: number, cx: number, cy: number, scale: number): void {
    const rad = (point.deltaDeg * Math.PI) / 180;
    this.x = cx + side * point.radiusKm * Math.sin(rad) * scale;
    this.y = cy - point.radiusKm * Math.cos(rad) * scale;
  }

  /** Draws the fronts; returns the radius of the P front's deepest point, Infinity if there is none. */
  private paintFronts(ctx: CanvasRenderingContext2D, slice: WaveSlice, timeS: number, dpr: number): number {
    const { cx, cy, scale } = this.layout();
    let deepest = Infinity;
    if (timeS <= 0) return deepest;
    ctx.lineCap = 'round';
    for (const branch of this.data.manifest.branches) {
      const p = branch.family === 'P';
      for (const side of SIDES) {
        let joined = false;
        for (let ray = branch.start; ray < branch.start + branch.count; ray++) {
          rayPoint(this.data, slice, ray, timeS, this.point);
          if (!isLive(this.data, branch, this.point)) {
            joined = false;
            continue;
          }
          this.xy(this.point, side, cx, cy, scale);
          const x = this.x;
          const y = this.y;
          const color = this.colors[speedStep(speedAt(this.profile, this.point.radiusKm, branch.family))];
          if (p) {
            if (this.point.radiusKm < deepest) deepest = this.point.radiusKm;
            // A short tail behind the point: which way it is going, and, by its length, how fast.
            rayPoint(this.data, slice, ray, Math.max(0, timeS - TAIL_S), this.tail);
            this.xy(this.tail, side, cx, cy, scale);
            ctx.globalAlpha = 0.45;
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.5 * dpr;
            ctx.beginPath();
            ctx.moveTo(this.x, this.y);
            ctx.lineTo(x, y);
            ctx.stroke();
            ctx.globalAlpha = 1;
            if (joined && distanceKm(this.point, this.previous) < JOIN_KM) {
              this.xy(this.previous, side, cx, cy, scale);
              ctx.lineWidth = 2.5 * dpr;
              ctx.beginPath();
              ctx.moveTo(this.x, this.y);
              ctx.lineTo(x, y);
              ctx.stroke();
            }
          } else if (ray % 2 === 0) {
            // S as dots: the same colours, told apart from P by their shape.
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(x, y, 1.6 * dpr, 0, Math.PI * 2);
            ctx.fill();
          }
          this.previous.radiusKm = this.point.radiusKm;
          this.previous.deltaDeg = this.point.deltaDeg;
          joined = true;
        }
      }
    }
    return deepest;
  }

  private setCaption(text: string): void {
    if (text === this.captionText) return;
    this.captionText = text;
    this.caption.textContent = text;
  }

  private setReadout(text: string): void {
    if (text === this.readoutText) return;
    this.readoutText = text;
    this.readout.textContent = text;
  }

  dispose(): void {
    this.resize?.disconnect();
    this.root.remove();
  }
}

function distanceKm(a: RayPoint, b: RayPoint): number {
  const ra = (a.deltaDeg * Math.PI) / 180;
  const rb = (b.deltaDeg * Math.PI) / 180;
  return Math.hypot(a.radiusKm * Math.sin(ra) - b.radiusKm * Math.sin(rb), a.radiusKm * Math.cos(ra) - b.radiusKm * Math.cos(rb));
}
