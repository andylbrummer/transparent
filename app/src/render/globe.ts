/**
 * Raymarched transparent Earth renderer.
 *
 * A single fullscreen quad whose fragment shader follows each view ray
 * through every PREM boundary it crosses, front to back: the near-side
 * surface, down through mantle and core, and out through the far-side
 * surface. World space is ECEF (metres, origin at Earth's centre).
 */

import * as THREE from 'three';
import { EARTH_RADIUS_M } from '@transparent-earth/core';
import { EYE_LIFT, logRamp, nearSurfaceStrength } from './eye-lift';
import { floorIndex } from '../view/earth-layers';
import { PREM_LAYERS, premRadiiToMeters, premColors, premAlphas, type PremLayerName } from './prem';
import { readProjectionFrame, type ProjectionFrame } from './view-ray';
import { SKYLINE_BINS } from './skyline';

/**
 * NASA GIBS Blue Marble (Next Generation) as map tiles, put together into one
 * equirectangular image (layers/weather/gibs-tiles.ts). 4096×2048 keeps the
 * texture at 32 MB of GPU memory, inside every phone's max texture size, at
 * ~10 km per texel — finer than a far-side pixel.
 */
export const BLUE_MARBLE_TILES = { layer: 'BlueMarble_NextGeneration', matrixSet: '500m', ext: 'jpeg' } as const;
export const BLUE_MARBLE_WIDTH = 4096;

/** Brightening applied to the surface imagery unless an override asks for its own. */
export const DEFAULT_SURFACE_GAIN = 1.4;

/**
 * Night falls between the Sun 1° above the horizon and 12° below it - the
 * end of nautical twilight - so the terminator is the soft band it is from
 * orbit, not a line.
 */
export const TWILIGHT_SUN_ELEVATION_DEG = { start: 1, end: -12 } as const;

/**
 * The base imagery while something is drawn on it: darker and greyer, so
 * the land still gives bearings and the colours on it belong to the data.
 * `knee` presses the brightest down most: Antarctica and the Sahara are
 * white, and would otherwise lead every view they are in.
 */
export const RECEDING_SURFACE = { gain: 0.6, saturation: 0.55, knee: 4 } as const;

/** The glass shells' share of their strength while something else inside the Earth is the subject. */
export const RECEDING_SHELL_LIGHT = 0.4;

const LAYER_COUNT = PREM_LAYERS.length;
const DEG = Math.PI / 180;

const VERTEX_SHADER = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  precision highp float;
  varying vec2 vUv;

  #define LAYERS ${LAYER_COUNT}
  #define SURFACE ${LAYER_COUNT - 1}
  #define PI 3.141592653589793

  uniform vec3 uCameraPos;
  uniform mat3 uCameraRot;
  uniform float uAspect;
  uniform float uTanHalfFov;
  uniform vec2 uCenter;
  // |camera|^2 - r^2 per layer, computed on the CPU in double precision:
  // in float32 both terms are ~4e13 and their difference at the surface
  // (a few 1e7) would be lost to cancellation.
  uniform float uLayerC[LAYERS];
  uniform vec3 uLayerColors[LAYERS];
  uniform float uLayerAlphas[LAYERS];
  // 1 shows a boundary, 0 hides it: each is a switch in the layers panel.
  uniform float uLayerShown[LAYERS];
  uniform sampler2D uSurface;
  uniform float uSurfaceReady;
  uniform float uSurfaceGain;
  uniform float uSurfaceSaturation;
  uniform float uSurfaceKnee;
  uniform float uShellLight;
  // The night side: an image of the unlit Earth, shown where the Sun is down.
  uniform sampler2D uNight;
  uniform float uNightReady;
  uniform vec3 uSunDirection;
  // Sine of the horizon's elevation (negative: a dip below level), from the
  // CPU - in float32, 1 - (R / |camera|)^2 at eye height rounds to zero.
  uniform float uHorizonSin;
  // How strongly a boundary is drawn face on, by layer: the floor under an eye inside the Earth, and the ceiling over it.
  uniform float uLayerFace[LAYERS];
  // How far what is over the eye is taken off, 0 to 1.
  uniform float uOpened;
  // How strongly the near side of the surface is drawn: 0 on the ground, rising as the eye is raised or lowered
  // (nearSurfaceStrength): the ground under a raised eye, the ground over a lowered one.
  uniform float uNearSurface;
  // Angle one pixel subtends, so the horizon line stays a pixel wide at any zoom.
  uniform float uPixelAngle;
  // HORIZON_ALPHA while the horizon line is shown, 0 while the whole sky is.
  uniform float uHorizonAlpha;
  // The land's skyline (skyline.ts): radians above level per direction, bin 0 north, clockwise. Read only while ready.
  uniform sampler2D uSkyline;
  uniform float uSkylineReady;
  uniform float uSkylineBins;
  // Level at the place the skyline was worked out for: east and north, unit ECEF.
  uniform vec3 uSkyEast;
  uniform vec3 uSkyNorth;

  const vec3 SPACE = vec3(0.01, 0.012, 0.03);
  const vec3 HORIZON_COLOR = vec3(0.75, 0.85, 1.0);
  const vec3 LAND_COLOR = vec3(0.42, 0.36, 0.28);
  #define TAU 6.283185307179586

  float skylineAt(float bin) {
    return texture2D(uSkyline, vec2((mod(bin, uSkylineBins) + 0.5) / uSkylineBins, 0.5)).r;
  }

  // Ray/sphere roots for a sphere at the origin, given b = dot(ro, rd) and
  // c = |ro|^2 - r^2. Uses the cancellation-free form: one root from
  // -b +/- sqrt, the other from the product of roots (c).
  bool intersect(float b, float c, out float tEnter, out float tExit) {
    float disc = b * b - c;
    if (disc <= 0.0) return false;
    float s = sqrt(disc);
    float q = b < 0.0 ? -b + s : -b - s;
    float other = c / q;
    tEnter = min(q, other);
    tExit = max(q, other);
    return true;
  }

  vec2 equirectUv(vec3 n) {
    float lon = atan(n.y, n.x);
    float lat = asin(clamp(n.z, -1.0, 1.0));
    return vec2(lon / (2.0 * PI) + 0.5, lat / PI + 0.5);
  }

  // Lines of latitude and longitude every ten degrees, a pixel and a half wide: a bare sphere shows neither how large
  // nor how far off it is.
  float graticule(vec3 n, float pixelsAcross) {
    float lat = asin(clamp(n.z, -1.0, 1.0));
    float lon = atan(n.y, n.x);
    float every = PI / 18.0;
    float latLine = abs(mod(lat + 0.5 * every, every) - 0.5 * every);
    float lonLine = abs(mod(lon + 0.5 * every, every) - 0.5 * every) * cos(lat);
    float crowded = smoothstep(4.0, 12.0, every * cos(lat) / pixelsAcross);
    return max(1.0 - smoothstep(0.7, 1.5, latLine / pixelsAcross), crowded * (1.0 - smoothstep(0.7, 1.5, lonLine / pixelsAcross)));
  }

  // Composite one boundary crossing into the running colour/transmittance.
  void shadeBoundary(int i, vec3 p, vec3 rd, float strength, float face, inout vec3 color, inout float trans) {
    vec3 n = normalize(p);
    float rim = pow(1.0 - abs(dot(n, rd)), 3.0);
    vec3 tint;
    float a;
    if (i == SURFACE) {
      vec3 albedo = uSurfaceReady > 0.5 ? texture2D(uSurface, equirectUv(n)).rgb : uLayerColors[i];
      // Unlit and boosted: this is a geology view, not a photo, so land
      // masses must read clearly through the shells.
      albedo = mix(vec3(dot(albedo, vec3(0.299, 0.587, 0.114))), albedo, uSurfaceSaturation);
      tint = min(albedo * uSurfaceGain, vec3(1.0));
      tint /= 1.0 + uSurfaceKnee * dot(tint, vec3(0.299, 0.587, 0.114));
      if (uNightReady > 0.5) {
        // Shaded here, on the surface alone: laid over the finished picture
        // it would also darken the mantle and core in front of the night side.
        float night = smoothstep(${Math.sin(TWILIGHT_SUN_ELEVATION_DEG.start * DEG).toFixed(4)}, ${Math.sin(TWILIGHT_SUN_ELEVATION_DEG.end * DEG).toFixed(4)}, dot(n, uSunDirection));
        vec3 texel = texture2D(uNight, equirectUv(n)).rgb;
        float glow = max(texel.r, max(texel.g, texel.b));
        // Unlit ground stays dim; lit ground is lifted toward the sodium glow it has from orbit.
        vec3 lights = texel * mix(0.6, 1.0, smoothstep(0.25, 0.6, glow)) + vec3(1.0, 0.78, 0.45) * smoothstep(0.3, 0.95, glow);
        tint = mix(tint, min(lights, vec3(1.0)), night * mix(0.78, 1.0, smoothstep(0.3, 0.7, glow)));
      }
      // On exit the far side, the destination of the view, shown nearly
      // opaque; on entry, with the eye raised, the ground under the viewer.
      a = 0.9 * uLayerShown[i] * strength;
    } else {
      // Glass shells: clear face-on - eight face-on crossings of even a few
      // percent each stack into a haze over the far side - so only the rim,
      // where the ray grazes the boundary, draws the structure.
      tint = uLayerColors[i];
      a = uLayerAlphas[i] * rim * uLayerShown[i] * uShellLight * strength;
      if (face > 0.0) {
        float facing = abs(dot(n, rd));
        float pixelsAcross = uPixelAngle * length(p - uCameraPos) / length(p) / max(facing, 0.08);
        // Lit from where the eye is, so that it is round.
        tint *= mix(0.45, 1.0, facing) + 0.55 * graticule(n, pixelsAcross);
        a = max(a, face);
      }
    }
    color += trans * a * tint;
    trans *= 1.0 - a;
  }

  void main() {
    vec2 uv = vUv * 2.0 - 1.0 + uCenter;
    vec3 rd = normalize(uCameraRot * vec3(uv.x * uAspect * uTanHalfFov, uv.y * uTanHalfFov, -1.0));
    vec3 ro = uCameraPos;
    float b = dot(ro, rd);

    vec3 color = vec3(0.0);
    float trans = 1.0;
    float tEnter, tExit;

    // Concentric spheres: every entry precedes every exit, entries run
    // outer to inner and exits inner to outer, so no sort is needed.
    // On the ground the surface entry is skipped: the ground underfoot is
    // glass. Every ray below the horizon enters within ~4 km of the user, so
    // shading it would tint the whole view with one local texel and hide
    // nearby continents. Raised, the ground under the viewer is a map, and
    // drawn over what lies beneath it: faintly at first, from far up nearly solid, a globe.
    if (uNearSurface > 0.0 && intersect(b, uLayerC[SURFACE], tEnter, tExit) && tEnter > 0.0) {
      shadeBoundary(SURFACE, ro + rd * tEnter, rd, uNearSurface, 0.0, color, trans);
    }
    for (int k = 1; k < LAYERS; k++) {
      int i = LAYERS - 1 - k;
      if (intersect(b, uLayerC[i], tEnter, tExit) && tEnter > 0.0) {
        shadeBoundary(i, ro + rd * tEnter, rd, 1.0, uLayerFace[i], color, trans);
      }
    }
    // With the ground clear, a drawn horizon is what keeps "level" legible.
    float elevationSin = dot(rd, normalize(ro));
    // Under the ground every ray leaves through the surface. Looking up it leaves through the ground overhead, a
    // ceiling, drawn as faintly as the ground under a raised eye; looking down, through the far side, as ever.
    // Taken off, neither is there.
    float exitSurface = (1.0 - uOpened) * (uLayerC[SURFACE] < 0.0 ? mix(1.0, uNearSurface, smoothstep(-0.02, 0.02, elevationSin)) : 1.0);
    for (int i = 0; i < LAYERS; i++) {
      if (intersect(b, uLayerC[i], tEnter, tExit) && tExit > 0.0) {
        // Over the eye: a ceiling, there until it is taken off. Under it: the far side of a ball already shaded coming in.
        bool over = uLayerC[i] < 0.0;
        shadeBoundary(i, ro + rd * tExit, rd, i == SURFACE ? exitSurface : over ? 1.0 - uOpened : 1.0, over ? uLayerFace[i] : 0.0, color, trans);
      }
    }
    color += trans * SPACE;

    if (uSkylineReady > 0.5) {
      // The land's own skyline instead of a ring: the hills stand as faint shapes over the far side, outlined.
      float elevation = asin(clamp(elevationSin, -1.0, 1.0));
      float azimuth = atan(dot(rd, uSkyEast), dot(rd, uSkyNorth));
      float bin = mod(azimuth / TAU * uSkylineBins + uSkylineBins, uSkylineBins);
      float i0 = floor(bin);
      float s0 = skylineAt(i0);
      float s1 = skylineAt(i0 + 1.0);
      float sky = mix(s0, s1, bin - i0);
      // Distance across the outline, not straight up: a steep slope would otherwise draw a hairline.
      float slope = (s1 - s0) * uSkylineBins / TAU / max(0.05, sqrt(1.0 - elevationSin * elevationSin));
      float across = abs(elevation - sky) / sqrt(1.0 + slope * slope);
      float land = step(elevation, sky) * smoothstep(asin(uHorizonSin) - uPixelAngle, asin(uHorizonSin) + 2.0 * uPixelAngle, elevation);
      color = mix(color, LAND_COLOR, land * 0.45 * uHorizonAlpha * (1.0 - uOpened));
      float outline = 1.0 - smoothstep(0.5 * uPixelAngle, 1.5 * uPixelAngle, across);
      color = mix(color, HORIZON_COLOR, outline * uHorizonAlpha * (1.0 - uOpened));
    } else {
      float horizon = 1.0 - smoothstep(0.5 * uPixelAngle, 1.5 * uPixelAngle, abs(elevationSin - uHorizonSin));
      color = mix(color, HORIZON_COLOR, horizon * uHorizonAlpha * (1.0 - uOpened));
    }

    gl_FragColor = vec4(color, 1.0);
  }
`;

const HORIZON_ALPHA = 0.55;

/** How solid the boundary under an eye inside the Earth is drawn, what is under it showing through; with the rest taken off, a ball in the sky. */
const FLOOR_FACE = 0.45;
const OPENED_FLOOR_FACE = 0.8;
const CEILING_FACE = 0.4;
/** Depths over which they come in: in the crust the rock and the far side are the view. */
const FACE_FROM_M = 12_000;
const FACE_BY_M = 60_000;

function shellIndex(name: PremLayerName): number {
  return PREM_LAYERS.findIndex((layer) => layer.name === name);
}

export class GlobeRenderer {
  private material: THREE.ShaderMaterial;
  private mesh: THREE.Mesh;
  private readonly rotation = new THREE.Matrix4();
  private readonly layerRadii = premRadiiToMeters();
  private baseImagery: THREE.Texture | null = null;
  private overrideImagery: THREE.Texture | null = null;
  private overrideGain = DEFAULT_SURFACE_GAIN;
  private surfaceReceding = false;
  /** EYE_LIFT.globeness the imagery was last set for. */
  private imageryGlobeness = 0;
  private readonly frame: ProjectionFrame = { aspect: 1, tanHalfFov: 1, centerX: 0, centerY: 0 };
  // Switched on or off, and how far faded: two things, so a fade never turns a switched-off shell back on.
  private readonly shellShown = new Float32Array(LAYER_COUNT).fill(1);
  private readonly shellOpacity = new Float32Array(LAYER_COUNT).fill(1);
  // Float, nearest: the shader blends neighbouring bins itself, so no float-linear extension is needed.
  private readonly skylineData = new Float32Array(SKYLINE_BINS);
  private readonly skylineTexture = new THREE.DataTexture(this.skylineData, SKYLINE_BINS, 1, THREE.RedFormat, THREE.FloatType);

  constructor() {
    const uniforms = {
      uCameraPos: { value: new THREE.Vector3(0, 0, EARTH_RADIUS_M + 2) },
      uCameraRot: { value: new THREE.Matrix3().identity() },
      uAspect: { value: 1 },
      uTanHalfFov: { value: Math.tan((60 * Math.PI) / 180 / 2) },
      uCenter: { value: new THREE.Vector2() },
      uLayerC: { value: new Float32Array(LAYER_COUNT) },
      uLayerColors: { value: premColors() },
      uLayerAlphas: { value: premAlphas() },
      uLayerShown: { value: new Float32Array(LAYER_COUNT).fill(1) },
      uSurface: { value: null as THREE.Texture | null },
      uSurfaceReady: { value: 0 },
      uSurfaceGain: { value: DEFAULT_SURFACE_GAIN },
      uSurfaceSaturation: { value: 1 },
      uSurfaceKnee: { value: 0 },
      uShellLight: { value: 1 },
      uNight: { value: null as THREE.Texture | null },
      uNightReady: { value: 0 },
      uSunDirection: { value: new THREE.Vector3(1, 0, 0) },
      uHorizonSin: { value: 0 },
      uNearSurface: { value: 0 },
      uLayerFace: { value: new Float32Array(LAYER_COUNT) },
      uOpened: { value: 0 },
      uPixelAngle: { value: 0.002 },
      uHorizonAlpha: { value: HORIZON_ALPHA },
      uSkyline: { value: this.skylineTexture },
      uSkylineReady: { value: 0 },
      uSkylineBins: { value: SKYLINE_BINS },
      uSkyEast: { value: new THREE.Vector3(1, 0, 0) },
      uSkyNorth: { value: new THREE.Vector3(0, 0, 1) },
    };

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms,
      depthTest: false,
      depthWrite: false,
    });

    const geometry = new THREE.PlaneGeometry(2, 2);
    this.mesh = new THREE.Mesh(geometry, this.material);
    // A fullscreen quad placed in clip space by the vertex shader: its world
    // bounds say nothing about visibility, so culling would drop the planet
    // whenever the origin leaves the frustum (e.g. looking at the limb).
    this.mesh.frustumCulled = false;
  }

  getMesh(): THREE.Mesh {
    return this.mesh;
  }

  /**
   * Show or hide the boundary at the top of a PREM layer: 'crust' is the
   * surface itself - the continents and oceans on the far side - and the
   * rest are the glass shells inside.
   */
  setShellVisible(name: PremLayerName, visible: boolean): void {
    const index = shellIndex(name);
    this.shellShown[index] = visible ? 1 : 0;
    this.writeShown(index);
  }

  isShellVisible(name: PremLayerName): boolean {
    return this.shellShown[shellIndex(name)] === 1;
  }

  /** How much of a shell is drawn now, 0 to 1: its switch and its fade together. */
  shellStrength(name: PremLayerName): number {
    return (this.material.uniforms.uLayerShown.value as Float32Array)[shellIndex(name)];
  }

  /**
   * How much of a shell shows while it is on, 0 to 1: a fade, called every frame of one. The shader already multiplies
   * this float into the shell's alpha, so a fade writes a uniform and never recompiles anything.
   */
  setShellOpacity(name: PremLayerName, opacity: number): void {
    const index = shellIndex(name);
    this.shellOpacity[index] = Math.min(1, Math.max(0, opacity));
    this.writeShown(index);
  }

  private writeShown(index: number): void {
    (this.material.uniforms.uLayerShown.value as Float32Array)[index] = this.shellShown[index] * this.shellOpacity[index];
  }

  /**
   * Drape an equirectangular image (lon -180..180 left to right, north up)
   * on the surface shell. No mipmaps: the atan seam at the antimeridian
   * would otherwise pick the coarsest level along a visible line. Colour
   * space stays untagged: this raw shader writes no output encoding, so a
   * linear-decoded sample would be shown as if sRGB, crushing mid-tones.
   */
  setSurfaceImagery(texture: THREE.Texture): void {
    this.baseImagery = this.prepareImagery(texture);
    this.applyImagery();
  }

  /**
   * Show `texture` in place of the base imagery - another map of the same
   * surface, chosen in the layers panel - or pass null to go back to the
   * base. The base stays loaded, so going back costs nothing. The caller
   * owns the texture and disposes of it after replacing or clearing it.
   * `gain` multiplies its colours; dim maps such as night lights want more.
   */
  setSurfaceOverride(texture: THREE.Texture | null, gain: number = DEFAULT_SURFACE_GAIN): void {
    this.overrideImagery = texture ? this.prepareImagery(texture) : null;
    this.overrideGain = gain;
    this.applyImagery();
  }

  /**
   * Shade the night side of the surface with `texture` - the Earth unlit,
   * equirectangular like the imagery - or stop with null. Where the night
   * is comes from sunDirection, which the caller keeps current. The caller
   * owns the texture and disposes of it after clearing it.
   */
  setNightSide(texture: THREE.Texture | null): void {
    this.material.uniforms.uNight.value = texture ? this.prepareImagery(texture) : null;
    this.material.uniforms.uNightReady.value = texture ? 1 : 0;
  }

  /** Unit vector from the Earth's centre toward the Sun, ECEF: written by whoever calls setNightSide. */
  get sunDirection(): THREE.Vector3 {
    return this.material.uniforms.uSunDirection.value as THREE.Vector3;
  }

  /** Whether the surface shows an image - the base or an override - rather than its flat colour. */
  hasSurfaceImagery(): boolean {
    return this.material.uniforms.uSurfaceReady.value === 1;
  }

  private prepareImagery(texture: THREE.Texture): THREE.Texture {
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.wrapS = THREE.RepeatWrapping;
    texture.needsUpdate = true;
    return texture;
  }

  private applyImagery(): void {
    const shown = this.overrideImagery ?? this.baseImagery;
    this.material.uniforms.uSurface.value = shown;
    this.material.uniforms.uSurfaceReady.value = shown ? 1 : 0;
    // Only the base recedes: another map of the surface was asked for, and is the subject itself.
    const receding = this.surfaceReceding && !this.overrideImagery;
    // And only seen from the ground: from far up the globe is the view, whatever is drawn on it.
    this.imageryGlobeness = EYE_LIFT.globeness;
    const back = receding ? 1 - this.imageryGlobeness : 0;
    const mix = (forward: number, stepped: number): number => forward + (stepped - forward) * back;
    this.material.uniforms.uSurfaceGain.value = mix(this.overrideImagery ? this.overrideGain : DEFAULT_SURFACE_GAIN, RECEDING_SURFACE.gain);
    this.material.uniforms.uSurfaceKnee.value = mix(0, RECEDING_SURFACE.knee);
    this.material.uniforms.uSurfaceSaturation.value = mix(1, RECEDING_SURFACE.saturation);
  }

  /** Step the glass shells back behind what is drawn among them, or bring them forward again. */
  setShellsReceding(receding: boolean): void {
    this.material.uniforms.uShellLight.value = receding ? RECEDING_SHELL_LIGHT : 1;
  }

  /** Step the base imagery back behind what is drawn on it, or bring it forward again. */
  setSurfaceReceding(receding: boolean): void {
    this.surfaceReceding = receding;
    this.applyImagery();
  }

  /** The drawn horizon keeps "level" legible; with the whole sky shown there is no ground to be level with. */
  setHorizonLineShown(shown: boolean): void {
    this.material.uniforms.uHorizonAlpha.value = shown ? HORIZON_ALPHA : 0;
  }

  /**
   * Draw the land's skyline (skyline.ts) in place of the level ring, for the place whose local east and north are
   * given; null goes back to the ring. Copied, so the caller may reuse the array.
   */
  setSkyline(profile: Float32Array | null, east?: THREE.Vector3, north?: THREE.Vector3): void {
    const uniforms = this.material.uniforms;
    if (!profile || !east || !north) {
      uniforms.uSkylineReady.value = 0;
      return;
    }
    this.skylineData.set(profile.subarray(0, SKYLINE_BINS));
    this.skylineTexture.needsUpdate = true;
    (uniforms.uSkyEast.value as THREE.Vector3).copy(east);
    (uniforms.uSkyNorth.value as THREE.Vector3).copy(north);
    uniforms.uSkylineReady.value = 1;
  }

  /** Take off what is over the eye, 0 to 1: the boundaries it is under, the surface among them. */
  setOpened(opened: number): void {
    this.material.uniforms.uOpened.value = opened;
  }

  /** viewportHeightPx: drawing-buffer height, which sets the horizon line's width. */
  update(camera: THREE.Camera, viewportHeightPx: number): void {
    // Track the camera's own framing so the raymarch matches what a
    // rasterised scene through the same camera would show.
    // From the projection matrix, so an AR camera's off-centre frustum is followed too.
    if (readProjectionFrame(camera, this.frame)) {
      this.material.uniforms.uAspect.value = this.frame.aspect;
      this.material.uniforms.uTanHalfFov.value = this.frame.tanHalfFov;
      this.material.uniforms.uCenter.value.set(this.frame.centerX, this.frame.centerY);
      this.material.uniforms.uPixelAngle.value = (2 * this.frame.tanHalfFov) / viewportHeightPx;
    }

    if (this.surfaceReceding && this.imageryGlobeness !== EYE_LIFT.globeness) this.applyImagery();

    this.material.uniforms.uCameraPos.value.copy(camera.position);

    // Double precision here, so the shader never subtracts two ~4e13 floats.
    const layerC = this.material.uniforms.uLayerC.value as Float32Array;
    const distanceSq = camera.position.lengthSq();
    for (let i = 0; i < LAYER_COUNT; i++) {
      layerC[i] = distanceSq - this.layerRadii[i] * this.layerRadii[i];
    }
    const surfaceRadius = this.layerRadii[LAYER_COUNT - 1];
    const tangentSq = Math.max(0, 1 - (surfaceRadius * surfaceRadius) / distanceSq);
    this.material.uniforms.uHorizonSin.value = -Math.sqrt(tangentSq);
    const radiusM = Math.sqrt(distanceSq);
    this.material.uniforms.uNearSurface.value = nearSurfaceStrength(radiusM - surfaceRadius);
    const face = this.material.uniforms.uLayerFace.value as Float32Array;
    const floor = floorIndex(radiusM);
    const deep = logRamp(surfaceRadius - radiusM, FACE_FROM_M, FACE_BY_M);
    const opened = this.material.uniforms.uOpened.value as number;
    for (let i = 0; i < LAYER_COUNT; i++) {
      // Of the boundaries, the nearest either way: a floor to stand over, a ceiling to be under.
      face[i] = deep * (i === floor ? FLOOR_FACE + (OPENED_FLOOR_FACE - FLOOR_FACE) * opened : i === floor + 1 && i < LAYER_COUNT - 1 ? CEILING_FACE * (1 - opened) : 0);
    }

    // Runs every frame: reuse the scratch matrix rather than allocating.
    this.rotation.makeRotationFromQuaternion(camera.quaternion);
    this.material.uniforms.uCameraRot.value.setFromMatrix4(this.rotation);
  }
}
