/** The light that spills from what is bright: the scene drawn in high range, its bright parts blurred wide and laid over it. */

import * as THREE from 'three';

const VERTEX = 'varying vec2 vUv; void main() { vUv = 0.5 * position.xy + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const LEVELS = 5;
/** Samples a pixel. Four look the same in motion, and cost up to a third of the frame on a laptop's own graphics. */
export const SAMPLES = 2;

const SHRINK = `
  uniform sampler2D uFrom;
  uniform vec2 uTexel;
  uniform float uFirst;
  varying vec2 vUv;
  void main() {
    vec3 c = 0.25 * (texture2D(uFrom, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(uFrom, vUv + uTexel * vec2(1.0, -1.0)).rgb
      + texture2D(uFrom, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(uFrom, vUv + uTexel * vec2(1.0, 1.0)).rgb);
    if (uFirst > 0.5) {
      c = min(c, vec3(12.0));
      float bright = max(c.r, max(c.g, c.b));
      c *= max(0.0, bright - 0.7) / max(bright, 1.0e-4);
    }
    gl_FragColor = vec4(c, 1.0);
  }
`;
const GROW = `
  uniform sampler2D uFrom;
  uniform vec2 uTexel;
  varying vec2 vUv;
  void main() {
    vec3 c = 4.0 * texture2D(uFrom, vUv).rgb;
    for (int i = 0; i < 4; i++) {
      vec2 way = i == 0 ? vec2(1.0, 0.0) : i == 1 ? vec2(-1.0, 0.0) : i == 2 ? vec2(0.0, 1.0) : vec2(0.0, -1.0);
      c += 2.0 * texture2D(uFrom, vUv + uTexel * way).rgb;
      c += texture2D(uFrom, vUv + uTexel * (way + vec2(way.y, -way.x))).rgb;
    }
    gl_FragColor = vec4(c / 16.0, 1.0);
  }
`;
const FINISH = `
  uniform sampler2D uScene;
  uniform sampler2D uGlow;
  uniform float uStrength;
  uniform float uDark;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(uScene, vUv).rgb + uStrength * texture2D(uGlow, vUv).rgb;
    // Filmic shoulder (Narkowicz 2015, after ACES).
    c = clamp(c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
    vec2 off = vUv - 0.5;
    c *= (1.0 - 0.55 * dot(off, off)) * (1.0 - uDark);
    // Half a step of noise, so the dark gradients do not band.
    float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    gl_FragColor = vec4(pow(c, vec3(1.0 / 2.2)) + grain / 255.0, 1.0);
  }
`;

export class Glow {
  private readonly scene: THREE.WebGLRenderTarget;
  private readonly down: THREE.WebGLRenderTarget[];
  private readonly shrink: THREE.ShaderMaterial;
  private readonly grow: THREE.ShaderMaterial;
  private readonly finish: THREE.ShaderMaterial;
  private readonly quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly camera = new THREE.Camera();
  private readonly size = new THREE.Vector2();

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    // Nothing reads the depth once the scene is drawn: it is dropped, not resolved and written out.
    this.scene = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: SAMPLES, resolveDepthBuffer: false });
    this.down = Array.from({ length: LEVELS }, () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
    const material = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, blending: THREE.Blending = THREE.NoBlending): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending, toneMapped: false });
    this.shrink = material(SHRINK, { uFrom: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
    this.grow = material(GROW, { uFrom: { value: null }, uTexel: { value: new THREE.Vector2() } }, THREE.AdditiveBlending);
    this.finish = material(FINISH, { uScene: { value: null }, uGlow: { value: null }, uStrength: { value: 0 }, uDark: { value: 0 } });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.finish);
    this.quad.frustumCulled = false;
  }

  /** Runs `drawScene` with the high-range picture as the target, then puts it, with its glow, on what was the target. `dark` 1 is black. */
  render(strength: number, dark: number, drawScene: () => void): void {
    const { renderer, size } = this;
    const target = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    renderer.getDrawingBufferSize(size);
    if (target) size.set(target.width, target.height);
    this.scene.setSize(size.x, size.y);
    this.down.forEach((each, i) => { each.setSize(Math.max(1, size.x >> (i + 1)), Math.max(1, size.y >> (i + 1))); });
    renderer.setRenderTarget(this.scene);
    drawScene();
    renderer.autoClear = false;
    let from = this.scene;
    this.quad.material = this.shrink;
    this.down.forEach((to, i) => {
      this.shrink.uniforms.uFrom.value = from.texture;
      (this.shrink.uniforms.uTexel.value as THREE.Vector2).set(0.5 / from.width, 0.5 / from.height).multiplyScalar(i === 0 ? 1 : 2);
      this.shrink.uniforms.uFirst.value = i === 0 ? 1 : 0;
      this.pass(to);
      from = to;
    });
    this.quad.material = this.grow;
    for (let i = LEVELS - 1; i > 0; i--) {
      this.grow.uniforms.uFrom.value = this.down[i].texture;
      (this.grow.uniforms.uTexel.value as THREE.Vector2).set(1 / this.down[i].width, 1 / this.down[i].height);
      this.pass(this.down[i - 1]);
    }
    this.quad.material = this.finish;
    this.finish.uniforms.uScene.value = this.scene.texture;
    this.finish.uniforms.uGlow.value = this.down[0].texture;
    this.finish.uniforms.uStrength.value = strength / LEVELS;
    this.finish.uniforms.uDark.value = dark;
    this.pass(target);
    renderer.autoClear = autoClear;
  }

  private pass(to: THREE.WebGLRenderTarget | null): void {
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.quad, this.camera);
  }

  dispose(): void {
    for (const each of [this.scene, ...this.down, this.shrink, this.grow, this.finish, this.quad.geometry]) each.dispose();
  }
}
