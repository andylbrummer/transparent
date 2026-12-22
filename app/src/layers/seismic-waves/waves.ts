/**
 * Seismic wave playback: pick an earthquake and watch its waves cross the
 * planet under your feet, in compressed real time.
 *
 * The pieces: the baked rays and their arithmetic (data.ts), the meshes
 * (render.ts), the playback state (ui/timeline), the control (control.ts)
 * and its wording (readout.ts). This file joins them to the layer system.
 *
 * Playback runs on its own clock - seconds since the earthquake - and does
 * not touch the app clock. A guide sets it through setParams (the layer's
 * params, layer.ts), and so does the page's URL, read once, for
 * screenshots and links:
 *
 *   ?quake=tohoku2011   the earthquake, by key (events.ts: tohoku2011,
 *                       sumatra2004, valdivia1960, sanfrancisco1906,
 *                       turkiye2023, okhotsk2013, bolivia1994, chicxulub, latest)
 *   &t=600              seconds since the origin; given, playback starts paused there
 *   &speed=120          compression (30, 60, 120, 600)
 *   &shadows=0          leave the shadow-zone tints off
 *   &cutaway=1          open the cutaway (cutaway.ts)
 */

import * as THREE from 'three';
import { EARTH_RADIUS_M, type EventRecord } from '@transparent-earth/core';
import { GeoMarkers } from '../../render/geo-markers';
import { LABEL_KIND_ORDER, type LabelGroup } from '../../render/labels';
import { RENDER_ORDER } from '../../render/order';
import type { SurfacePosition } from '../../sensors';
import {
  DEFAULT_PLAYBACK,
  PLAYBACK_SPANS_S,
  PLAYBACK_SPEEDS,
  elapsedS,
  isPlaying,
  playbackSpeed,
  seekElapsed,
  selectEvent,
  setSpan,
  setSpeed,
  tickPlayback,
  togglePlayback,
  type PlaybackState,
} from '../../ui/timeline';
import { CACHE_KEY, REFRESH_INTERVAL_MS, browserIo, loadRecent } from '../quakes-recent/recent';
import type { NotableQuakeData } from '../quakes-notable/notable';
import type { LayerContext, LayerInstance, LayerParamValue, LayerParamValues } from '../types';
import { PlaybackControl, type PlaybackView } from './control';
import { CutawayView, keyMoments, paceAt, type Ak135Profile, type KeyMoments } from './cutaway';
import {
  angularDistanceDeg,
  arrivalsAt,
  nearestSliceIndex,
  parseWaveData,
  surfaceRings,
  surfaceWaveRingDeg,
  type Arrival,
  type WaveData,
  type WaveManifest,
  type WaveSlice,
} from './data';
import { IMPACT, LATEST_KEY, latestLargeEvent, originText, presetEvents, sizeText, type WaveEvent } from './events';
import { placeReadout } from './readout';
import { SIMULATED_QUAKES, SurfaceShaking, parseSurfaceSim, type SimManifest } from './surface-sim';
import { WAVE_COLORS, WaveRenderer, shadowEdges, sourceFrame } from './render';

/** An arrival counts as "passing here now" for this long on the wall clock. */
const PASSING_WALL_S = 4;
/** The readout's words are rebuilt this often, not every frame. */
const READOUT_INTERVAL_MS = 200;
/** The user has to move this far (degrees) before distances are worked out again. */
const MOVED_DEG = 0.01;

export interface UrlPlayback {
  readonly quake: string | null;
  readonly timeS: number | null;
  readonly speed: number | null;
  readonly shadows: boolean;
  readonly cutaway: boolean;
}

/** What the page URL asks of the playback; anything malformed is ignored. */
export function parseUrlPlayback(search: string): UrlPlayback {
  const params = new URLSearchParams(search);
  const number = (key: string): number | null => {
    const raw = params.get(key);
    if (raw === null || raw.trim() === '') return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  };
  const t = number('t');
  const speed = number('speed');
  return {
    quake: params.get('quake'),
    timeS: t !== null && t >= 0 ? t : null,
    speed: speed !== null && (PLAYBACK_SPEEDS as readonly number[]).includes(speed) ? speed : null,
    shadows: params.get('shadows') !== '0',
    cutaway: params.get('cutaway') === '1',
  };
}

/**
 * The URL's asks as settings (setParams), so a link and a guide set the playback one way. A time asks to look at that
 * instant, so it pauses there. An earthquake the URL names that is not in `keys` (the ones to hand) is ignored, as
 * anything malformed is; with none, `fallback` plays. ?quake=latest waits for the feed, so it is not one of these.
 */
export function urlParams(url: UrlPlayback, keys: readonly string[], fallback: string): LayerParamValues {
  const values: Record<string, LayerParamValue> = {
    quake: url.quake !== null && keys.includes(url.quake) ? url.quake : fallback,
    shadows: url.shadows,
  };
  if (url.speed !== null) values.speed = url.speed;
  if (url.cutaway) values.cutaway = true;
  if (url.timeS !== null) {
    values.t = url.timeS;
    values.playing = false;
  }
  return values;
}

/** The scrubber span that holds a time: the default if it fits, else the shortest that does. */
export function spanFor(timeS: number, current: number): number {
  if (timeS <= current) return current;
  return PLAYBACK_SPANS_S.find((span) => span >= timeS) ?? PLAYBACK_SPANS_S[PLAYBACK_SPANS_S.length - 1];
}

/** The latest feed answer another layer left in localStorage, if it is fresh enough to stand in for a fetch. */
function freshCachedFeed(): readonly EventRecord[] | null {
  try {
    const text = localStorage.getItem(CACHE_KEY);
    if (!text) return null;
    const entry = JSON.parse(text) as { generatedMs?: unknown; events?: unknown };
    if (typeof entry.generatedMs !== 'number' || !Array.isArray(entry.events)) return null;
    // Wall time: this decides whether to ask USGS again, it dates nothing.
    if (Date.now() - entry.generatedMs > REFRESH_INTERVAL_MS) return null;
    return entry.events as EventRecord[];
  } catch {
    return null;
  }
}

function unitAt(latDeg: number, lonDeg: number, target: THREE.Vector3): THREE.Vector3 {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  return target.set(Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat));
}

export async function createSeismicWavesLayer(context: LayerContext): Promise<LayerInstance> {
  const [manifest, binary, notable] = await Promise.all([
    context.fetchJson<WaveManifest>(context.assetUrl('geo/seismic-waves.json')),
    fetch(context.assetUrl('geo/seismic-waves.bin')).then((response) => {
      if (!response.ok) throw new Error(`seismic-waves.bin: HTTP ${response.status}`);
      return response.arrayBuffer();
    }),
    context.fetchJson<NotableQuakeData>(context.assetUrl('geo/quakes-notable.json')),
  ]);
  const data: WaveData = parseWaveData(manifest, binary);
  let events: WaveEvent[] = presetEvents(notable, manifest.deepEvents);
  if (events.length === 0) throw new Error('seismic waves: no earthquakes to play');
  events.push(IMPACT);

  const url = parseUrlPlayback(window.location.search);
  const renderer = new WaveRenderer(data);
  let shadows = true;
  renderer.setShadowsVisible(shadows);
  const motion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  // The simulated surface shaking of an earthquake that has one baked: loaded the first time it is chosen.
  let shaking: SurfaceShaking | null = null;
  let shakingLoading = false;
  const onMotion = (): void => {
    renderer.setReducedMotion(motion?.matches ?? false);
    shaking?.setReducedMotion(motion?.matches ?? false);
  };
  onMotion();
  motion?.addEventListener('change', onMotion);
  context.earthRoot.add(renderer.object);

  // The source and its antipode, over the fronts and the catalogue's dots.
  const markers = new GeoMarkers('seismic-wave-markers', context.skyUniforms.uPixelRatio, RENDER_ORDER.quakes + 0.1);
  context.earthRoot.add(markers.object);

  let state: PlaybackState = DEFAULT_PLAYBACK;
  let selected: WaveEvent = events[0];
  let visible = false;
  let disposed = false;
  let staticLabels: LabelGroup | null = null;
  let momentsFor: WaveSlice | null = null;
  let observer: SurfacePosition | null = context.getPosition();
  let hereDeg = 0;
  let hereArrivals: Arrival[] = [];
  let antipodeArrivals: Arrival[] = [];
  let lastReadoutMs = -Infinity;
  // The cutaway: its speeds are fetched the first time it is opened.
  let cutaway: CutawayView | null = null;
  let cutawayOpen = false;
  let cutawayLoading = false;
  let moments: KeyMoments | null = null;

  // Labels that ride the rings: one group each, so each can be hidden when its wave is not at the surface.
  const ringLabels = (
    [
      ['P', 'P wave', WAVE_COLORS.P],
      ['S', 'S wave', WAVE_COLORS.S],
      ['love', 'Love wave', WAVE_COLORS.love],
      ['rayleigh', 'Rayleigh wave', WAVE_COLORS.rayleigh],
    ] as const
  ).map(([id, text, color]) => {
    const position = new THREE.Vector3();
    const group = context.addLabels({
      rank: LABEL_KIND_ORDER.indexOf('quake') - 0.6,
      style: { fontPx: 11, color: `#${color.toString(16).padStart(6, '0')}`, bold: true, offsetYPx: -12 },
      frame: 'earth',
      labels: [{ text, priority: 0, position }],
    });
    group.setVisible(false);
    return { id, position, group };
  });
  const ringScratch = new Float32Array(16);
  const frame = { axis: new THREE.Vector3(0, 0, 1), e1: new THREE.Vector3(1, 0, 0) };

  const control = new PlaybackControl(context.renderer.domElement.parentElement ?? document.body, {
    onSelect: (key) => {
      const event = events.find((candidate) => candidate.key === key);
      if (event) choose(event, true, 0);
    },
    onToggle: () => {
      state = togglePlayback(state);
      refreshReadout(true);
    },
    onSeek: (seconds) => {
      state = seekElapsed(state, seconds);
      refreshReadout(true);
    },
    onSpeed: (compression) => {
      state = setSpeed(state, compression);
      refreshReadout(true);
    },
    onSpan: (spanS) => {
      state = setSpan(state, spanS);
      refreshReadout(true);
    },
    onCutaway: () => openCutaway(!cutawayOpen),
  });

  function openCutaway(open: boolean): void {
    cutawayOpen = open;
    cutaway?.setVisible(open);
    refreshReadout(true);
    if (!open || cutaway || cutawayLoading) return;
    cutawayLoading = true;
    context
      .fetchJson<Ak135Profile>(context.assetUrl('geo/ak135-profile.json'))
      .then((profile) => {
        if (disposed) return;
        cutaway = new CutawayView(control.root, data, profile);
        cutaway.setVisible(cutawayOpen);
      })
      .catch((error: unknown) => {
        // The waves still play: the button goes back up, and pressing it tries again.
        console.error('seismic waves: no cutaway:', error);
        cutawayOpen = false;
        refreshReadout(true);
      })
      .finally(() => {
        cutawayLoading = false;
      });
  }

  /** A point on the surface `deg` from the epicentre, along the great circle towards the observer. */
  const towardsObserver = (deg: number, target: THREE.Vector3): THREE.Vector3 => {
    const rad = (deg * Math.PI) / 180;
    return target
      .copy(frame.axis)
      .multiplyScalar(Math.cos(rad))
      .addScaledVector(frame.e1, Math.sin(rad))
      .multiplyScalar(EARTH_RADIUS_M);
  };

  /** Everything that depends on the earthquake and on where the user stands. */
  function place(): void {
    const slice = data.slices[nearestSliceIndex(data, selected.depthKm)];
    if (slice !== momentsFor) {
      momentsFor = slice;
      moments = keyMoments(data, slice);
    }
    const towards = observer ? unitAt(observer.lat, observer.lon, new THREE.Vector3()) : null;
    renderer.setSource(selected.lat, selected.lon, slice, towards);
    const source = sourceFrame(selected.lat, selected.lon, towards);
    frame.axis.copy(source.axis);
    frame.e1.copy(source.e1);

    hereDeg = observer ? angularDistanceDeg(selected.lat, selected.lon, observer.lat, observer.lon) : 0;
    hereArrivals = observer ? arrivalsAt(data, selected.depthKm, hereDeg) : [];
    antipodeArrivals = arrivalsAt(data, selected.depthKm, 180);

    const antipodeLon = selected.lon > 0 ? selected.lon - 180 : selected.lon + 180;
    markers.setMarkers([
      { lon: selected.lon, lat: selected.lat, altitudeM: -selected.depthKm * 1000, shape: 'star', color: 0xffffff, sizePx: 18 },
      { lon: antipodeLon, lat: -selected.lat, shape: 'ring', color: 0xffffff, sizePx: 16 },
    ]);

    const edges = shadowEdges(data, slice);
    staticLabels?.remove();
    staticLabels = context.addLabels({
      rank: LABEL_KIND_ORDER.indexOf('quake') - 0.7,
      style: { fontPx: 11, color: '#ffffff', bold: true, offsetYPx: 16 },
      frame: 'earth',
      labels: [
        {
          text: selected.size ? `${selected.name} · ${selected.size}` : `${sizeText(selected)} ${selected.name} · ${Math.round(Math.max(0, selected.depthKm))} km`,
          priority: 0,
          position: new THREE.Vector3().copy(frame.axis).multiplyScalar(EARTH_RADIUS_M - Math.max(0, selected.depthKm) * 1000),
        },
        { text: 'antipode', priority: 1, position: new THREE.Vector3().copy(frame.axis).multiplyScalar(-EARTH_RADIUS_M) },
        ...(shadows
          ? [
              {
                text: `P shadow ${Math.round(edges.pEndDeg)}°–${Math.round(edges.pkpCausticDeg)}°`,
                priority: 2,
                position: towardsObserver((edges.pEndDeg + edges.pkpCausticDeg) / 2, new THREE.Vector3()),
              },
              {
                text: `S shadow beyond ${Math.round(edges.sEndDeg)}°`,
                priority: 3,
                position: towardsObserver(Math.min(175, edges.pkpCausticDeg + 14), new THREE.Vector3()),
              },
            ]
          : []),
      ],
    });
    staticLabels.setVisible(visible);
    followSimulation();
  }

  /** Shows the simulated shaking when the earthquake chosen has one, fetching it the first time. */
  function followSimulation(): void {
    const simulated = SIMULATED_QUAKES.includes(selected.key);
    if (shaking) shaking.mesh.visible = shaking.sim.manifest.key === selected.key;
    const showing = shaking?.mesh.visible ?? false;
    context.setStatus(showing ? `${manifest.model} model · surface shaking simulated` : `${manifest.model} model`, 'info');
    if (!simulated || shaking || shakingLoading) return;
    shakingLoading = true;
    const key = selected.key;
    void Promise.all([
      context.fetchJson<SimManifest>(context.assetUrl(`geo/quake-sim/${key}.json`)),
      fetch(context.assetUrl(`geo/quake-sim/${key}.bin`)).then((response) => {
        if (!response.ok) throw new Error(`quake-sim/${key}.bin: HTTP ${response.status}`);
        return response.arrayBuffer();
      }),
    ])
      .then(([simManifest, buffer]) => {
        if (disposed) return;
        // Over the fronts, under the rings: a front's ring lies on the ground it sets moving.
        shaking = new SurfaceShaking(parseSurfaceSim(simManifest, buffer), RENDER_ORDER.interior + 0.65);
        shaking.setReducedMotion(motion?.matches ?? false);
        shaking.setTime(elapsedS(state));
        renderer.object.add(shaking.mesh);
        followSimulation();
      })
      .catch((error: unknown) => {
        // The rays still play: the shaking is extra.
        console.warn('seismic waves: no simulated shaking:', error);
      });
  }

  function choose(event: WaveEvent, play: boolean, atS: number): void {
    selected = event;
    state = selectEvent(state, event, play);
    if (atS > 0) state = seekElapsed(setSpan(state, spanFor(atS, state.spanS)), atS);
    control.setEvents(events, selected.key);
    place();
    refreshReadout(true);
  }

  /**
   * The layer's settings (layer.ts SEISMIC_WAVE_PARAMS), checked already. A setting left out stays as it is, but
   * choosing an earthquake goes back to its origin and plays, as the picker does, unless `t` or `playing` says
   * otherwise. An earthquake the data lack throws: the guide that asked for it has to say so.
   */
  function setParams(values: LayerParamValues): void {
    const t = typeof values.t === 'number' ? values.t : null;
    const playing = typeof values.playing === 'boolean' ? values.playing : null;
    let replace = false;
    if (typeof values.shadows === 'boolean' && values.shadows !== shadows) {
      shadows = values.shadows;
      renderer.setShadowsVisible(shadows);
      replace = true;
    }
    if (typeof values.cutaway === 'boolean' && values.cutaway !== cutawayOpen) openCutaway(values.cutaway);
    if (typeof values.speed === 'number') state = setSpeed(state, values.speed);
    if (typeof values.quake === 'string') {
      const event = events.find((candidate) => candidate.key === values.quake);
      if (!event) throw new Error(`seismic waves: no earthquake ${values.quake} in the data`);
      // A time asks to look at that instant: paused there, unless playing is asked for too.
      choose(event, playing ?? t === null, t ?? 0);
      return;
    }
    // The shadow labels are placed with the rest.
    if (replace) place();
    if (t !== null) state = seekElapsed(setSpan(state, spanFor(t, state.spanS)), t);
    if (playing !== null && playing !== isPlaying(state)) state = togglePlayback(state);
    refreshReadout(true);
  }

  function refreshReadout(force: boolean): void {
    const nowMs = performance.now();
    if (!force && nowMs - lastReadoutMs < READOUT_INTERVAL_MS) return;
    lastReadoutMs = nowMs;
    const t = elapsedS(state);
    const passingS = PASSING_WALL_S * playbackSpeed(state);
    const here = placeReadout(hereArrivals, t, 'you', passingS);
    const antipode = placeReadout(antipodeArrivals, t, 'the antipode', passingS);
    const view: PlaybackView = {
      playing: isPlaying(state),
      elapsedS: t,
      spanS: state.spanS,
      speed: playbackSpeed(state),
      origin: selected.when
        ? `${sizeText(selected)} · ${selected.when}`
        : `${sizeText(selected)} · ${Math.round(Math.max(0, selected.depthKm))} km deep · ${originText(selected.time)}`,
      hereTitle: observer ? `Here, ${hereDeg.toFixed(1)}° away` : 'Here',
      hereNext: observer ? here.next : 'waiting for your location',
      hereTimetable: observer ? here.timetable : '',
      antipodeNext: antipode.next,
      antipodeTimetable: antipode.timetable,
      felt: here.passing ?? '',
      cutaway: cutawayOpen,
    };
    control.update(view);
  }

  /** Put each ring's label on its ring, on the side of the epicentre the observer is on. */
  function placeRingLabels(t: number): void {
    const slice = renderer.getSlice();
    for (const label of ringLabels) {
      let deg = -1;
      if (label.id === 'P' || label.id === 'S') {
        // The outermost ring of the family: the one still spreading.
        const count = surfaceRings(data, slice, label.id, t, ringScratch);
        for (let i = 0; i < count; i++) deg = Math.max(deg, ringScratch[i]);
      } else if (t > 0) {
        const wave = manifest.surfaceWaves.find((candidate) => candidate.id === label.id);
        if (wave) deg = surfaceWaveRingDeg(data, wave, t);
      }
      const shown = visible && deg > 1 && deg < 179;
      label.group.setVisible(shown);
      if (shown) towardsObserver(deg, label.position);
    }
  }

  // The URL is one caller of setParams; a guide's cue is another, after it.
  setParams(urlParams(url, events.map((event) => event.key), events[0].key));

  // The live entry arrives when the feed does; the presets do not wait for it.
  void (async () => {
    try {
      const feed = freshCachedFeed() ?? (await loadRecent(browserIo(context))).events;
      const latest = latestLargeEvent(feed, context.now().getTime());
      if (disposed || !latest) return;
      events = [...events, latest];
      control.setEvents(events, selected.key);
      if (url.quake === LATEST_KEY) choose(latest, url.timeS === null, url.timeS ?? 0);
    } catch (error) {
      console.error('seismic waves: no live earthquakes', error);
    }
  })();

  return {
    setParams,
    setVisible(next) {
      visible = next;
      renderer.object.visible = next;
      markers.object.visible = next;
      staticLabels?.setVisible(next);
      control.setVisible(next);
      if (!next) for (const label of ringLabels) label.group.setVisible(false);
    },
    update(frameState) {
      const position = frameState.position;
      if (!observer || Math.abs(position.lat - observer.lat) > MOVED_DEG || Math.abs(position.lon - observer.lon) > MOVED_DEG) {
        observer = position;
        place();
      }
      // With the cutaway open, slower as a front reaches each boundary, so the change of speed can be watched.
      const pace = cutaway && cutawayOpen && moments ? paceAt(elapsedS(state), moments) : 1;
      state = tickPlayback(state, frameState.deltaMs * pace);
      const t = elapsedS(state);
      if (cutaway && moments) cutaway.draw(renderer.getSlice(), t, moments);
      renderer.setTime(t);
      shaking?.setTime(t);
      placeRingLabels(t);
      refreshReadout(false);
    },
    dispose() {
      disposed = true;
      motion?.removeEventListener('change', onMotion);
      staticLabels?.remove();
      for (const label of ringLabels) label.group.remove();
      markers.dispose();
      shaking?.dispose();
      renderer.dispose();
      cutaway?.dispose();
      control.dispose();
    },
  };
}
