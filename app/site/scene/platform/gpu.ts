/** The picture itself: sky, sea, walls of water, steel, sea floor and wells, each one draw call or a few. Light is linear, for post.ts. */

import * as THREE from 'three';
import type { Vec3 } from '../flight';
import { RELIEF_HALF, RELIEF_SIDE, inside, type Sand } from './ground';
import { FLOOR_Y, TURN, type Box, type Lamp, type Pipe } from './jacket';
import { PIT_R } from './shots';
import { LIFTING, WAVES, type Wave } from './waves';

const GLOWERS = 8;

/** What every material here is told, once a frame. */
export interface Shared {
  readonly uTime: THREE.IUniform<number>;
  readonly uEye: THREE.IUniform<THREE.Vector3>;
  readonly uLevel: THREE.IUniform<number>;
  /** The water still round the platform: 1, down to 0 when the picture has left it. */
  readonly uSea: THREE.IUniform<number>;
  /** 1 with the camera under the sea floor. */
  readonly uUnder: THREE.IUniform<number>;
  /** Metres one pixel covers at one metre. */
  readonly uPixel: THREE.IUniform<number>;
  readonly uKey: THREE.IUniform<THREE.Vector3>;
  readonly uKeyLight: THREE.IUniform<number>;
  readonly uGlowers: THREE.IUniform<THREE.Vector3[]>;
  readonly uDrilled: THREE.IUniform<number>;
  readonly uLit: THREE.IUniform<number>;
}

const num = (v: number): string => v.toFixed(4);

/** The dusk, the wall of water, and what a ray from inside the pit meets. */
const LIGHT = `
  uniform float uTime;
  uniform vec3 uEye;
  uniform float uLevel;
  uniform float uSea;
  uniform float uUnder;
  uniform vec3 uKey;
  uniform float uKeyLight;
  uniform vec3 uGlowers[${GLOWERS}];
  const float PIT = ${num(PIT_R)};
  const float FLOOR = ${num(FLOOR_Y)};
  const vec3 LAMP = vec3(1.0, 0.60, 0.26);

  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) { return 0.55 * noise(p) + 0.28 * noise(p * 2.13 + 7.1) + 0.17 * noise(p * 4.31 + 3.7); }

  // The sun is a few degrees under the western horizon.
  vec3 skyColour(vec3 d) {
    float up = max(d.y, 0.0);
    float west = clamp(0.5 - 0.5 * dot(normalize(d.xz + 1.0e-5), normalize(vec2(1.0, 0.42))), 0.0, 1.0);
    vec3 c = vec3(0.0022, 0.0028, 0.0085);
    c += vec3(0.010, 0.030, 0.074) * exp(-up * 3.2) * (0.35 + 0.65 * west);
    c += vec3(0.30, 0.115, 0.042) * exp(-up * 9.0) * pow(west, 3.0);
    c += vec3(0.95, 0.36, 0.085) * exp(-up * 26.0) * pow(west, 7.0);
    return c;
  }

  // Light in water fades with depth, blue last. Seen through the cut side of the sea, with the shafts the waves above make.
  vec3 wallColour(float turn, float y) {
    float d = max(-y, 0.0);
    float s = turn * 60.0;
    float shafts = noise(vec2(s * 1.7 + 0.15 * uTime, d * 0.004)) * 0.65 + noise(vec2(s * 5.3 - 0.25 * uTime, d * 0.009)) * 0.35;
    float falling = noise(vec2(s * 9.0, d * 0.05 - uTime * 1.6)) * noise(vec2(s * 23.0, d * 0.021 - uTime * 2.1));
    vec3 c = vec3(0.030, 0.150, 0.175) * exp(-d / 38.0) + vec3(0.006, 0.062, 0.100) * exp(-d / 115.0) + vec3(0.0010, 0.0090, 0.0230) * exp(-d / 420.0);
    c *= 0.45 + 1.1 * shafts * shafts + 0.6 * falling;
    c += vec3(0.05, 0.11, 0.12) * falling * exp(-d / 22.0);
    return c;
  }

  // What a ray d from p meets: the wall of the pit, or the sky over its rim.
  vec3 around(vec3 p, vec3 d) {
    vec3 sky = skyColour(d);
    // From the foot or the face of the wall itself the ray starts a little inside it.
    if (p.y < -1.0) p.xz *= min(1.0, 0.97 * PIT / length(p.xz));
    float a = dot(d.xz, d.xz), b = dot(p.xz, d.xz), c = dot(p.xz, p.xz) - PIT * PIT;
    if (c > 0.0 || a < 1.0e-6) return sky;
    vec3 hit = p + d * (-b + sqrt(max(b * b - a * c, 0.0))) / a;
    return mix(wallColour(atan(hit.z, hit.x), min(hit.y, -1.0)), sky, smoothstep(-6.0, 1.0, hit.y));
  }

  vec3 lampLight(vec3 p, vec3 n) {
    vec3 sum = vec3(0.0);
    // The platform's own lamps are out of reach far down the jacket.
    if (p.y > -140.0) for (int i = 0; i < ${GLOWERS}; i++) {
      vec3 to = uGlowers[i] - p;
      float far2 = dot(to, to);
      sum += LAMP * max(0.0, 0.3 + 0.7 * dot(n, to) / sqrt(far2)) * 30.0 / (30.0 + far2);
    }
    // The light that goes with the camera.
    vec3 to = uKey - p;
    float far2 = dot(to, to);
    sum += vec3(1.0, 0.78, 0.55) * uKeyLight * max(0.0, dot(n, to) / sqrt(far2)) / (1.0 + far2 / 9000.0);
    return sum;
  }

  // Steel, mud or cloth at p: dusk from above through the mouth of the pit, the glow of the water all round, and the lamps.
  vec3 lit(vec3 p, vec3 n, vec3 v, vec3 albedo, float shine) {
    float down = max(-p.y, 0.0) / PIT;
    float open = mix(1.0, 1.0 / (1.0 + down * down * 2.2), uSea);
    vec3 above = vec3(0.020, 0.034, 0.066) * (0.55 + 0.45 * n.y) * open;
    vec3 west = vec3(0.30, 0.115, 0.036) * max(0.0, -dot(n.xz, vec2(0.92, 0.39))) * mix(4.0, smoothstep(-40.0, 10.0, p.y), uSea);
    float turn = atan(n.z, n.x);
    vec3 water = wallColour(turn, min(p.y, -4.0)) * (1.0 - abs(n.y) * 0.6) * smoothstep(4.0, -30.0, p.y) * uSea;
    vec3 c = albedo * (above * 2.2 + west + water * 3.2 + lampLight(p, n));
    float rim = pow(1.0 - max(dot(n, v), 0.0), 4.0);
    c += shine * (0.04 + 0.7 * rim) * around(p, reflect(-v, n)) * mix(0.25, 1.0, uSea);
    vec3 toKey = normalize(uKey - p);
    vec3 half_ = normalize(toKey + v);
    float far2 = dot(uKey - p, uKey - p);
    c += shine * vec3(1.0, 0.75, 0.5) * uKeyLight * pow(max(dot(n, half_), 0.0), 60.0) * 0.6 / (1.0 + far2 / 4200.0);
    return c;
  }

  // The air of the pit, thick with spray: far things sink into the colour of the water behind them.
  vec3 misted(vec3 c, vec3 p) {
    vec3 d = p - uEye;
    float far = length(d);
    float y = 0.5 * (p.y + uEye.y);
    vec3 air = vec3(0.004, 0.022, 0.032) * exp(min(y, 0.0) / 260.0) + vec3(0.010, 0.012, 0.018) * smoothstep(-20.0, 20.0, y);
    return mix(air, c, exp(-far / 1500.0 * uSea));
  }

  vec3 rockColour(vec3 d) { return mix(vec3(0.0024, 0.0034, 0.0088), vec3(0.0010, 0.0012, 0.0036), smoothstep(-0.5, 0.5, -d.y)); }
`;

const ROUND_VERTEX = `
  attribute vec3 aFrom;
  attribute vec3 aTo;
  attribute vec4 aHow; // radius at each end, finish, a number of its own
  uniform float uPixel;
  uniform vec3 uEye;
  varying vec3 vAt;
  varying vec3 vNormal;
  varying vec2 vHow;
  varying float vThin;
  varying float vAlong;
  void main() {
    vec3 way = aTo - aFrom;
    float length_ = length(way);
    vec3 axis = way / length_;
    vec3 side = normalize(abs(axis.y) > 0.9 ? cross(axis, vec3(1.0, 0.0, 0.0)) : cross(axis, vec3(0.0, 1.0, 0.0)));
    vec3 other = cross(axis, side);
    float s = position.y;
    vec3 middle = mix(aFrom, aTo, s);
    float r = mix(aHow.x, aHow.y, s);
    // Never drawn thinner than a pixel or so: a pipe too thin to see is dimmed instead.
    float least = 0.62 * uPixel * distance(uEye, middle);
    vThin = min(1.0, r / least);
    r = max(r, least);
    vec3 n = side * normal.x + other * normal.z + axis * normal.y;
    vAt = middle + r * (side * position.x + other * position.z + axis * CAP);
    vNormal = n;
    vHow = aHow.zw;
    vAlong = s * length_;
    gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.0);
  }
`;

const STEEL_FRAGMENT = `
  ${LIGHT}
  varying vec3 vAt;
  varying vec3 vNormal;
  varying vec2 vHow;
  varying float vThin;
  varying float vAlong;
  void main() {
    vec3 n = normalize(vNormal), v = normalize(uEye - vAt);
    float finish = vHow.x;
    vec3 albedo = vec3(0.29, 0.30, 0.31);
    float shine = 0.5;
    if (finish > 4.5) albedo = vec3(0.22);
    else if (finish > 3.5) { albedo = vec3(0.50, 0.33, 0.24); shine = 0.1; }
    else if (finish > 2.5) { albedo = vec3(0.40, 0.22, 0.13); shine = 0.7; }
    else if (finish > 1.5) { albedo = vec3(0.75, 0.22, 0.05); shine = 0.1; }
    else if (finish > 0.5) albedo = vec3(0.62, 0.57, 0.46);
    if (finish < 0.5 || finish > 2.5 && finish < 3.5) {
      // Streaks and stains, and the wet shine of steel the water has only just left.
      float stain = fbm(vec2(vAlong * 0.35 + vHow.y * 91.0, atan(n.z, n.x) * 1.4 + vHow.y * 17.0));
      albedo *= 0.55 + 0.9 * stain;
      float below = smoothstep(2.0, -6.0, vAt.y);
      albedo = mix(albedo, albedo * vec3(0.70, 0.78, 0.78), below * 0.7);
      shine += below * exp(-max(vAt.y - uLevel, 0.0) / 60.0) * 1.2;
    }
    vec3 c = lit(vAt, n, v, albedo, shine);
    if (finish > 4.5) c = mix(vec3(0.012, 0.022, 0.034), vec3(0.05, 0.08, 0.11), pow(1.0 - max(dot(n, v), 0.0), 2.0)) * exp((vAt.y - FLOOR) / 160.0);
    c = mix(c * 0.3, c, sqrt(vThin));
    // Kilometres off, it is kept bright enough to find.
    if (finish < 4.5) c += uUnder * smoothstep(900.0, 4500.0, distance(uEye, vAt)) * vec3(0.22, 0.165, 0.095) * sqrt(vThin);
    gl_FragColor = vec4(misted(c, vAt), 1.0);
  }
`;

const BOX_VERTEX = `
  attribute vec3 aAt;
  attribute vec4 aHalf; // half its size along, up and across, and finish
  varying vec3 vAt;
  varying vec3 vNormal;
  varying vec3 vIn;
  varying float vFinish;
  const vec2 TURN = vec2(${num(Math.sin(TURN))}, ${num(Math.cos(TURN))});
  vec3 turned(vec3 p) { return vec3(p.x * TURN.x + p.z * TURN.y, p.y, -p.x * TURN.y + p.z * TURN.x); }
  void main() {
    vIn = position * 2.0 * aHalf.xyz;
    vAt = aAt + turned(vIn);
    vNormal = turned(normal);
    vFinish = aHalf.w + 10.0 * floor(mod(aAt.x * 7.0, 9.0));
    gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.0);
  }
`;

const BOX_FRAGMENT = `
  ${LIGHT}
  varying vec3 vAt;
  varying vec3 vNormal;
  varying vec3 vIn;
  varying float vFinish;
  void main() {
    vec3 n = normalize(vNormal), v = normalize(uEye - vAt);
    float finish = mod(vFinish, 10.0);
    vec2 face = vec2(abs(n.y) > 0.5 ? vIn.x : dot(vIn.xz, vec2(1.0)), abs(n.y) > 0.5 ? vIn.z : vIn.y);
    // Ribbed panels and frames, faded out where they are finer than the picture.
    float blur = fwidth(face.x);
    float ribs = mix(0.5 + 0.5 * cos(face.x * 9.0), 0.5, smoothstep(0.15, 0.4, blur));
    float frame = smoothstep(0.42, 0.47, abs(fract(face.x / 3.2) - 0.5)) * (1.0 - smoothstep(0.3, 0.8, blur));
    vec3 albedo = mix(vec3(0.34, 0.32, 0.29), vec3(0.42, 0.36, 0.28), fract(vFinish * 0.37)) * (0.72 + 0.28 * ribs) * (1.0 - 0.45 * frame) * (0.7 + 0.6 * fbm(face * 0.6));
    if (finish > 1.5) albedo = vec3(0.17);
    vec3 c = lit(vAt, n, v, albedo, 0.15);
    if (finish > 0.5 && finish < 1.5 && abs(n.y) < 0.5) {
      vec2 cell = vec2(face.x / 2.1, face.y / 3.3);
      vec2 f = abs(fract(cell) - 0.5);
      float pane = smoothstep(0.30, 0.26, f.x) * smoothstep(0.22, 0.18, f.y);
      c += pane * step(0.35, hash(floor(cell) + floor(vFinish))) * vec3(1.6, 0.95, 0.42);
    }
    c += uUnder * smoothstep(900.0, 4500.0, distance(uEye, vAt)) * vec3(0.42, 0.27, 0.12);
    gl_FragColor = vec4(misted(c, vAt), 1.0);
  }
`;

const WAVE_UNIFORMS = `
  uniform vec4 uWaves[${WAVES}]; // wave number x and z, speed, height
  uniform float uPhases[${WAVES}];
`;

const SEA_VERTEX = `
  attribute float aWall;
  ${WAVE_UNIFORMS}
  uniform float uTime;
  uniform float uLevel;
  varying vec3 vAt;
  varying float vWall;
  void main() {
    vec2 at = position.xz;
    float far = length(at);
    // The lip is rounded over, and leans out.
    at *= 1.0 + aWall * aWall * 5.0 * smoothstep(0.0, -40.0, uLevel) / max(far, 1.0) * step(far, ${num(PIT_R + 0.5)});
    float y = 0.0;
    for (int i = 0; i < ${LIFTING}; i++) y += uWaves[i].w * cos(dot(uWaves[i].xy, at) - uWaves[i].z * uTime + uPhases[i]);
    y *= smoothstep(4000.0, 1200.0, far);
    vAt = vec3(at.x, mix(uLevel, 0.0, pow(aWall, 0.6)) + y, at.y);
    vWall = aWall;
    gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.0);
  }
`;

const SEA_FRAGMENT = `
  ${LIGHT}
  ${WAVE_UNIFORMS}
  uniform float uPixel;
  varying vec3 vAt;
  varying float vWall;
  void main() {
    vec3 v = uEye - vAt;
    float far = length(v);
    v /= far;
    float drop = smoothstep(0.0, -8.0, uLevel);
    float wall = smoothstep(0.0, 0.008, vWall) * smoothstep(1.0, 0.96, vWall) * drop;
    vec3 c = vec3(0.0);
    float dim = exp(min(vAt.y, 0.0) / 190.0);
    // Foam where the cut sea falls: at its lip, down it, and boiling at its foot. The open sea has none, and is not made to wait for it.
    float edge = length(vAt.xz) - PIT;
    float foam = 0.0;
    if (drop > 0.0 && wall < 1.0 && edge < 100.0) {
      float churn = fbm(vAt.xz * 0.22 + vec2(0.0, uTime * 0.3)) * fbm(vAt.xz * 0.9 - vec2(uTime * 0.5, 0.0));
      foam = drop * (exp(-abs(edge) / (vWall > 0.5 ? 4.0 : 16.0)) * smoothstep(0.12, 0.42, churn) + 0.35 * smoothstep(0.30, 0.52, churn) * step(edge, 0.0));
    }
    vec3 white = vec3(0.0);
    if (foam > 0.0 || wall > 0.0) white = vec3(0.10, 0.15, 0.18) * dim + 0.35 * lampLight(vAt, vec3(0.0, 1.0, 0.0));
    if (wall < 1.0) {
    float span = far * uPixel / max(0.12, abs(v.y));
    vec2 slope = vec2(0.0);
    float lost = 0.0;
    for (int i = 0; i < ${WAVES}; i++) {
      vec4 w = uWaves[i];
      float k = length(w.xy);
      if (span * k > 5.0) { lost += k * k * w.w * w.w * 0.5; continue; }
      float keep = exp(-pow(span * k * 0.45, 2.0));
      slope -= w.xy * w.w * sin(dot(w.xy, vAt.xz) - w.z * uTime + uPhases[i]) * keep;
      lost += (1.0 - keep) * k * k * w.w * w.w * 0.5;
    }
    // Ripples shorter than the waves summed.
    float fine = exp(-span * 1.5);
    vec2 q = vAt.xz * 1.9 + vec2(uTime * 0.7, uTime * 0.4);
    slope += 0.22 * fine * vec2(noise(q) - noise(q + vec2(0.35, 0.0)), noise(q) - noise(q + vec2(0.0, 0.35)));
    vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
    float facing = max(dot(n, v), 0.02);
    float fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0) / (1.0 + 14.0 * lost);
    vec3 r = reflect(-v, n);
    r.y = abs(r.y) + 0.35 * sqrt(lost);
    c = around(vAt + vec3(0.0, 0.5, 0.0), normalize(r)) * fresnel;
    c += (vec3(0.0012, 0.0075, 0.0110) + vec3(0.003, 0.020, 0.021) * max(0.0, 0.5 + 1.6 * dot(slope, v.xz))) * dim * (1.0 - fresnel);
    // The platform's lamps on the water.
    float rough = 0.0022 + 0.9 * lost;
    for (int i = 0; i < ${GLOWERS}; i++) {
      vec3 to = uGlowers[i] - vAt;
      float far2 = dot(to, to);
      vec3 h = normalize(to / sqrt(far2) + v);
      float hn = max(dot(h, n), 0.05);
      float t2 = (1.0 - hn * hn) / (hn * hn);
      if (t2 < 14.0 * rough) c += LAMP * (0.05 + 0.95 * fresnel) * exp(-t2 / rough) / rough * 6.0 / (60.0 + far2 * 0.16);
    }
    c = mix(c, white, clamp(foam, 0.0, 1.0));
    }
    if (wall > 0.0) {
      float turn = atan(vAt.z, vAt.x);
      vec3 w = wallColour(turn, vAt.y);
      vec3 inward = normalize(vec3(-vAt.x, 0.0, -vAt.z));
      float glance = pow(1.0 - max(dot(inward, v), 0.0), 3.0);
      float sheet = noise(vec2(turn * 340.0, vAt.y * 0.05 + uTime * 2.4)) * noise(vec2(turn * 1100.0, vAt.y * 0.02 + uTime * 1.7));
      // Looked at straight on, the wall mirrors nothing that shows, and what it would mirror is dear to work out.
      if (glance > 0.002) w += (0.5 + sheet * 2.0) * glance * around(vAt + inward * 2.0, normalize(reflect(-v, inward) + vec3(0.0, 0.25 * sheet, 0.0))) * 0.35;
      w += white * smoothstep(0.30, 0.65, sheet) * exp(vAt.y / 70.0);
      c = mix(c, w, wall);
    }
    c = misted(c, vAt);
    if (far > 3000.0 && vAt.y >= -2.0) c = mix(c, skyColour(vec3(-v.x, 0.0, -v.z)), smoothstep(3000.0, 26000.0, far));
    gl_FragColor = vec4(c, uSea);
  }
`;

const BACK_FRAGMENT = `
  ${LIGHT}
  uniform mat4 uUnproject;
  uniform float uGlass;
  varying vec2 vUv;
  void main() {
    vec4 far = uUnproject * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
    vec3 d = normalize(far.xyz / far.w - uEye);
    vec3 above = skyColour(d);
    // Behind the wall of water there is only dark, once it has gone from the picture; the sky stays until the floor is glass.
    float sky = 1.0 - uGlass;
    float a = max(dot(d.xz, d.xz), 1.0e-6), b = dot(uEye.xz, d.xz), c = dot(uEye.xz, uEye.xz) - PIT * PIT;
    if (c < 0.0) above = mix(rockColour(d), above, smoothstep(-8.0, 8.0, uEye.y + d.y * (-b + sqrt(b * b - a * c)) / a) * sky);
    else above = mix(rockColour(d), above, sky);
    // Past the edge of the surveyed floor the distance takes the colour of the sky over it.
    vec3 haze = mix(rockColour(d), skyColour(vec3(d.x, 0.0, d.z)), exp(d.y * 9.0) * sky * (1.0 - uSea));
    gl_FragColor = vec4(mix(d.y < 0.0 ? haze : above, rockColour(d), uUnder), 1.0);
  }
`;

const FLOOR_FRAGMENT = `
  ${LIGHT}
  uniform float uGlass;
  varying vec3 vAt;
  void main() {
    vec3 v = normalize(uEye - vAt);
    float far = distance(uEye, vAt);
    float fine = exp(-far / 26.0);
    vec2 p = vAt.xz;
    float h = fbm(p * 0.09) * 1.2 + fbm(p * 0.7) * 0.22 + fine * fbm(p * 5.0) * 0.05;
    vec2 e = vec2(0.12 + far * 0.004, 0.0);
    float hx = fbm((p + e.xy) * 0.09) * 1.2 + fbm((p + e.xy) * 0.7) * 0.22 + fine * fbm((p + e.xy) * 5.0) * 0.05;
    float hz = fbm((p + e.yx) * 0.09) * 1.2 + fbm((p + e.yx) * 0.7) * 0.22 + fine * fbm((p + e.yx) * 5.0) * 0.05;
    vec3 n = normalize(vec3(h - hx, e.x * 1.4, h - hz));
    float puddle = smoothstep(0.62, 0.40, fbm(p * 0.045 + 3.0));
    vec3 mud = vec3(0.17, 0.155, 0.13) * (0.6 + 0.7 * fbm(p * 0.35));
    vec3 c = lit(vAt, n, v, mud * mix(1.0, 0.5, puddle), 0.12);
    float fresnel = 0.03 + 0.97 * pow(1.0 - max(v.y, 0.0), 5.0);
    vec3 r = reflect(-v, normalize(mix(n, vec3(0.0, 1.0, 0.0), 0.94)));
    c += puddle * fresnel * around(vAt, vec3(r.x, abs(r.y), r.z)) * 0.8;
    c = misted(c, vAt);
    float out_ = length(p);
    float pane = 0.05 + 0.5 * pow(1.0 - abs(v.y), 3.0);
    vec3 glass = vec3(0.010, 0.040, 0.052) * pane * 5.0 * smoothstep(PIT * 1.02, PIT * 0.3, out_);
    float keep = 1.0 - uGlass;
    // Added light for the glass over what is under it, and the mud over that as far as it is left.
    gl_FragColor = vec4(c * keep + glass * uGlass * 0.55, keep);
  }
`;

const WELL_VERTEX = `
  attribute vec3 aFrom;
  attribute vec3 aTo;
  attribute vec4 aHow; // radius, metres along at each end, 0 pipe or 1 an interval that bore oil or gas, 2 a line that marks a depth
  uniform float uPixel;
  uniform float uDrilled;
  uniform vec3 uEye;
  varying vec3 vNormal;
  varying vec3 vAt;
  varying float vMd;
  varying float vKind;
  varying float vThin;
  void main() {
    vec3 axis = normalize(aTo - aFrom);
    vec3 side = normalize(abs(axis.y) > 0.9 ? cross(axis, vec3(1.0, 0.0, 0.0)) : cross(axis, vec3(0.0, 1.0, 0.0)));
    vec3 other = cross(axis, side);
    float s = position.y;
    float to = aHow.w > 0.5 ? 1.0 : clamp((uDrilled - aHow.y) / max(aHow.z - aHow.y, 0.01), 0.0, 1.0);
    s *= to;
    vec3 middle = mix(aFrom, aTo, s);
    float far = distance(uEye, middle);
    float least = (aHow.w > 1.5 ? 0.5 : aHow.w > 0.5 ? 2.3 : 0.95) * uPixel * far;
    vThin = min(1.0, aHow.x / least);
    float r = to > 0.0 ? max(aHow.x, least) : 0.0;
    vNormal = side * normal.x + other * normal.z;
    vAt = middle + r * (side * position.x + other * position.z);
    vMd = mix(aHow.y, aHow.z, s);
    vKind = aHow.w;
    gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.0);
  }
`;

const WELL_FRAGMENT = `
  ${LIGHT}
  uniform float uDrilled;
  uniform float uLit;
  uniform float uGlass;
  varying vec3 vNormal;
  varying vec3 vAt;
  varying float vMd;
  varying float vKind;
  varying float vThin;
  void main() {
    vec3 n = normalize(vNormal), v = normalize(uEye - vAt);
    float facing = max(dot(n, v), 0.0);
    vec3 c;
    if (vKind > 1.5) c = vec3(0.012, 0.030, 0.040) * uGlass;
    else if (vKind > 0.5) c = vec3(3.4, 1.45, 0.30) * uLit * (0.6 + 0.4 * facing) * step(vMd, uDrilled);
    else {
      // Bright where the bit has only just been, then cooling to steel.
      float fresh = max(uDrilled - vMd, 0.0);
      vec3 steel = mix(vec3(0.05, 0.09, 0.12), vec3(0.17, 0.27, 0.33), facing);
      steel *= mix(1.0, 0.8, uLit);
      c = steel + vec3(1.0, 0.62, 0.26) * (4.5 * exp(-fresh / 38.0) + 0.5 * exp(-fresh / 260.0)) * (1.0 - uLit);
      c += vec3(1.0, 0.8, 0.55) * pow(facing, 24.0) * 0.25 * step(0.99, vThin);
    }
    float far = distance(uEye, vAt);
    // The nearer wells stand out from the farther.
    if (vKind < 0.5) c *= clamp(1.9 - far / max(distance(uEye, vec3(0.0, vAt.y, 0.0)), 1.0), 0.28, 1.7) * (far > 900.0 ? 1.0 : 0.9);
    gl_FragColor = vec4(c, 1.0);
  }
`;

/** Lines of equal height, each about a pixel wide at any distance: every `step` metres, and stronger every fifth. */
const CONTOURS = `
  float contour(float y, float step_) {
    float at = y / step_;
    float wide = max(fwidth(at), 1.0e-5);
    float line = 1.0 - smoothstep(0.6, 1.5, abs(fract(at + 0.5) - 0.5) / wide);
    // Lines closer together than a few pixels would only be a grey.
    return line * smoothstep(0.45, 0.12, wide);
  }
  float contours(float y, float step_) { return 0.42 * contour(y, step_) + contour(y, step_ * 5.0); }
`;

const RELIEF_FRAGMENT = `
  ${LIGHT}
  ${CONTOURS}
  uniform float uGlass;
  uniform float uBare;
  varying vec3 vAt;
  varying vec3 vNormal;
  void main() {
    float out_ = length(vAt.xz);
    vec3 n = normalize(vNormal), v = normalize(uEye - vAt);
    float edge = smoothstep(${num(RELIEF_HALF * 0.985)}, ${num(RELIEF_HALF * 0.70)}, out_) * uBare;
    // The last of the dusk, low from the west, and the sky.
    float west = max(0.0, dot(n, normalize(vec3(-0.88, 0.10, -0.46))));
    vec3 mud = mix(vec3(0.20, 0.19, 0.17), vec3(0.075, 0.13, 0.19), smoothstep(-330.0, -620.0, vAt.y));
    vec3 c = mud * (vec3(5.6, 3.5, 2.2) * west + vec3(0.06, 0.12, 0.22));
    c += vec3(0.010, 0.030, 0.038) * contours(vAt.y, 20.0);
    float grazing = pow(1.0 - abs(dot(n, v)), 3.0);
    // Turned to glass it is only its lines, and brighter where it is steep or seen edge on.
    float steep = smoothstep(0.02, 0.22, length(n.xz));
    vec3 glass = vec3(0.05, 0.19, 0.23) * (contours(vAt.y, 20.0) * 0.55 + 0.05 + 0.22 * steep + 0.10 * grazing);
    float keep = (1.0 - uGlass) * edge;
    gl_FragColor = vec4(c * keep + glass * uGlass * edge, keep);
  }
`;

const SAND_FRAGMENT = `
  ${LIGHT}
  ${CONTOURS}
  uniform float uSand;
  varying vec3 vAt;
  varying vec3 vNormal;
  varying float vIn;
  void main() {
    if (vIn < 0.0) discard;
    vec3 n = normalize(vNormal), v = normalize(uEye - vAt);
    // It lights outwards from under the platform.
    float lit = smoothstep(0.0, 1.0, (uSand * 4.2 - 0.001 * length(vAt.xz)) / 0.7);
    float grain = 0.75 + 0.5 * fbm(vAt.xz * 0.02);
    float grazing = pow(1.0 - abs(dot(n, v)), 2.0);
    float rim = exp(-vIn / 30.0);
    vec3 c = vec3(0.60, 0.27, 0.065) * (0.17 * grain + 0.22 * grazing + 0.75 * contours(vAt.y, 20.0) + 0.7 * rim);
    gl_FragColor = vec4(c * lit, 0.0);
  }
`;

const LAMP_VERTEX = `
  attribute vec2 aHow; // red, size
  uniform float uPixel;
  uniform vec3 uEye;
  uniform float uTime;
  varying vec3 vColour;
  void main() {
    float far = distance(uEye, position);
    float across = 0.55 * aHow.y / (far * uPixel);
    float size = clamp(across, 1.6, 26.0);
    float beat = aHow.x > 0.5 ? 0.35 + 0.65 * smoothstep(0.55, 0.95, sin(uTime * 2.4)) : 1.0;
    vColour = mix(vec3(9.0, 5.2, 2.1), vec3(11.0, 0.7, 0.35), aHow.x) * min(1.0, pow(across / 1.6, 0.9)) * beat;
    gl_PointSize = size;
    // A little towards the camera, clear of what it hangs from.
    gl_Position = projectionMatrix * viewMatrix * vec4(position + (uEye - position) / far * 0.6, 1.0);
  }
`;

const LAMP_FRAGMENT = `
  varying vec3 vColour;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    gl_FragColor = vec4(vColour * smoothstep(1.0, 0.3, d), 1.0);
  }
`;

/** A length of pipe standing on y 0 to 1 with a radius of 1; with `caps` its ends are half balls, their height in `aCap`. */
function pipeShape(sides: number, caps: boolean): THREE.InstancedBufferGeometry {
  const at: number[] = [];
  const cap: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  const steps = caps ? [[0, -1], [0, -0.7], [0, 0], [1, 0], [1, 0.7], [1, 1]] : [[0, 0], [1, 0]];
  for (const [s, lift] of steps as [number, number][]) {
    const r = Math.sqrt(1 - lift * lift);
    for (let i = 0; i <= sides; i++) {
      const turn = (2 * Math.PI * i) / sides;
      at.push(r * Math.cos(turn), s, r * Math.sin(turn));
      cap.push(lift);
      normal.push(r * Math.cos(turn), lift, r * Math.sin(turn));
    }
  }
  for (let row = 0; row < steps.length - 1; row++) {
    for (let i = 0; i < sides; i++) {
      const a = row * (sides + 1) + i;
      const b = a + sides + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const shape = new THREE.InstancedBufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  shape.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  if (caps) shape.setAttribute('aCap', new THREE.Float32BufferAttribute(cap, 1));
  shape.setIndex(index);
  return shape;
}

function pipeMesh(from: Float32Array, to: Float32Array, how: Float32Array, sides: number, caps: boolean, material: THREE.ShaderMaterial): THREE.Mesh {
  const shape = pipeShape(sides, caps);
  shape.setAttribute('aFrom', new THREE.InstancedBufferAttribute(from, 3));
  shape.setAttribute('aTo', new THREE.InstancedBufferAttribute(to, 3));
  shape.setAttribute('aHow', new THREE.InstancedBufferAttribute(how, 4));
  shape.instanceCount = how.length / 4;
  const mesh = new THREE.Mesh(shape, material);
  mesh.frustumCulled = false;
  return mesh;
}

export function steelMesh(pipes: readonly Pipe[], caps: boolean, shared: Shared): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    vertexShader: caps ? 'attribute float aCap;\n' + ROUND_VERTEX.replace('CAP)', 'aCap)') : ROUND_VERTEX.replace(' + axis * CAP', ''),
    fragmentShader: STEEL_FRAGMENT, uniforms: { ...shared }, side: THREE.DoubleSide,
  });
  return pipeMesh(
    new Float32Array(pipes.flatMap((p) => [...p.a])), new Float32Array(pipes.flatMap((p) => [...p.b])),
    new Float32Array(pipes.flatMap((p, i) => [p.ra, p.rb, p.finish, (i * 0.618) % 1])), caps ? 12 : 16, caps, material,
  );
}

export interface Strand {
  readonly a: Vec3;
  readonly b: Vec3;
  readonly radius: number;
  readonly from: number;
  readonly to: number;
  /** 0 pipe, 1 an interval reported to bear oil or gas, 2 a line that marks a depth. */
  readonly kind: number;
}

export function wellMesh(strands: readonly Strand[], shared: Shared, glass: THREE.IUniform<number>): THREE.Mesh {
  const material = new THREE.ShaderMaterial({ vertexShader: WELL_VERTEX, fragmentShader: WELL_FRAGMENT, uniforms: { ...shared, uGlass: glass }, side: THREE.DoubleSide });
  return pipeMesh(
    new Float32Array(strands.flatMap((s) => [...s.a])), new Float32Array(strands.flatMap((s) => [...s.b])),
    new Float32Array(strands.flatMap((s) => [s.radius, s.from, s.to, s.kind])), 8, false, material,
  );
}

export function boxMesh(boxes: readonly Box[], shared: Shared): THREE.Mesh {
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const shape = new THREE.InstancedBufferGeometry();
  shape.setAttribute('position', cube.getAttribute('position'));
  shape.setAttribute('normal', cube.getAttribute('normal'));
  shape.setIndex(cube.getIndex());
  shape.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(boxes.flatMap((b) => [...b.at])), 3));
  shape.setAttribute('aHalf', new THREE.InstancedBufferAttribute(new Float32Array(boxes.flatMap((b) => [...b.half, b.finish])), 4));
  shape.instanceCount = boxes.length;
  const mesh = new THREE.Mesh(shape, new THREE.ShaderMaterial({ vertexShader: BOX_VERTEX, fragmentShader: BOX_FRAGMENT, uniforms: { ...shared }, side: THREE.DoubleSide }));
  mesh.frustumCulled = false;
  return mesh;
}

export function lampPoints(lamps: readonly Lamp[], shared: Shared): THREE.Points {
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(lamps.flatMap((l) => [...l.at]), 3));
  shape.setAttribute('aHow', new THREE.Float32BufferAttribute(lamps.flatMap((l) => [l.red, l.size]), 2));
  const points = new THREE.Points(shape, new THREE.ShaderMaterial({
    vertexShader: LAMP_VERTEX, fragmentShader: LAMP_FRAGMENT, uniforms: { ...shared }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  points.frustumCulled = false;
  points.renderOrder = 3;
  return points;
}

/** Rings of points round the platform: close together near it, then the wall of the cut, then out to the horizon. */
export function seaMesh(waves: readonly Wave[], shared: Shared): THREE.Mesh {
  const around = 512;
  const rings: [number, number][] = [];
  for (let r = 1; r < PIT_R; r += r < 60 ? 6 : 2.6) rings.push([r, 0]);
  for (let i = 0; i <= 48; i++) rings.push([PIT_R, i / 48]);
  for (let r = PIT_R + 6; r < 40000; r *= r < 700 ? 1.02 : 1.09) rings.push([r, 1]);
  const at = new Float32Array(rings.length * (around + 1) * 3);
  const wall = new Float32Array(rings.length * (around + 1));
  const index = new Uint32Array((rings.length - 1) * around * 6);
  let k = 0;
  rings.forEach(([r, w], row) => {
    for (let i = 0; i <= around; i++) {
      const n = row * (around + 1) + i;
      const turn = (2 * Math.PI * (i % around)) / around;
      at.set([r * Math.cos(turn), 0, r * Math.sin(turn)], n * 3);
      wall[n] = w;
      if (row < rings.length - 1 && i < around) {
        index.set([n, n + 1, n + around + 1, n + 1, n + around + 2, n + around + 1], k);
        k += 6;
      }
    }
  });
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.BufferAttribute(at, 3));
  shape.setAttribute('aWall', new THREE.BufferAttribute(wall, 1));
  shape.setIndex(new THREE.BufferAttribute(index, 1));
  const mesh = new THREE.Mesh(shape, new THREE.ShaderMaterial({
    vertexShader: SEA_VERTEX, fragmentShader: SEA_FRAGMENT, side: THREE.DoubleSide, transparent: true,
    uniforms: { ...shared, uWaves: { value: waves.map((w) => new THREE.Vector4(w.kx, w.kz, w.speed, w.height)) }, uPhases: { value: waves.map((w) => w.phase) } },
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
}

export function floorMesh(shared: Shared, glass: THREE.IUniform<number>): THREE.Mesh {
  const shape = new THREE.CircleGeometry(PIT_R + 25, 128).rotateX(-Math.PI / 2).translate(0, FLOOR_Y, 0);
  const mesh = new THREE.Mesh(shape, new THREE.ShaderMaterial({
    vertexShader: 'varying vec3 vAt; void main() { vAt = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: FLOOR_FRAGMENT, uniforms: { ...shared, uGlass: glass }, side: THREE.DoubleSide, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthWrite: true,
    // The surveyed floor is laid over this one at the same height.
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 8,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

/** A square sheet of points, `side` a side, with its own normals. `y` gives the height of a column and a row. */
function sheetShape(side: number, x0: number, z0: number, step: number, y: (column: number, row: number) => number): THREE.BufferGeometry {
  const at = new Float32Array(side * side * 3);
  const index = new Uint32Array((side - 1) ** 2 * 6);
  let k = 0;
  for (let row = 0; row < side; row++) {
    for (let column = 0; column < side; column++) {
      const n = row * side + column;
      at.set([x0 + column * step, y(column, row), z0 + row * step], n * 3);
      if (row === side - 1 || column === side - 1) continue;
      index.set([n, n + side, n + 1, n + 1, n + side, n + side + 1], k);
      k += 6;
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.BufferAttribute(at, 3));
  shape.setIndex(new THREE.BufferAttribute(index, 1));
  shape.computeVertexNormals();
  return shape;
}

/** The surveyed sea floor for 16 km each way, brought level with the flat floor at the platform's foot. */
export function reliefMesh(heights: Float32Array, shared: Shared, glass: THREE.IUniform<number>, bare: THREE.IUniform<number>): THREE.Mesh {
  const step = (2 * RELIEF_HALF) / (RELIEF_SIDE - 1);
  const shape = sheetShape(RELIEF_SIDE, -RELIEF_HALF, -RELIEF_HALF, step, (column, row) => {
    const out = Math.hypot(column * step - RELIEF_HALF, row * step - RELIEF_HALF);
    const own = Math.min(1, Math.max(0, (out - PIT_R - 90) / 500));
    return FLOOR_Y + (heights[row * RELIEF_SIDE + column]! - FLOOR_Y) * own * own * (3 - 2 * own);
  });
  const mesh = new THREE.Mesh(shape, new THREE.ShaderMaterial({
    vertexShader: 'varying vec3 vAt; varying vec3 vNormal; void main() { vAt = position; vNormal = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: RELIEF_FRAGMENT, uniforms: { ...shared, uGlass: glass, uBare: bare }, side: THREE.DoubleSide, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthWrite: false,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

/** The bowl the sand lies in, as far as the wells that reached it stand round it. */
export function sandMesh(sand: Sand, shared: Shared, lit: THREE.IUniform<number>): THREE.Mesh {
  const xs = sand.round.map((p) => p[0]);
  const zs = sand.round.map((p) => p[1]);
  const [x0, z0] = [Math.min(...xs), Math.min(...zs)];
  const side = 121;
  const step = Math.max(Math.max(...xs) - x0, Math.max(...zs) - z0) / (side - 1);
  const shape = sheetShape(side, x0, z0, step, (column, row) => sand.at(x0 + column * step, z0 + row * step));
  shape.setAttribute('aIn', new THREE.BufferAttribute(Float32Array.from({ length: side * side }, (_, n) => inside(sand.round, x0 + (n % side) * step, z0 + Math.floor(n / side) * step)), 1));
  const mesh = new THREE.Mesh(shape, new THREE.ShaderMaterial({
    vertexShader: 'attribute float aIn; varying float vIn; varying vec3 vAt; varying vec3 vNormal; void main() { vIn = aIn; vAt = position; vNormal = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: SAND_FRAGMENT, uniforms: { ...shared, uSand: lit }, side: THREE.DoubleSide, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthWrite: false,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 0.4;
  return mesh;
}

export function backMesh(shared: Shared, unproject: THREE.IUniform<THREE.Matrix4>, glass: THREE.IUniform<number>): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main() { vUv = 0.5 * position.xy + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: BACK_FRAGMENT, uniforms: { ...shared, uUnproject: unproject, uGlass: glass }, depthTest: false, depthWrite: false,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return mesh;
}

export { GLOWERS };
