/** What is behind and around: the stars where they are, and the wind rushing by on the way out from the Sun. */

import * as THREE from 'three';

const STARS_VERTEX = `
  attribute float aMagnitude;
  uniform float uScale;
  varying float vLight;
  void main() {
    vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0);
    gl_Position = p.xyww;
    float light = pow(10.0, -0.4 * (aMagnitude - 1.8));
    gl_PointSize = uScale * clamp(1.1 + 1.5 * pow(light, 0.4), 1.2, 4.5);
    vLight = clamp(1.3 * pow(light, 0.75), 0.05, 3.0);
  }
`;
const STARS_FRAGMENT = `
  uniform float uBright;
  varying float vLight;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    gl_FragColor = vec4(vec3(0.86, 0.91, 1.0) * vLight * uBright * smoothstep(1.0, 0.15, r), 1.0);
  }
`;

/** A box of streaks that goes with the camera, each let in again at the front as it leaves at the back. */
const RUSH_VERTEX = `
  attribute vec3 aSeed;
  attribute float aEnd;
  uniform float uRun;
  uniform float uBright;
  uniform float uLength;
  varying vec3 vColour;
  void main() {
    vec3 p = fract(aSeed + vec3(-uRun, 0.0, 0.0)) - 0.5;
    p.x += aEnd * uLength;
    float edge = smoothstep(0.5, 0.3, length(p));
    float near = length(p.yz);
    vColour = vec3(1.0, 0.74, 0.42) * uBright * edge * smoothstep(0.015, 0.08, near) * (1.0 - aEnd) * (0.3 + 0.7 * fract(aSeed.y * 91.7));
    gl_Position = projectionMatrix * viewMatrix * vec4(p * 2.0 + cameraPosition, 1.0);
  }
`;
const PLAIN_FRAGMENT = 'varying vec3 vColour; void main() { gl_FragColor = vec4(vColour, 1.0); }';
const RUSH_COUNT = 2600;

export class Space {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.001, 10);
  private readonly stars: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly rush: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;

  static async load(base: string): Promise<Space> {
    const response = await fetch(`${base}sun/stars.bin`);
    if (!response.ok) throw new Error(`stars.bin: ${response.status}`);
    return new Space(new Int16Array(await response.arrayBuffer()));
  }

  private constructor(packed: Int16Array) {
    const count = packed.length / 4;
    const at = new Float32Array(count * 3);
    const magnitudes = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const v = new THREE.Vector3(packed[i * 4], packed[i * 4 + 1], packed[i * 4 + 2]).normalize();
      v.toArray(at, i * 3);
      magnitudes[i] = packed[i * 4 + 3] / 100;
    }
    const glow = { blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true } as const;
    const sky = new THREE.BufferGeometry();
    sky.setAttribute('position', new THREE.BufferAttribute(at, 3));
    sky.setAttribute('aMagnitude', new THREE.BufferAttribute(magnitudes, 1));
    this.stars = new THREE.Points(sky, new THREE.ShaderMaterial({ vertexShader: STARS_VERTEX, fragmentShader: STARS_FRAGMENT, uniforms: { uScale: { value: 1 }, uBright: { value: 1 } }, ...glow }));
    const seeds = new Float32Array(RUSH_COUNT * 6);
    const ends = new Float32Array(RUSH_COUNT * 2);
    for (let i = 0; i < RUSH_COUNT; i++) {
      // Roberts's evenly spread sequence in three dimensions: no chance in it, so the same streaks every time.
      const seed = [0.8191725134, 0.6710436067, 0.5497004779].map((a) => (0.5 + a * (i + 1)) % 1);
      seeds.set([...seed, ...seed], i * 6);
      ends[i * 2 + 1] = 1;
    }
    const rush = new THREE.BufferGeometry();
    rush.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RUSH_COUNT * 6), 3));
    rush.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
    rush.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1));
    this.rush = new THREE.LineSegments(rush, new THREE.ShaderMaterial({ vertexShader: RUSH_VERTEX, fragmentShader: PLAIN_FRAGMENT, uniforms: { uRun: { value: 0 }, uBright: { value: 0 }, uLength: { value: 0.1 } }, ...glow }));
    this.stars.frustumCulled = this.rush.frustumCulled = false;
    this.scene.add(this.stars, this.rush);
  }

  /** `rush` is how bright the streaks are, `run` how many boxes of them have gone by. */
  draw(renderer: THREE.WebGLRenderer, turn: THREE.Quaternion, fovDeg: number, aspect: number, stars: number, rush: number, run: number, height: number): void {
    const { camera } = this;
    camera.quaternion.copy(turn);
    camera.fov = fovDeg;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    this.stars.visible = stars > 0;
    this.stars.material.uniforms.uBright.value = stars;
    this.stars.material.uniforms.uScale.value = Math.max(1, height / 800);
    this.rush.visible = rush > 0;
    this.rush.material.uniforms.uBright.value = rush;
    this.rush.material.uniforms.uRun.value = run % 1;
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(this.scene, camera);
    renderer.autoClear = autoClear;
  }

  dispose(): void {
    for (const each of [this.stars, this.rush]) {
      each.geometry.dispose();
      each.material.dispose();
    }
  }
}
