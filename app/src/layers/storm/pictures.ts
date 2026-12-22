/**
 * The Sun as it was on 9 May 2024, at its true size on the sky where the Sun is: the flare in every light SDO saw it
 * in, and the cloud it threw out as SOHO's coronagraph saw it.
 */

import * as THREE from 'three';
import { formatImageDate, formatImageTime, PRODUCTS, type ProductGeometry } from '../sun/products';
import { SUN_RENDER_ORDER, SunClock } from '../sun/sun';
import { SunImageQuad } from '../sun/sun-image';
import type { LayerContext, LayerInstance } from '../types';
import { StormChoice } from './control';
import { AIA_GEOMETRY, CLOUD_KEYS, HMI_GEOMETRY, STORM_FOLDER, SUN_PICTURES, SUN_PICTURE_KEYS, sunGeometry, sunPictureFile, type StormData, type SunPicture } from './data';

/** Out from the occulter's edge: C2, which fills the middle of the live corona, is not used here. */
const CLOUD_GEOMETRY: ProductGeometry = { ...PRODUCTS['lasco-c3'], innerRadii: 4.6, tone: 'emission' };

interface PictureSpec<K extends string> {
  readonly name: string;
  readonly param: string;
  readonly first: K;
  readonly choices: readonly (readonly [K, string])[];
  readonly quads: readonly SunImageQuad[];
  /** Which of `quads` a picture is shown on. */
  quadOf(key: K): number;
  picture(key: K): { readonly file: string; readonly time: string };
}

function pictureLayer<K extends string>(context: LayerContext, spec: PictureSpec<K>): LayerInstance {
  const clock = new SunClock();
  const loader = new THREE.TextureLoader();
  let visible = false;
  let wanted = spec.first;
  /** The quad with the picture on it, or -1 until the first has come. */
  let shownOn = -1;
  const control = new StormChoice(context.renderer.domElement.parentElement ?? document.body, spec.name, spec.choices, show);
  for (const quad of spec.quads) context.skyRoot.add(quad.object);

  function apply(): void {
    spec.quads.forEach((quad, i) => {
      quad.object.visible = visible && i === shownOn;
    });
  }
  function show(key: K): void {
    wanted = key;
    control.update(key);
    const { file, time } = spec.picture(key);
    loader.load(
      context.assetUrl(STORM_FOLDER + file),
      (texture) => {
        // A slower picture asked for earlier does not replace a later one.
        if (wanted !== key) {
          texture.dispose();
          return;
        }
        shownOn = spec.quadOf(key);
        spec.quads[shownOn].setTexture(texture);
        apply();
        const ms = Date.parse(time);
        context.setStatus(`${formatImageDate(ms)}, ${formatImageTime(ms).replace(/^\d+ \w+ /, '')}`, 'info');
      },
      undefined,
      () => {
        if (wanted === key) context.setStatus('picture not loaded', 'error');
      },
    );
  }
  show(spec.first);

  return {
    setParams(values) {
      const key = values[spec.param];
      if (typeof key === 'string') show(key as K);
    },
    setVisible(next) {
      visible = next;
      apply();
      control.setVisible(next);
    },
    update(frame) {
      clock.update(frame.date, (sun) => {
        for (const quad of spec.quads) quad.place(sun);
      });
    },
    dispose() {
      control.dispose();
      for (const quad of spec.quads) quad.dispose();
    },
  };
}

const loadStorm = (context: LayerContext): Promise<StormData> => context.fetchJson<StormData>(context.assetUrl(`${STORM_FOLDER}storm.json`));

export async function createStormSunLayer(context: LayerContext): Promise<LayerInstance> {
  const data = await loadStorm(context);
  const quad = (name: string, geometry: ProductGeometry, gain: number): SunImageQuad =>
    new SunImageQuad(geometry, context.skyUniforms, { name, renderOrder: SUN_RENDER_ORDER.euv, gain });
  return pictureLayer<SunPicture>(context, {
    name: 'The Sun in',
    param: 'picture',
    first: 'flare-0916',
    choices: SUN_PICTURE_KEYS.map((key) => [key, SUN_PICTURES[key]] as const),
    quads: [quad('storm-sun-atmosphere', AIA_GEOMETRY, 1), quad('storm-sun-surface', HMI_GEOMETRY, 1.15)],
    quadOf: (key) => (sunGeometry(key) === AIA_GEOMETRY ? 0 : 1),
    picture: (key) => sunPictureFile(data, key),
  });
}

export async function createStormCloudLayer(context: LayerContext): Promise<LayerInstance> {
  const data = await loadStorm(context);
  const frames = new Map(data.cloud.map((frame) => [frame.key, frame]));
  return pictureLayer<(typeof CLOUD_KEYS)[number]>(context, {
    name: 'The cloud at',
    param: 'frame',
    first: '1118',
    choices: CLOUD_KEYS.map((key) => [key, `${key.slice(0, 2)}:${key.slice(2)} UT, 9 May 2024`] as const),
    quads: [new SunImageQuad(CLOUD_GEOMETRY, context.skyUniforms, { name: 'storm-cloud', renderOrder: SUN_RENDER_ORDER.corona, tint: 0xffd2a0 })],
    quadOf: () => 0,
    picture: (key) => frames.get(key)!,
  });
}
