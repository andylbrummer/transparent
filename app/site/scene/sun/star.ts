/**
 * The Sun, at every distance from the whole corona down to one granule, in one shader over the whole picture.
 *
 * Far off it is photographs: SOHO's coronagraphs outside the limb, SDO's extreme ultraviolet on the disc, which gives
 * way to SDO's white light on the way down. Where those run out of detail, at 370 km to a pixel, the light is that of the
 * convection being worked out in granules.ts, spread over the photograph's own light and dark.
 */

import * as THREE from 'three';
import type { Vec3 } from '../flight';
import { SPOT_AXES, SUN_KM } from './course';
import { Passes } from './gpu';
import type { Granules } from './granules';

const CORONA_FRAMES = 6;

const FRAGMENT = `
  precision highp float;
  uniform vec2 uSize;
  uniform vec3 uRight, uUp, uLook;   // the camera's axes, the first two as long as half the picture is wide and tall
  uniform vec3 uEye;                 // from the spot, km: east, north, up
  uniform float uC;                  // |eye - middle|^2 - R^2, worked out in full precision
  uniform mat3 uToPicture;           // from the spot's axes to the photographs': west, north, toward the Earth
  uniform vec3 uFacing;              // which way the plane of the corona's pictures faces, in the photographs' axes
  uniform sampler2D uDisc, uSurface, uSpots, uBefore, uAfter, uTopA, uTopB;
  uniform float uBlend, uTopBlend, uWhite, uCorona, uGrain, uSide, uCells, uPixel, uFar;
  const float R = ${SUN_KM.toFixed(1)};
  const float PI = 3.14159265;

  vec2 both(vec2 uv, vec2 dx, vec2 dy) {
    return mix(textureGrad(uTopA, uv, dx, dy).xy, textureGrad(uTopB, uv, dx, dy).xy, uTopBlend);
  }
  // Close to, a cell of the simulation is many pixels wide: a cubic spline through the cells, in four blended reads.
  vec2 top(vec2 uv, vec2 dx, vec2 dy) {
    if (max(dot(dx, dx), dot(dy, dy)) * uCells * uCells > 0.5) return both(uv, dx, dy);
    vec2 x = uv * uCells - 0.5;
    vec2 i = floor(x), f = x - i, g = 1.0 - f;
    vec2 w0 = g * g * g / 6.0, w1 = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f), w3 = f * f * f / 6.0;
    vec2 low = w0 + w1, high = 1.0 - low;
    vec2 a = (i - 0.5 + w1 / low) / uCells, b = (i + 1.5 + w3 / high) / uCells;
    return low.y * (low.x * both(a, dx, dy) + high.x * both(vec2(b.x, a.y), dx, dy)) + high.y * (low.x * both(vec2(a.x, b.y), dx, dy) + high.x * both(b, dx, dy));
  }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float soft(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  // The square that is simulated, laid over the surface twice, turned and shifted, so that its repeat is not seen.
  vec2 grain(vec2 km, vec2 dx, vec2 dy) {
    const mat2 T = mat2(0.7986, 0.6018, -0.6018, 0.7986);
    float which = smoothstep(0.47, 0.53, soft(km / 9000.0));
    vec2 a = which < 1.0 ? top(km / uSide, dx / uSide, dy / uSide) : vec2(0.0);
    vec2 b = which > 0.0 ? top(T * km / uSide + 0.37, T * dx / uSide, T * dy / uSide) : vec2(0.0);
    return mix(a, b, which);
  }
  // Heat from the lanes' to the hottest granules', 0 to 1 and over.
  float heat(vec2 s) { return (s.x + 0.585) / 0.115; }

  // White light by its strength, in the colours of a glowing coal: the real light is white all through.
  vec3 ember(float i) {
    i = max(i, 0.0);
    return vec3(1.9, 0.62, 0.115) * i * i * vec3(1.0, 0.45 + 0.6 * i, 0.12 + 0.75 * i * i);
  }

  void main() {
    vec2 at = gl_FragCoord.xy / uSize * 2.0 - 1.0;
    vec3 d = normalize(uLook + uRight * at.x + uUp * at.y);
    vec3 O = uEye + vec3(0.0, 0.0, R);
    float b = dot(O, d);
    float under = b * b - uC;
    vec3 colour = vec3(0.0);
    // How much of the disc's picture a pixel takes in: said outright, for at the limb it cannot be told from the neighbours.
    vec3 disc = vec3(uPixel * max(uFar - 1.0, 0.01) * 0.38676, uPixel * max(uFar - 1.0, 0.01) * 0.38676, 0.0);
    vec3 eyeP = uToPicture * (O / R);
    vec3 dP = uToPicture * d;
    if (b < 0.0 && under > 0.0) {
      float t = uC / (-b + sqrt(under));
      vec3 p = uEye + d * t;
      vec3 n = (p + vec3(0.0, 0.0, R)) / R;
      float mu = max(0.0, -dot(n, d));
      vec3 q = uToPicture * n;
      float footprint = t * uPixel;

      vec3 euv = pow(textureGrad(uDisc, 0.5 + q.xy * 0.38676, disc.xz, disc.zy).rgb, vec3(2.0)) * 1.75;

      vec2 onSurface = 0.5 + q.xy * 0.46045;
      float photo = texture2D(uSurface, onSurface).r;
      // The close picture: a box of the 4096 pixel image, from (2380, 2160) to (3404, 2928) counted from the top left.
      vec2 px = 2048.0 + q.xy * vec2(1886.0, -1886.0);
      vec2 box = (px - vec2(2380.0, 2160.0)) / vec2(1024.0, 768.0);
      vec2 edge = smoothstep(vec2(0.0), vec2(0.12), box) * smoothstep(vec2(0.0), vec2(0.12), 1.0 - box);
      photo = mix(photo, texture2D(uSpots, vec2(box.x, 1.0 - box.y)).r, edge.x * edge.y);
      photo *= 1.12;

      float live = uGrain * (1.0 - smoothstep(500.0, 1500.0, footprint / max(mu, 0.15)));
      // Before the granules are in, the photograph alone is held darker and harder, or the spots drown in their own Sun.
      float bright = mix(0.72 * photo * photo, photo, uGrain);
      if (live > 0.0) {
        vec2 dx = dFdx(p.xy), dy = dFdy(p.xy);
        // Granules stand higher than the lanes between: the sight line is followed down to them.
        vec2 lean = d.xy / max(0.4, -dot(d, n));
        vec2 km = p.xy;
        for (int i = 0; i < 4; i++) km = p.xy - lean * 110.0 * clamp(heat(grain(km, dx, dy)), 0.0, 1.2);
        vec2 s = grain(km, dx, dy);
        // What is seen is how hot the gas is, and how fast more comes up from below.
        // Light is spread sideways through the gas on its way out, so no lane is as sharp or as dark as its floor.
        float wide = 3.0 * uSide / uCells;
        vec2 spread = grain(p.xy, dx + vec2(wide, 0.0), dy + vec2(0.0, wide));
        vec2 far = grain(p.xy, dx + vec2(wide * 2.6, 0.0), dy + vec2(0.0, wide * 2.6));
        vec2 lit = 0.18 * s + 0.5 * spread + 0.32 * far;
        float h = clamp(0.78 * heat(lit) + 0.2 + 0.2 * lit.y, 0.0, 1.6);
        // Where the spot's own field holds the gas still there are no granules.
        float free = smoothstep(0.35, 0.8, photo);
        bright *= mix(1.0, mix(1.0, 0.42 + 0.9 * h, free), live);
      }
      float limb = 1.0 - 0.6 + 0.6 * mu;
      // The photographs carry their own darkening to the limb as the Earth sees it; the rest is put in here.
      float seen = 1.0 - 0.6 + 0.6 * max(q.z, 0.0);
      vec3 white = ember(bright * mix(1.0, clamp(limb / seen, 0.4, 1.4), uGrain));
      colour = mix(euv * (1.0 - 0.55 * smoothstep(0.0, 0.35, uWhite)), white, uWhite);
      // The red edge of the gas above the surface, seen along its length.
      colour += vec3(1.0, 0.28, 0.08) * uGrain * 0.5 * pow(1.0 - mu, 6.0);
    } else {
      // Off the limb: the pictures lie on the plane through the Sun's middle.
      float s = -dot(eyeP, uFacing) / dot(dP, uFacing);
      vec3 at3 = eyeP + dP * s;
      vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), uFacing));
      vec2 q = vec2(dot(at3, east), dot(at3, cross(uFacing, east)));
      float r = length(q);
      if (s > 0.0 && r > 0.98 && r < 30.0) {
        float angle = atan(q.y, q.x) / (2.0 * PI);
        vec2 uv = vec2(fract(angle), 1.0 - clamp(log(r) / log(30.0), 0.001, 0.999));
        vec2 gx = vec2(uPixel * uFar / r / 6.28, 0.0), gy = vec2(0.0, uPixel * uFar / r / 3.4);
        float c = mix(textureGrad(uBefore, uv, gx, gy).r, textureGrad(uAfter, uv, gx, gy).r, uBlend);
        c *= c;
        vec3 pale = mix(vec3(1.0, 0.5, 0.16), vec3(0.6, 0.68, 0.9), smoothstep(1.2, 6.5, r));
        colour += pale * c * 2.4 * uCorona;
        vec3 ring = pow(textureGrad(uDisc, 0.5 + q * 0.38676, disc.xz, disc.zy).rgb, vec3(2.0)) * 1.75;
        colour = mix(ring * uCorona * (1.0 - uWhite) + colour * smoothstep(1.0, 1.25, r), colour, smoothstep(1.12, 1.24, r));
      }
      // The same red edge from outside, and the glare round a Sun too small to have a face.
      float miss = sqrt(max(uC + R * R - b * b, 0.0)) - R;
      if (b > 0.0) miss = length(O) - R;
      float above = max(b, 0.0) / length(O);
      colour += vec3(1.0, 0.3, 0.1) * 0.9 * uGrain * exp(-max(miss, 0.0) / 700.0) * exp(-above * 9.0);
      float glare = max(miss, 0.0) / R;
      if (b < 0.0) colour += (1.0 - uCorona) * (1.0 - uGrain) * vec3(1.0, 0.86, 0.66) * smoothstep(0.0, 0.7, -b / length(O)) * (0.9 * exp(-glare * 0.9) + 0.12 / (1.0 + glare * glare * 0.03));
    }
    gl_FragColor = vec4(colour, 1.0);
  }
`;

export interface StarLook {
  /** The camera, in the spot's axes: where it is, km, and its own axes. */
  readonly eye: Vec3;
  readonly right: Vec3;
  readonly up: Vec3;
  readonly look: Vec3;
  /** Half the picture's height over the distance to it. */
  readonly tan: number;
  readonly aspect: number;
  /** Which of the corona's six moments, 0 to 5. */
  readonly moment: number;
  /** 0 extreme ultraviolet to 1 white light. */
  readonly white: number;
  readonly corona: number;
  /** How far the granules have come in. */
  readonly grain: number;
}

export class Star {
  private readonly passes: Passes;
  private readonly material: THREE.ShaderMaterial;
  private readonly textures: THREE.Texture[];
  private readonly corona: THREE.Texture[];

  static async load(renderer: THREE.WebGLRenderer, base: string): Promise<Star> {
    const loader = new THREE.TextureLoader();
    const names = ['disc', 'surface', 'spots', ...Array.from({ length: CORONA_FRAMES }, (_, i) => `corona-${i}`)];
    const textures = await Promise.all(names.map((name) => loader.loadAsync(`${base}sun/${name}.jpg`)));
    for (const [i, texture] of textures.entries()) {
      texture.anisotropy = 8;
      if (i > 2) texture.wrapS = THREE.RepeatWrapping;
    }
    return new Star(renderer, textures);
  }

  private constructor(private readonly renderer: THREE.WebGLRenderer, textures: THREE.Texture[]) {
    this.textures = textures;
    this.corona = textures.slice(3);
    this.passes = new Passes(renderer);
    const [e, n, u] = SPOT_AXES;
    this.material = this.passes.material(FRAGMENT, {
      uSize: { value: new THREE.Vector2() },
      uRight: { value: new THREE.Vector3() },
      uUp: { value: new THREE.Vector3() },
      uLook: { value: new THREE.Vector3() },
      uEye: { value: new THREE.Vector3() },
      uC: { value: 0 },
      uToPicture: { value: new THREE.Matrix3().set(e[0], n[0], u[0], e[1], n[1], u[1], e[2], n[2], u[2]) },
      uFacing: { value: new THREE.Vector3(0, 0, 1) },
      uDisc: { value: textures[0] },
      uSurface: { value: textures[1] },
      uSpots: { value: textures[2] },
      uBefore: { value: null },
      uAfter: { value: null },
      uBlend: { value: 0 },
      uTopA: { value: null },
      uTopB: { value: null },
      uTopBlend: { value: 0 },
      uWhite: { value: 0 },
      uCorona: { value: 0 },
      uGrain: { value: 0 },
      uSide: { value: 1 },
      uCells: { value: 1 },
      uPixel: { value: 0 },
      uFar: { value: 0 },
    });
  }

  draw(look: StarLook, granules: Granules, width: number, height: number): void {
    const u = this.material.uniforms;
    u.uSize.value.set(width, height);
    u.uRight.value.set(...look.right).multiplyScalar(look.tan * look.aspect);
    u.uUp.value.set(...look.up).multiplyScalar(look.tan);
    u.uLook.value.set(...look.look);
    u.uEye.value.set(...look.eye);
    const [e, n, h] = look.eye;
    u.uC.value = e * e + n * n + h * h + 2 * h * SUN_KM;
    const [ax, ay, az] = SPOT_AXES;
    const c: Vec3 = [e, n, h + SUN_KM];
    const from = new THREE.Vector3(ax[0] * c[0] + ay[0] * c[1] + az[0] * c[2], ax[1] * c[0] + ay[1] * c[1] + az[1] * c[2], ax[2] * c[0] + ay[2] * c[1] + az[2] * c[2]);
    u.uFar.value = from.length() / SUN_KM;
    const moment = Math.min(CORONA_FRAMES - 1.001, Math.max(0, look.moment));
    u.uBefore.value = this.corona[Math.floor(moment)];
    u.uAfter.value = this.corona[Math.floor(moment) + 1];
    u.uBlend.value = moment % 1;
    u.uTopA.value = granules.before;
    u.uTopB.value = granules.after;
    u.uTopBlend.value = granules.between;
    u.uSide.value = granules.sideKm;
    u.uCells.value = granules.size;
    u.uWhite.value = look.white;
    u.uCorona.value = look.corona;
    u.uGrain.value = look.grain;
    u.uPixel.value = (2 * look.tan) / height;
    this.passes.run(this.material, this.renderer.getRenderTarget());
  }

  dispose(): void {
    this.passes.dispose();
    for (const texture of this.textures) texture.dispose();
  }
}
