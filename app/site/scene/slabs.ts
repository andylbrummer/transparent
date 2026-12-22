/** A mountain over a plate that is going down under it: Fuji and Everest, flown the way Los Angeles is, with no waves. */

import * as THREE from 'three';
import { aim, pinned, type Chapter } from './chapter';
import { placeAt, valueAt, type Flight } from './flight';
import { PlaceView, STILL } from './land';
import { fetchPlace, landAt } from './pack';
import { Glow } from './post';

const FADE_S = 1.2;

export function slabChapter(flight: Flight): Chapter {
  return {
    id: flight.id,
    seconds: flight.seconds,
    poster: flight.poster,
    async load(renderer, base) {
      const data = await fetchPlace(`${base}${flight.id}.bin`);
      const look = { deepKm: flight.deepKm, bright: flight.bright, sheetTop: 0xff8a3c, sheetDeep: 0x4a5fe0, sheetEveryKm: flight.deepKm > 100 ? 10 : 5 };
      const place = new PlaceView(data, look, STILL, matchMedia('(pointer: coarse)').matches ? 2 : 1);
      const glow = new Glow(renderer);
      const camera = new THREE.PerspectiveCamera(46, 1, 0.05, 1200);
      const size = new THREE.Vector2();
      return {
        draw(t, view) {
          const eye = placeAt(flight.keys, t, 'eye');
          camera.fov = valueAt(flight.lens, t) * (view.aspect < 1 ? 1.4 : 1);
          aim(camera, eye, placeAt(flight.keys, t, 'look'), view);
          renderer.getDrawingBufferSize(size);
          const under = eye[1] < landAt(data, eye[0], eye[2]);
          const dark = Math.max(0, 1 - t / FADE_S, 1 - (flight.seconds - t) / FADE_S);
          glow.render(0.7, dark, () => { place.draw(renderer, camera, { glass: valueAt(flight.glass, t), year: valueAt(flight.year, t), flash: 0.5, under }, size.y); });
          return { km: eye[1], labels: pinned(flight.labels, t, camera), caption: under ? 'under' : 'over' };
        },
        dispose() {
          place.dispose();
          glow.dispose();
        },
      };
    },
  };
}
