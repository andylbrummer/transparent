/**
 * Los Angeles: in over the city at dusk, through the San Gabriel Mountains as they turn to glass, and down among the faults
 * and 45 years of earthquakes, where the Northridge earthquake of 1994 goes off. Its wave is simulated as it is watched: a
 * sphere growing through the rock, and a ring where that cuts the surface.
 */

import * as THREE from 'three';
import { aim, pinned, type Chapter, type ChapterScene } from '../chapter';
import { FLIGHTS, placeAt, valueAt } from '../flight';
import { PlaceView } from '../land';
import { fetchPlace, landAt } from '../pack';
import { Glow } from '../post';
import { Shells } from './shells';
import { WAVE_GLSL, WaveField } from './wave';

const flight = FLIGHTS[0];
const FADE_S = 1.2;

async function load(renderer: THREE.WebGLRenderer, base: string): Promise<ChapterScene> {
  const data = await fetchPlace(`${base}los-angeles.bin`);
  const shocks = flight.shocks ?? [];
  const field = new WaveField(renderer, shocks, flight.waveRate ?? 1);
  const place = new PlaceView(
    data,
    { deepKm: flight.deepKm, bright: flight.bright, sheetTop: 0xd06a3c, sheetDeep: 0x2f4fb0, sheetEveryKm: 2 },
    { glsl: WAVE_GLSL, uniforms: field.uniforms },
    matchMedia('(pointer: coarse)').matches ? 2 : 1,
  );
  const shells = new Shells(renderer, field.uniforms);
  const glow = new Glow(renderer);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 900);
  const size = new THREE.Vector2();
  return {
    draw(t, view) {
      const eye = placeAt(flight.keys, t, 'eye');
      // A tall screen sees less to the sides: it is given a wider look.
      camera.fov = valueAt(flight.lens, t) * (view.aspect < 1 ? 1.4 : 1);
      aim(camera, eye, placeAt(flight.keys, t, 'look'), view);
      field.update(t);
      renderer.getDrawingBufferSize(size);
      const target = renderer.getRenderTarget();
      if (target) size.set(target.width, target.height);
      const under = eye[1] < landAt(data, eye[0], eye[2]);
      const dark = Math.max(0, 1 - t / FADE_S, 1 - (flight.seconds - t) / FADE_S);
      const struck = t >= shocks[0].at;
      if (struck) shells.gather(camera, (t - shocks[0].at) * (flight.waveRate ?? 1), size);
      glow.render(0.7, dark, () => {
        place.draw(renderer, camera, { glass: valueAt(flight.glass, t), year: valueAt(flight.year, t), flash: t > shocks[0].at ? 0.12 : 1, under }, size.y);
        if (struck) shells.over();
      });
      return { km: eye[1], labels: pinned(flight.labels, t, camera), caption: t < 9 ? 'over' : t < shocks[0].at ? 'under' : t < 25 ? 'wave' : 'rings' };
    },
    dispose() {
      field.dispose();
      shells.dispose();
      place.dispose();
      glow.dispose();
    },
  };
}

export const chapter: Chapter = { id: flight.id, seconds: flight.seconds, poster: flight.poster, load };
