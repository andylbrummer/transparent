/**
 * The sky, from Orion over Fuji into the Orion Nebula, along the Milky Way in one kind of light after another, and out to
 * the microwave background. What each picture is and where it comes from: docs/data-sources/landing-sky.md.
 */

import * as THREE from 'three';
import { starRgb } from '../../../src/render/star-color';
import type { Chapter, ChapterFrame, ChapterScene, ChapterView, PinnedLabel } from '../chapter';
import { valueAt, type Track, type Vec3 } from '../flight';
import { Glow } from '../post';
import {
  BACKGROUND_K,
  DIPOLE,
  DIPOLE_UK,
  SECONDS,
  backgroundAt,
  captionAt,
  fromIcrs,
  horizon,
  lightAt,
  lonLat,
  lookAt,
  pinned,
  shownFrom,
  siderealAt,
  tangent,
  turnBy,
  widthAt,
  type Light,
} from './path';
import { FULL_SCREEN, GROUND, LINES_FRAGMENT, LINES_VERTEX, SKY, STARS_FRAGMENT, STARS_VERTEX } from './shaders';

type Column = readonly [offset: number, count: number];
interface Manifest {
  readonly temperatures: { readonly planckFull: number; readonly microwaveSoft: number; readonly microwaveFull: number };
  readonly pictures: Record<string, { readonly ra: number; readonly dec: number; readonly width: number; readonly height: number; readonly turn?: number }>;
  readonly layout: Record<'starRa' | 'starDec' | 'starMag' | 'starBv' | 'lineRa' | 'lineDec' | 'skyline', Column>;
  readonly orionLines: number;
  readonly ground: { readonly lat: number; readonly low: number; readonly high: number };
}

/** Each map's width, and how bright it is drawn. */
const LIGHT: Readonly<Record<Light, { width: number; gain: number }>> = {
  visible: { width: 2048, gain: 1.05 },
  radio: { width: 1024, gain: 1.5 },
  hydrogen: { width: 2048, gain: 1 },
  dust: { width: 2048, gain: 1.2 },
  'near-infrared': { width: 1024, gain: 1.4 },
  'x-ray': { width: 1024, gain: 0.8 },
  gamma: { width: 1024, gain: 1.15 },
};
/** From the widest to the closest, and between which widths of the view, degrees, each comes in. */
const PICTURES = [
  { id: 'orion-wide', from: 60, to: 35 },
  { id: 'orion-sword', from: 24, to: 11 },
  { id: 'orion-nebula', from: 8, to: 3.6 },
  { id: 'orion-heart', from: 1.5, to: 0.65 },
] as const;

const LABELS: readonly { readonly id: string; readonly at: Vec3; readonly from: number; readonly to: number }[] = [
  { id: 'betelgeuse', at: fromIcrs(88.793, 7.407), from: 4, to: 10.5 },
  { id: 'rigel', at: fromIcrs(78.634, -8.202), from: 4, to: 10.5 },
  { id: 'orions-belt', at: fromIcrs(84.053, -1.202), from: 6, to: 11.5 },
  { id: 'orion-nebula', at: fromIcrs(83.82, -5.39), from: 9.5, to: 14.5 },
  { id: 'trapezium', at: fromIcrs(83.8186, -5.3897), from: 18, to: 22.3 },
  { id: 'orion', at: fromIcrs(83.6, 0.5), from: 26, to: 27.4 },
  { id: 'large-magellanic-cloud', at: lonLat(280.47, -32.89), from: 30.6, to: 37.5 },
  { id: 'vela-remnant', at: lonLat(263.55, -2.79), from: 29, to: 33 },
  { id: 'galactic-centre', at: lonLat(0, 0), from: 37.8, to: 43.8 },
  { id: 'dipole-toward', at: DIPOLE, from: 47.6, to: 50.8 },
  { id: 'dipole-away', at: lonLat(84.021, -48.253), from: 47.6, to: 50.8 },
];
const LINE_STRENGTH: Track = [[3, 0], [4, 0.42], [8.5, 0.42], [11, 0], [25.6, 0], [26.4, 0.4], [27, 0.4], [28, 0]];
const OTHER_LINES: Track = [[5, 0], [7, 0.075], [9, 0.075], [10.5, 0]];
/** The faint light of the sky's own maps, held back while the eye is on the stars, as an eye would have it. */
const FAINT: Track = [[0, 0.3], [8, 0.42], [12, 0.6], [22, 0.7], [27, 1]];
const DARK: Track = [[0, 1], [1.4, 0]];

const logBetween = (value: number, from: number, to: number): number => {
  const u = Math.min(1, Math.max(0, Math.log(value / from) / Math.log(to / from)));
  return u * u * (3 - 2 * u);
};

async function texture(url: string, make: (t: THREE.Texture) => void = () => undefined): Promise<THREE.Texture> {
  const loaded = await new THREE.TextureLoader().loadAsync(url);
  loaded.generateMipmaps = true;
  loaded.minFilter = THREE.LinearMipmapLinearFilter;
  make(loaded);
  return loaded;
}

async function fetched(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response;
}

class Sky implements ChapterScene {
  private readonly glow: Glow;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly size = new THREE.Vector2();
  /** The eye and the sweep, shared by every material. */
  private readonly eye = {
    uAhead: { value: new THREE.Vector3() },
    uRight: { value: new THREE.Vector3() },
    uUp: { value: new THREE.Vector3() },
    uHalf: { value: 1 },
    uAspect: { value: 1 },
    uSwept: { value: 1 },
    uZenith: { value: new THREE.Vector3() },
    uAir: { value: 1 },
    /** One pixel in the middle of the picture, radians; the picture's height in pixels; and how large to draw points. */
    uPixel: { value: 0.001 },
    uPixels: { value: 700 },
    uScale: { value: 1 },
  };
  private readonly sky: THREE.ShaderMaterial;
  private readonly stars: THREE.ShaderMaterial;
  private readonly lines: THREE.ShaderMaterial;
  private readonly ground: THREE.ShaderMaterial;
  private readonly land: THREE.Mesh;
  private readonly geometries: THREE.BufferGeometry[] = [];

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly about: Manifest,
    data: ArrayBuffer,
    private readonly textures: Readonly<Record<string, THREE.Texture>>,
  ) {
    this.glow = new Glow(renderer);
    const { temperatures: { planckFull, microwaveSoft, microwaveFull }, layout } = about;
    const places = PICTURES.map(({ id }) => about.pictures[id]);
    const frames = places.map((p) => tangent(p.ra, p.dec, p.turn));
    const vector = (v: Vec3): THREE.Vector3 => new THREE.Vector3(...v);
    const flat = { depthTest: false, depthWrite: false, toneMapped: false } as const;
    this.sky = new THREE.ShaderMaterial({
      ...flat,
      vertexShader: FULL_SCREEN,
      fragmentShader: SKY,
      defines: {
        PLANCK_FULL: planckFull.toFixed(1),
        MICROWAVE_SOFT: microwaveSoft.toFixed(1),
        MICROWAVE_FULL: microwaveFull.toFixed(1),
        DIPOLE_UK: DIPOLE_UK.toFixed(2),
        BACKGROUND_K: BACKGROUND_K.toFixed(4),
      },
      uniforms: {
        ...this.eye,
        uUnder: { value: null },
        uOver: { value: null },
        uGains: { value: new THREE.Vector2(1, 1) },
        uWidths: { value: new THREE.Vector2(1, 1) },
        uPictures: { value: PICTURES.map(({ id }) => textures[id]) },
        uCentre: { value: frames.map((f) => vector(f.at)) },
        uEast: { value: frames.map((f) => vector(f.east)) },
        uNorth: { value: frames.map((f) => vector(f.north)) },
        uSize: { value: places.map((p) => new THREE.Vector2(p.width, p.height).multiplyScalar(Math.PI / 180)) },
        uShown: { value: new THREE.Vector4() },
        uPlanck: { value: textures.planck },
        uMicrowave: { value: textures.microwave },
        uDipole: { value: vector(DIPOLE) },
        uBackground: { value: new THREE.Vector4() },
      },
    });
    const screen = this.keep(new THREE.PlaneGeometry(2, 2));
    this.add(new THREE.Mesh(screen, this.sky), 0);

    const [ra, dec, mag, bv] = [
      new Uint16Array(data, ...layout.starRa),
      new Int16Array(data, ...layout.starDec),
      new Int16Array(data, ...layout.starMag),
      new Int8Array(data, ...layout.starBv),
    ];
    const direction = (a: number, d: number): Vec3 => fromIcrs((a * 360) / 65536, (d * 90) / 32767);
    const points = this.keep(new THREE.BufferGeometry());
    points.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(Array.from(ra, (a, i) => direction(a, dec[i])).flat()), 3));
    points.setAttribute('tint', new THREE.BufferAttribute(Float32Array.from(Array.from(bv, (b) => starRgb(b / 50, 0.95).map((c) => c ** 2.2)).flat()), 3));
    points.setAttribute('magnitude', new THREE.BufferAttribute(Float32Array.from(mag, (m) => m / 100), 1));
    this.stars = new THREE.ShaderMaterial({
      ...flat,
      vertexShader: STARS_VERTEX,
      fragmentShader: STARS_FRAGMENT,
      uniforms: { ...this.eye, uStars: { value: new THREE.Vector2(1, 1) }, uDepth: { value: 3 } },
      blending: THREE.AdditiveBlending,
      transparent: true,
    });
    this.add(new THREE.Points(points, this.stars), 1);

    const ends = Array.from(new Uint16Array(data, ...layout.lineRa), (a, i) => direction(a, new Int16Array(data, ...layout.lineDec)[i]));
    const ribbons = this.keep(new THREE.InstancedBufferGeometry());
    ribbons.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
    ribbons.setIndex([0, 1, 2, 0, 2, 3]);
    const count = ends.length / 2;
    const side = (k: number): THREE.InstancedBufferAttribute =>
      new THREE.InstancedBufferAttribute(Float32Array.from(ends.filter((_, i) => i % 2 === k).flat()), 3);
    ribbons.setAttribute('from', side(0));
    ribbons.setAttribute('to', side(1));
    ribbons.setAttribute('which', new THREE.InstancedBufferAttribute(
      Float32Array.from({ length: 2 * count }, (_, i) => (i % 2 === 0 ? Number(i / 2 < about.orionLines) : Math.min(1, (i - 1) / 2 / about.orionLines))), 2));
    ribbons.instanceCount = count;
    this.lines = new THREE.ShaderMaterial({
      ...flat,
      vertexShader: LINES_VERTEX,
      fragmentShader: LINES_FRAGMENT,
      uniforms: { ...this.eye, uStrength: { value: new THREE.Vector2() }, uDrawn: { value: 0 } },
      blending: THREE.AdditiveBlending,
      transparent: true,
      side: THREE.DoubleSide,
    });
    this.add(new THREE.Mesh(ribbons, this.lines), 2);

    this.ground = new THREE.ShaderMaterial({
      ...flat,
      vertexShader: FULL_SCREEN,
      fragmentShader: GROUND,
      uniforms: {
        ...this.eye,
        uEastward: { value: new THREE.Vector3() },
        uNorthward: { value: new THREE.Vector3() },
        uSkyline: { value: textures.skyline },
        uLand: { value: textures.ground },
        uLandSpan: { value: new THREE.Vector2(about.ground.low, about.ground.high) },
      },
      transparent: true,
    });
    this.land = this.add(new THREE.Mesh(screen, this.ground), 3);
  }

  private keep<G extends THREE.BufferGeometry>(geometry: G): G {
    this.geometries.push(geometry);
    return geometry;
  }

  private add<O extends THREE.Object3D>(object: O, order: number): O {
    object.renderOrder = order;
    object.frustumCulled = false;
    this.scene.add(object);
    return object;
  }

  draw(t: number, view: ChapterView): ChapterFrame {
    const { eye, sky, renderer, size, about } = this;
    const target = renderer.getRenderTarget();
    renderer.getDrawingBufferSize(size);
    if (target) size.set(target.width, target.height);

    const width = widthAt(t);
    // The hand turns the eye less when the view is narrow: as far across the picture, not across the sky.
    const hand = Math.min(1, width / 60);
    const look = turnBy(lookAt(t, about.ground.lat, view.aspect), view.yaw * hand, view.pitch * hand);
    const here = horizon(about.ground.lat, siderealAt(t));
    const { under, over, swept } = lightAt(t);
    const background = backgroundAt(t);
    eye.uAhead.value.set(...look.ahead);
    eye.uRight.value.set(...look.right);
    eye.uUp.value.set(...look.up);
    eye.uHalf.value = look.half;
    eye.uAspect.value = view.aspect;
    eye.uSwept.value = swept;
    eye.uZenith.value.set(...here.up);
    eye.uAir.value = 1 - logBetween(width, 24, 9) * Number(t < 21) - Number(t >= 21);
    eye.uPixel.value = (2 * look.half) / size.y;
    eye.uPixels.value = size.y;
    eye.uScale.value = Math.max(0.8, Math.min(size.y, size.x * 1.4) / 760);

    const shown = PICTURES.map(({ from, to }) => logBetween(width, from, to));
    const close = Number(over === 'visible' && t < 27);
    const set = sky.uniforms;
    set.uUnder.value = this.textures[under];
    set.uOver.value = this.textures[over];
    const faint = valueAt(FAINT, t);
    set.uGains.value.set(LIGHT[under].gain * faint, LIGHT[over].gain * faint);
    set.uWidths.value.set(LIGHT[under].width, LIGHT[over].width);
    set.uShown.value.set(shown[0], shown[1], shown[2], shown[3]).multiplyScalar(close);
    set.uBackground.value.set(background.shown, background.contrast, background.dipole, background.galaxy);

    // Only their own light shows the stars, and the plates of the close-ups have them already.
    const bright = (light: Light): number => (light === 'visible' ? (1 - shown[1]) * (1 - background.shown) : 0);
    this.stars.uniforms.uStars.value.set(bright(under), bright(over));
    this.lines.uniforms.uStrength.value.set(valueAt(LINE_STRENGTH, t), valueAt(OTHER_LINES, t));
    this.lines.uniforms.uDrawn.value = t > 20 ? 1 : Math.min(1, Math.max(0, (t - 3) / 3.2));
    this.ground.uniforms.uEastward.value.set(...here.east);
    this.ground.uniforms.uNorthward.value.set(...here.north);
    this.land.visible = eye.uAir.value > 0;

    this.glow.render(0.9, valueAt(DARK, t), () => { renderer.render(this.scene, this.camera); });

    const labels: PinnedLabel[] = [];
    for (const { id, at, from, to } of LABELS) {
      const where = pinned(look, at, view.aspect);
      const inside = where !== null && where.x > 0 && where.x < 1 && where.y > 0 && where.y < 1;
      if (where && id.startsWith('dipole-')) {
        // These name a side of the sky, not a thing in it: on a narrow screen they stand at the edge nearest to it.
        labels.push({ id, x: Math.min(0.82, Math.max(0.18, where.x)), y: Math.min(0.62, Math.max(0.12, where.y)), shown: shownFrom(t, from, to) });
        continue;
      }
      labels.push({ id, x: where?.x ?? 0, y: where?.y ?? 0, shown: inside ? shownFrom(t, from, to) : 0 });
    }
    return { labels, caption: captionAt(t), degrees: width, contrast: background.shown > 0.5 ? background.contrast : undefined };
  }

  dispose(): void {
    for (const each of [this.glow, this.sky, this.stars, this.lines, this.ground, ...this.geometries, ...Object.values(this.textures)]) each.dispose();
  }
}

export const chapter: Chapter = {
  id: 'sky',
  seconds: SECONDS,
  poster: 19,
  async load(renderer, base) {
    const from = `${base}sky/`;
    const about = (await (await fetched(`${from}sky.json`)).json()) as Manifest;
    const around = (t: THREE.Texture): void => { t.wrapS = THREE.RepeatWrapping; };
    const wanted: [string, ((t: THREE.Texture) => void)?][] = [
      ...(Object.keys(LIGHT).concat('planck', 'microwave', 'ground').map((id) => [id, around]) as [string, (t: THREE.Texture) => void][]),
      ...PICTURES.map(({ id }): [string] => [id]),
    ];
    const [data, ...loaded] = await Promise.all([
      fetched(`${from}sky.bin`).then((response) => response.arrayBuffer()),
      ...wanted.map(([id, make]) => texture(`${from}${id}.webp`, make)),
    ]);
    const heights = Float32Array.from(new Int16Array(data, ...about.layout.skyline), (h) => h / 1000);
    const skyline = new THREE.DataTexture(Uint16Array.from(heights, (h) => THREE.DataUtils.toHalfFloat(h)), heights.length, 1, THREE.RedFormat, THREE.HalfFloatType);
    skyline.wrapS = THREE.RepeatWrapping;
    skyline.magFilter = skyline.minFilter = THREE.LinearFilter;
    skyline.needsUpdate = true;
    const textures: Record<string, THREE.Texture> = { skyline };
    wanted.forEach(([id], i) => { textures[id] = loaded[i]; });
    // Sent to the graphics card now, so that no sweep has to wait for its map.
    for (const each of Object.values(textures)) renderer.initTexture(each);
    return new Sky(renderer, about, data, textures);
  },
};
