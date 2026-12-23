/**
 * Plays the page's film: one canvas, moved into whichever reel (a section with `data-chapter`) fills most of the screen,
 * where its chapter is drawn live. Until then, and where someone asked for less motion, the reel shows its still. A
 * browser that cannot draw it, or not fast enough, plays a recording of the same chapter.
 */

import * as THREE from 'three';
import type { Chapter, ChapterFrame, ChapterScene } from './chapter';
import { CHAPTERS } from './chapters';
import cues from '../reels/cues.json';

/** For each chapter, when each caption begins, for the recordings: tools/landing/record.mjs writes it from the chapters. */
export const CUES: Readonly<Record<string, readonly { readonly at: number; readonly caption: string }[]>> = cues;

const BASE = './scene/';
/** How much of a reel has to be on the screen for it to play. */
const SEEN = 0.45;
/** Radians a full width of dragging turns the view, and how far it goes. */
const TURN = 1.6;
const FARTHEST_YAW = 0.9;
const FARTHEST_PITCH = 0.45;
/** Frames measured before deciding the picture is too large for the machine. */
const SAMPLE = 45;
const SLOW_MS = 30;
const HOPELESS_MS = 80;
const LEAST_RATIO = 0.6;

interface Loaded {
  readonly chapter: Chapter;
  readonly scene: ChapterScene;
}

class Reel {
  readonly id: string;
  readonly frame: HTMLElement;
  readonly button: HTMLButtonElement | null;
  loading: Promise<Loaded> | undefined;
  loaded: Loaded | undefined;
  video: HTMLVideoElement | undefined;
  t = 0;
  private readonly labels = new Map<string, HTMLElement>();
  private readonly captions: HTMLElement[];
  private readonly km: HTMLElement | null;
  private readonly words: HTMLElement | null;

  constructor(readonly section: HTMLElement) {
    this.id = section.dataset.chapter ?? '';
    this.frame = section.querySelector<HTMLElement>('.frame') ?? section;
    this.button = section.querySelector('button.play');
    this.km = section.querySelector('.km');
    this.words = section.querySelector('.words');
    this.captions = [...section.querySelectorAll<HTMLElement>('[data-caption]')];
    for (const label of section.querySelectorAll<HTMLElement>('[data-label]')) this.labels.set(label.dataset.label ?? '', label);
  }

  /** Where the words at the foot of the picture begin, and how far across they reach, px. */
  private wordsAt(): { readonly top: number; readonly right: number } {
    const first = this.words?.firstElementChild;
    if (!(this.words && first instanceof HTMLElement)) return { top: Infinity, right: 0 };
    return { top: this.words.offsetTop + first.offsetTop, right: first.offsetLeft + first.offsetWidth };
  }

  say(frame: ChapterFrame): void {
    const words = this.wordsAt();
    for (const { id, x, y, shown } of frame.labels) {
      const label = this.labels.get(id);
      if (!label) continue;
      if (shown <= 0) {
        label.style.opacity = '0';
        continue;
      }
      // A name near the right edge stays whole: it is held back by as much as it would run over. One that would lie on the words is left out.
      const across = Math.min(x * this.frame.clientWidth, this.frame.clientWidth - label.offsetWidth - 8);
      const down = y * this.frame.clientHeight;
      const hidden = down + label.offsetHeight / 2 > words.top && across < words.right;
      label.style.opacity = hidden ? '0' : shown.toFixed(2);
      label.style.transform = `translate(${across.toFixed(1)}px, ${down.toFixed(1)}px)`;
    }
    this.caption(frame.caption);
    if (this.km) this.km.textContent = counted(frame);
  }

  caption(id: string | undefined): void {
    for (const caption of this.captions) caption.classList.toggle('now', caption.dataset.caption === id);
  }

  showPlaying(playing: boolean): void {
    this.section.classList.toggle('playing', playing);
    this.button?.setAttribute('aria-pressed', String(playing));
  }
}

/** What the counter reads: a height, depth or distance; how wide a look at the sky is; or how far its contrast is raised. */
export function counted({ km, degrees, contrast }: Pick<ChapterFrame, 'km' | 'degrees' | 'contrast'>): string {
  if (km !== undefined) return distance(km);
  if (contrast !== undefined) return `×${Math.round(contrast).toLocaleString('en')}`;
  if (degrees !== undefined) return `${degrees < 10 ? degrees.toFixed(1) : String(Math.round(degrees))}°`;
  return '';
}

/** Metres under a kilometre, tenths under a hundred, and a true minus sign. */
export function distance(km: number): string {
  const size = Math.abs(km);
  const sign = km < 0 ? '−' : '';
  if (size < 1) return `${sign}${String(Math.round(size * 1000))} m`;
  if (size < 100) return `${sign}${size.toFixed(1)} km`;
  return `${sign}${Math.round(size).toLocaleString('en')} km`;
}

/** Whether this browser has what every chapter draws with: WebGL2, float targets to simulate in, and gzip. */
function canDraw(canvas: HTMLCanvasElement): boolean {
  if (typeof DecompressionStream === 'undefined') return false;
  const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' });
  return !!gl?.getExtension('EXT_color_buffer_float');
}

export function startFilm(sections: readonly HTMLElement[]): void {
  const reels = sections.map((section) => new Reel(section));
  const less = matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = matchMedia('(pointer: coarse)').matches;
  const canvas = document.createElement('canvas');
  let renderer: THREE.WebGLRenderer | undefined;
  if (canDraw(canvas)) {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    renderer.setClearColor(0x000000, 1);
  }
  let ratio = Math.min(devicePixelRatio, coarse ? 1.25 : 1.5);
  let active: Reel | undefined;
  let playing = false;
  /** What the visitor asked for with the button; until then, their setting. */
  let wanted: boolean | undefined;
  let last = 0;
  let took: number[] = [];
  let yaw = 0;
  let pitch = 0;
  let held: { x: number; y: number } | undefined;

  function load(reel: Reel): Promise<Loaded> {
    reel.loading ??= (async () => {
      const make = CHAPTERS[reel.id];
      if (!make || !renderer) throw new Error(`no chapter ${reel.id}`);
      const { chapter } = await make();
      reel.loaded = { chapter, scene: await chapter.load(renderer, BASE) };
      return reel.loaded;
    })();
    return reel.loading;
  }

  function unload(reel: Reel): void {
    reel.loaded?.scene.dispose();
    reel.loaded = undefined;
    reel.loading = undefined;
  }

  function draw(reel: Reel): void {
    if (!renderer || !reel.loaded) return;
    const { clientWidth: width, clientHeight: height } = reel.frame;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    renderer.setRenderTarget(null);
    renderer.autoClear = true;
    reel.say(reel.loaded.scene.draw(reel.t, { yaw, pitch, aspect: width / height }));
  }

  function tick(now: number): void {
    const reel = active;
    if (!playing || !reel?.loaded) return;
    const passed = now - last;
    last = now;
    // A tab that slept comes back where it was.
    if (passed < 250) {
      reel.t = (reel.t + passed / 1000) % reel.loaded.chapter.seconds;
      took.push(passed);
    }
    if (!held) {
      const ease = Math.exp(-passed / 900);
      yaw *= ease;
      pitch *= ease;
    }
    draw(reel);
    if (took.length === SAMPLE) judge(took.sort((a, b) => a - b)[SAMPLE >> 1]);
    requestAnimationFrame(tick);
  }

  /** Fewer pixels for a machine that cannot keep up; the recording for one that cannot at all. */
  function judge(median: number): void {
    took = [];
    if (median < SLOW_MS) return;
    if (ratio > LEAST_RATIO) ratio = Math.max(LEAST_RATIO, ratio * 0.75);
    else if (median > HOPELESS_MS) giveUp();
  }

  function giveUp(): void {
    const reel = active;
    reels.forEach(unload);
    renderer?.dispose();
    renderer = undefined;
    canvas.remove();
    playing = false;
    if (reel) enter(reel);
  }
  canvas.addEventListener('webglcontextlost', giveUp, { once: true });

  function setPlaying(on: boolean): void {
    const reel = active;
    if (!reel) return;
    reel.showPlaying(on);
    if (reel.video) {
      if (on) reel.video.play().catch(() => { reel.showPlaying(false); });
      else reel.video.pause();
      return;
    }
    if (on === playing) return;
    playing = on;
    if (on) {
      last = performance.now();
      requestAnimationFrame(tick);
    }
  }

  function enter(reel: Reel): void {
    active = reel;
    const start = wanted ?? !less.matches;
    if (!start) {
      reel.showPlaying(false);
      return;
    }
    if (!renderer) {
      if (!reel.video) {
        const video = document.createElement('video');
        Object.assign(video, { muted: true, loop: true, playsInline: true, src: `./reels/${reel.id}.mp4` });
        video.addEventListener('timeupdate', () => { reel.caption(CUES[reel.id]?.filter((cue) => cue.at <= video.currentTime).at(-1)?.caption); });
        reel.video = video;
        reel.frame.append(video);
        reel.section.classList.add('recorded');
        reel.caption(CUES[reel.id]?.[0]?.caption);
      }
      setPlaying(true);
      return;
    }
    load(reel).then(({ chapter }) => {
      if (active !== reel) return;
      reel.t %= chapter.seconds;
      draw(reel);
      reel.frame.append(canvas);
      reel.section.classList.add('live');
      setPlaying(true);
      const next = reels[reels.indexOf(reel) + 1];
      reels.filter((each) => Math.abs(reels.indexOf(each) - reels.indexOf(reel)) > 1).forEach(unload);
      // The next one is made ready while this one plays, so scrolling on never shows a wait.
      if (next) setTimeout(() => { if (active === reel) load(next).catch(() => undefined); }, 4000);
    }, (problem: unknown) => {
      console.error(problem);
      if (active === reel) giveUp();
    });
  }

  function leave(reel: Reel): void {
    setPlaying(false);
    playing = false;
    if (!reel.video) reel.caption(undefined);
    reel.section.classList.remove('live');
    reel.t = 0;
    yaw = pitch = 0;
    active = undefined;
  }

  const seen = new Map<Element, number>();
  const watcher = new IntersectionObserver((entries) => {
    for (const entry of entries) seen.set(entry.target, entry.isIntersecting ? entry.intersectionRect.height / innerHeight : 0);
    const most = reels.reduce((a, b) => ((seen.get(b.section) ?? 0) > (seen.get(a.section) ?? 0) ? b : a));
    const now = (seen.get(most.section) ?? 0) >= SEEN ? most : undefined;
    if (now === active) return;
    if (active) leave(active);
    if (now) enter(now);
  }, { threshold: [0, 0.2, 0.4, 0.5, 0.6, 0.8, 1] });

  for (const reel of reels) {
    watcher.observe(reel.section);
    reel.button?.addEventListener('click', () => {
      const on = reel.button?.getAttribute('aria-pressed') !== 'true';
      wanted = on;
      if (active !== reel) {
        if (active) leave(active);
        enter(reel);
      } else if (on && !reel.loaded && !reel.video) enter(reel);
      else setPlaying(on);
    });
  }
  document.addEventListener('visibilitychange', () => {
    if (!active) return;
    const ready = !!active.video || active.section.classList.contains('live');
    setPlaying(!document.hidden && ready && (wanted ?? !less.matches));
  });

  canvas.addEventListener('pointerdown', (event) => {
    held = { x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!held) return;
    const limit = (value: number, most: number): number => Math.min(most, Math.max(-most, value));
    yaw = limit(yaw + ((event.clientX - held.x) / canvas.clientWidth) * TURN, FARTHEST_YAW);
    pitch = limit(pitch + ((event.clientY - held.y) / canvas.clientWidth) * TURN, FARTHEST_PITCH);
    held = { x: event.clientX, y: event.clientY };
    if (!playing && active) draw(active);
  });
  for (const name of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(name, () => { held = undefined; });
}
