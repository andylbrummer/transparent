/**
 * Los Angeles: in over the city at dusk, through the San Gabriel Mountains as they turn to glass, and down among the faults
 * and 45 years of earthquakes, each appearing in its turn. The clock slows for the Northridge earthquake of 1994, and the day
 * after it is played at two hours a second: its aftershocks come when they came, and fill in the fault that broke.
 */

import * as THREE from 'three';
import { aim, pinned, type Chapter, type ChapterScene } from '../chapter';
import { FLIGHTS, NORTHRIDGE_S, dayAt, placeAt, valueAt } from '../flight';
import { PlaceView } from '../land';
import { fetchPlace, landAt } from '../pack';
import { Glow } from '../post';

const flight = FLIGHTS[0];
const FADE_S = 1.2;
/** When the clock has left the first day behind, and months go by too fast for hours to be read. */
const DAY_OVER_S = 29.5;

const toTheMinute = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const toTheDay = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: 'short', day: 'numeric' });
const toTheYear = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric' });

/** The local date the earthquakes have got to, as finely as it can be read at the speed it runs. */
export function dateAt(t: number): string | undefined {
  if (t < flight.clock[0][0]) return undefined;
  const format = t >= 15.5 && t < DAY_OVER_S ? toTheMinute : t >= DAY_OVER_S && t < 36 ? toTheDay : toTheYear;
  return format.format(dayAt(flight.clock, t) * 86_400_000);
}

async function load(renderer: THREE.WebGLRenderer, base: string): Promise<ChapterScene> {
  const data = await fetchPlace(`${base}los-angeles.bin`);
  const place = new PlaceView(
    data,
    { deepKm: flight.deepKm, bright: flight.bright, sheetTop: 0xd06a3c, sheetDeep: 0x2f4fb0, sheetEveryKm: 2, clock: flight.clock, fade: flight.fade, leads: true },
    matchMedia('(pointer: coarse)').matches ? 2 : 1,
  );
  const glow = new Glow(renderer);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 900);
  const size = new THREE.Vector2();
  return {
    draw(t, view) {
      const eye = placeAt(flight.keys, t, 'eye');
      // A tall screen sees less to the sides: it is given a wider look.
      camera.fov = valueAt(flight.lens, t) * (view.aspect < 1 ? 1.4 : 1);
      aim(camera, eye, placeAt(flight.keys, t, 'look'), view);
      renderer.getDrawingBufferSize(size);
      const under = eye[1] < landAt(data, eye[0], eye[2]);
      const dark = Math.max(0, 1 - t / FADE_S, 1 - (flight.seconds - t) / FADE_S);
      // Years at a time, thousands come at once: each is then given less of a flash.
      const flash = valueAt([[15.5, 0.5], [16, 1], [DAY_OVER_S, 1], [31, 0.6], [36, 0.6], [37, 0.25]], t);
      glow.render(0.7, dark, () => { place.draw(renderer, camera, { glass: valueAt(flight.glass, t), t, flash, under }, size.y); });
      const caption = t < 9 ? 'over' : t < NORTHRIDGE_S - 1 ? 'under' : t < 25 ? 'northridge' : t < 36 ? 'aftershocks' : 'since';
      return { km: eye[1], date: dateAt(t), labels: pinned(flight.labels, t, camera), caption };
    },
    dispose() {
      place.dispose();
      glow.dispose();
    },
  };
}

export const chapter: Chapter = { id: flight.id, seconds: flight.seconds, poster: flight.poster, load };
