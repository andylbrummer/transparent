/**
 * The wave as it is in the rock: spheres that grow out of each earthquake, drawn by adding up the light of its crest along
 * every line of sight through the simulated block. A shell is brightest at its edge, where the line runs along it, so it
 * reads as a ball; and the simulation bends it and sends it back off the surface, so it is not quite one. Drawn at half the
 * picture's size, for each line takes many readings, and laid over the place.
 */

import * as THREE from 'three';
import { BLOCK_EAST, CELL_KM, LAYERS, WAVE_GLSL } from './wave';

const STEPS = 64;
/** The fastest the wave goes in the block, km/s: how far out there can be anything to add up. */
const FASTEST = 4.6;

const VERTEX = `
  varying vec2 vAt;
  void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const MARCH = `
  precision highp float;
  uniform vec3 uEye;
  uniform mat4 uUnproject;
  uniform float uReach;
  varying vec2 vAt;
  ${WAVE_GLSL}
  void main() {
    vec4 far = uUnproject * vec4(vAt, 1.0, 1.0);
    vec3 way = normalize(far.xyz / far.w - uEye);
    // Where the line is in the block, and within what the first wave can have reached.
    vec3 low = vec3(${(BLOCK_EAST - 100).toFixed(1)}, ${(-LAYERS * CELL_KM).toFixed(1)}, -100.0), high = vec3(${(BLOCK_EAST + 100).toFixed(1)}, 0.0, 100.0);
    vec3 a = (low - uEye) / way, b = (high - uEye) / way;
    vec3 near3 = min(a, b), far3 = max(a, b);
    vec3 to = uShocks[0] - uEye;
    float mid = dot(to, way), off2 = dot(to, to) - mid * mid, half2 = uReach * uReach - off2;
    if (half2 <= 0.0) { gl_FragColor = vec4(0.0); return; }
    float from = max(max(max(near3.x, near3.y), near3.z), max(0.0, mid - sqrt(half2)));
    float till = min(min(min(far3.x, far3.y), far3.z), mid + sqrt(half2));
    if (till <= from) { gl_FragColor = vec4(0.0); return; }
    float stride = (till - from) / ${STEPS.toFixed(1)};
    float start = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec3 light = vec3(0.0);
    for (int i = 0; i < ${String(STEPS)}; i++) {
      float t = from + (float(i) + start) * stride;
      vec3 at = uEye + way * t;
      float u = max(0.0, crest(at) - 0.35);
      // The camera may be inside one as it goes by: near the eye it is let through.
      float shine = u * u * smoothstep(2.0, 14.0, t);
      light += shine * mix(vec3(0.16, 0.62, 1.0), vec3(0.30, 0.24, 1.0), clamp(-at.y / 40.0, 0.0, 1.0));
    }
    gl_FragColor = vec4(light * stride * 0.0022, 1.0);
  }
`;
const LAY = 'uniform sampler2D uLight; varying vec2 vAt; void main() { gl_FragColor = vec4(texture2D(uLight, 0.5 + 0.5 * vAt).rgb, 0.0); }';

export class Shells {
  private readonly target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private readonly camera = new THREE.Camera();
  private readonly march: THREE.ShaderMaterial;
  private readonly lay: THREE.ShaderMaterial;
  private readonly quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor(private readonly renderer: THREE.WebGLRenderer, wave: Record<string, THREE.IUniform>) {
    const flat = { vertexShader: VERTEX, depthTest: false, depthWrite: false } as const;
    this.march = new THREE.ShaderMaterial({ ...flat, fragmentShader: MARCH, uniforms: { ...wave, uEye: { value: new THREE.Vector3() }, uUnproject: { value: new THREE.Matrix4() }, uReach: { value: 0 } } });
    this.lay = new THREE.ShaderMaterial({ ...flat, fragmentShader: LAY, uniforms: { uLight: { value: this.target.texture } }, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.march);
    this.quad.frustumCulled = false;
  }

  /** Adds up the light, `seconds` into the first wave. Before the place is drawn, for it needs a target of its own. */
  gather(camera: THREE.PerspectiveCamera, seconds: number, size: THREE.Vector2): void {
    const { march, target } = this;
    const [wide, tall] = [Math.ceil(size.x / 2), Math.ceil(size.y / 2)];
    if (target.width !== wide || target.height !== tall) target.setSize(wide, tall);
    camera.updateMatrixWorld();
    (march.uniforms.uEye.value as THREE.Vector3).setFromMatrixPosition(camera.matrixWorld);
    (march.uniforms.uUnproject.value as THREE.Matrix4).multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    march.uniforms.uReach.value = 4 + FASTEST * seconds;
    this.draw(march, target);
  }

  /** Lays it over what is drawn. */
  over(): void {
    const { renderer } = this;
    const { autoClear } = renderer;
    renderer.autoClear = false;
    this.draw(this.lay, renderer.getRenderTarget());
    renderer.autoClear = autoClear;
  }

  private draw(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    const { renderer } = this;
    const before = renderer.getRenderTarget();
    this.quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(this.quad, this.camera);
    renderer.setRenderTarget(before);
  }

  dispose(): void {
    for (const each of [this.target, this.march, this.lay, this.quad.geometry]) each.dispose();
  }
}
