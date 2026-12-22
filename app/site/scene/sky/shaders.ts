/** The sky chapter's shaders. Every pixel is a direction (stereographic, so shapes hold true however wide the view), and the maps are read by it. */

export const FULL_SCREEN = 'varying vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** What all share: the eye, and how far the sweep of a new kind of light has come at a place in the picture. */
const EYE = `
  uniform vec3 uAhead;
  uniform vec3 uRight;
  uniform vec3 uUp;
  uniform float uHalf;
  uniform float uAspect;
  uniform float uSwept;
  float sweepAt(vec2 at) {
    float edge = mix(-1.3, 1.3, uSwept);
    return (edge - at.x - 0.16 * at.y) * uAspect;
  }
`;

const DIRECTION = `
  vec3 directionAt(vec2 at) {
    vec2 p = at * vec2(uAspect, 1.0) * uHalf;
    float r2 = dot(p, p);
    return ((4.0 - r2) * uAhead + 4.0 * (p.x * uRight + p.y * uUp)) / (4.0 + r2);
  }
`;

const PROJECT = `
  vec3 project(vec3 to) {
    float depth = dot(to, uAhead);
    float scale = 2.0 / max(1.0 + depth, 0.02) / uHalf;
    return vec3(scale * dot(to, uRight) / uAspect, scale * dot(to, uUp), depth);
  }
`;

export const PICTURES = 4;

export const SKY = `
  precision highp float;
  ${EYE}
  ${DIRECTION}
  uniform sampler2D uUnder;
  uniform sampler2D uOver;
  uniform vec2 uGains;
  uniform vec2 uWidths;
  uniform float uPixel;
  uniform sampler2D uPictures[${PICTURES}];
  uniform vec3 uCentre[${PICTURES}];
  uniform vec3 uEast[${PICTURES}];
  uniform vec3 uNorth[${PICTURES}];
  uniform vec2 uSize[${PICTURES}];
  uniform vec4 uShown;
  uniform vec3 uZenith;
  uniform float uAir;
  uniform sampler2D uPlanck;
  uniform sampler2D uMicrowave;
  uniform vec3 uDipole;
  // How much is shown, times the contrast is raised, the dipole's share, the Milky Way's.
  uniform vec4 uBackground;
  varying vec2 vAt;

  vec2 mapAt(vec3 d) { return vec2(0.5 - atan(d.y, d.x) / 6.2831853, 0.5 + asin(clamp(d.z, -1.0, 1.0)) / 3.14159265); }
  float level(float width) {
    vec2 p = vAt * vec2(uAspect, 1.0) * uHalf;
    return max(0.0, log2(uPixel / (1.0 + 0.25 * dot(p, p)) * width / 6.2831853) - 0.2);
  }
  vec3 light(vec3 display) { return pow(display, vec3(2.2)); }

  // One picture of the tangent plane, soft at its edges.
  vec4 picture(sampler2D image, vec3 d, vec3 centre, vec3 east, vec3 north, vec2 size, float soft) {
    float depth = dot(d, centre);
    vec2 at = vec2(dot(d, east), dot(d, north)) / max(depth, 0.1) / size;
    vec2 inside = 0.5 - abs(at);
    float edge = smoothstep(0.0, soft, min(inside.x, inside.y)) * step(0.1, depth);
    return vec4(light(texture2D(image, vec2(0.5 - at.x, 0.5 + at.y)).rgb), edge);
  }

  // Colder than the mean goes to ink, warmer to white; the mean itself is a dull ember.
  vec3 ember(float x) {
    x = clamp(x, -1.0, 1.0);
    vec3 mean = vec3(0.235, 0.064, 0.032);
    vec3 warm = mix(mean, vec3(1.25, 0.46, 0.09), smoothstep(0.0, 0.5, x));
    warm = mix(warm, vec3(2.1, 1.75, 1.2), smoothstep(0.5, 1.15, x));
    vec3 cold = mix(mean, vec3(0.045, 0.035, 0.16), smoothstep(0.0, 0.45, -x));
    cold = mix(cold, vec3(0.02, 0.09, 0.42), smoothstep(0.4, 1.0, -x));
    return x > 0.0 ? warm : cold;
  }

  void main() {
    vec3 d = normalize(directionAt(vAt));
    vec2 at = mapAt(d);
    vec3 c = vec3(0.0);
    if (uBackground.x < 1.0) {
      float ahead = sweepAt(vAt);
      float over = smoothstep(-0.05, 0.05, ahead);
      vec3 under = uGains.x * light(textureLod(uUnder, at, level(uWidths.x)).rgb);
      vec3 next = uGains.y * light(textureLod(uOver, at, level(uWidths.y)).rgb);
      if (uShown.x > 0.0) {
        vec4 wide = picture(uPictures[0], d, uCentre[0], uEast[0], uNorth[0], uSize[0], 0.2);
        next = mix(next, uGains.y * wide.rgb, wide.a * uShown.x);
        vec4 sword = picture(uPictures[1], d, uCentre[1], uEast[1], uNorth[1], uSize[1], 0.3);
        // Seen this close the wide map is only a blur: it gives way to the plates' own dark.
        next *= 1.0 - 0.94 * uShown.y;
        next = mix(next, 0.8 * sword.rgb, sword.a * uShown.y);
        vec4 nebula = picture(uPictures[2], d, uCentre[2], uEast[2], uNorth[2], uSize[2], 0.2);
        next = mix(next, 1.05 * nebula.rgb, nebula.a * uShown.z);
        vec4 heart = picture(uPictures[3], d, uCentre[3], uEast[3], uNorth[3], uSize[3], 0.14);
        next = mix(next, 0.95 * heart.rgb, heart.a * uShown.w);
      }
      c = mix(under, next, over);
      // The front of the sweep.
      c += (1.0 - uShown.x) * step(uSwept, 0.999) * vec3(0.5, 0.62, 0.8) * exp(-abs(ahead) * 150.0) * 0.45;
      if (uAir > 0.0) {
        float height = max(0.0, dot(d, uZenith));
        // Air: it dims what is low, and glows faintly itself.
        float mass = 1.0 / (height + 0.05);
        c = mix(c, c * exp(-0.16 * mass) + vec3(0.0035, 0.006, 0.013) + vec3(0.02, 0.026, 0.036) * exp(-height * 7.0), uAir);
      }
    }
    if (uBackground.x > 0.0) {
      float planck = (textureLod(uPlanck, at, level(2048.0)).r * 255.0 - 128.0) / 127.0 * PLANCK_FULL;
      float coded = (textureLod(uMicrowave, at, level(1024.0)).r * 255.0 - 128.0) / 127.0;
      float all = MICROWAVE_SOFT * sinh(coded * asinh(MICROWAVE_FULL / MICROWAVE_SOFT));
      float kelvin = 1.0e-6 * (uBackground.z * DIPOLE_UK * dot(d, uDipole) + mix(planck, all, uBackground.w));
      c = mix(c, ember(uBackground.y * kelvin / BACKGROUND_K), uBackground.x);
    }
    gl_FragColor = vec4(c, 1.0);
  }
`;

export const STARS_VERTEX = `
  ${EYE}
  ${PROJECT}
  attribute vec3 tint;
  attribute float magnitude;
  uniform vec3 uZenith;
  uniform float uAir;
  uniform float uScale;
  uniform float uDepth;
  varying vec3 vTint;
  varying vec2 vAt;
  void main() {
    vec3 p = project(position);
    float size = max(2.4, 2.4 + 19.0 * pow(10.0, -0.16 * (magnitude + 1.0)));
    float height = max(0.0, dot(position, uZenith));
    float faint = pow(10.0, -0.2 * max(0.0, magnitude - uDepth));
    vTint = 1.6 * tint * faint * mix(1.0, exp(-0.16 / (height + 0.05)), uAir) * (1.0 + 3.0 * pow(10.0, -0.3 * (magnitude + 0.5)));
    vAt = p.xy;
    gl_PointSize = size * uScale * 1.7;
    gl_Position = p.z < -0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(p.xy, 0.0, 1.0);
  }
`;
export const STARS_FRAGMENT = `
  precision highp float;
  ${EYE}
  // How bright the stars are in the light that gives way, and in the one that comes.
  uniform vec2 uStars;
  varying vec3 vTint;
  varying vec2 vAt;
  void main() {
    vec2 q = 2.0 * gl_PointCoord - 1.0;
    float r2 = dot(q, q);
    float shape = 2.2 * exp(-r2 * 16.0) + 0.16 * exp(-r2 * 4.5) * (1.0 - r2);
    if (r2 > 1.0) discard;
    gl_FragColor = vec4(vTint * shape * mix(uStars.x, uStars.y, smoothstep(-0.05, 0.05, sweepAt(vAt))), 1.0);
  }
`;

export const LINES_VERTEX = `
  ${EYE}
  ${PROJECT}
  attribute vec3 from;
  attribute vec3 to;
  // 1 for Orion's, and its place in the order they are drawn in, 0 to 1.
  attribute vec2 which;
  uniform vec2 uStrength;
  uniform float uDrawn;
  uniform float uPixels;
  uniform float uScale;
  varying float vStrength;
  varying float vAcross;
  void main() {
    vec3 a = project(from);
    vec3 b = project(to);
    vec2 stretch = vec2(uAspect, 1.0) * uPixels * 0.5;
    vec2 along = (b.xy - a.xy) * stretch;
    float len = max(length(along), 1.0e-3);
    vec2 way = along / len;
    float gap = min(0.3 * len, 9.0 * uScale);
    float grown = which.x > 0.5 ? clamp(uDrawn * 3.0 - which.y * 2.0, 0.0, 1.0) : 1.0;
    float reach = gap + (len - 2.0 * gap) * position.x * grown;
    vec2 spot = a.xy * stretch + way * reach + vec2(-way.y, way.x) * position.y * 1.6 * uScale;
    vAcross = position.y;
    vStrength = (which.x > 0.5 ? uStrength.x : uStrength.y) * step(1.0e-3, grown);
    gl_Position = min(a.z, b.z) < 0.0 || vStrength <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(spot / stretch, 0.0, 1.0);
  }
`;
export const LINES_FRAGMENT = `
  precision highp float;
  varying float vStrength;
  varying float vAcross;
  void main() { gl_FragColor = vec4(vec3(0.42, 0.6, 0.95) * vStrength * (1.0 - vAcross * vAcross), 1.0); }
`;

export const GROUND = `
  precision highp float;
  ${EYE}
  ${DIRECTION}
  uniform vec3 uZenith;
  uniform vec3 uEastward;
  uniform vec3 uNorthward;
  uniform sampler2D uSkyline;
  uniform sampler2D uLand;
  uniform vec2 uLandSpan;
  uniform float uPixel;
  uniform float uAir;
  varying vec2 vAt;
  void main() {
    vec3 d = normalize(directionAt(vAt));
    float height = degrees(asin(clamp(dot(d, uZenith), -1.0, 1.0)));
    float turn = fract(atan(dot(d, uEastward), dot(d, uNorthward)) / 6.2831853);
    float top = textureLod(uSkyline, vec2(turn, 0.5), 0.0).r;
    float soft = degrees(uPixel) * 0.8;
    float land = smoothstep(top + soft, top - soft, height);
    if (land <= 0.0) discard;
    float tone = textureLod(uLand, vec2(turn, (max(height, uLandSpan.x + 0.1) - uLandSpan.x) / (uLandSpan.y - uLandSpan.x)), 0.0).r;
    vec3 c = pow(tone, 2.2) * vec3(0.12, 0.165, 0.26);
    c *= mix(0.35, 1.0, smoothstep(-6.0, 3.0, height));
    gl_FragColor = vec4(c, land * uAir);
  }
`;
