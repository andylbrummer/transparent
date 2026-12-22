/** Small helpers for simulations that live in textures: a pass draws one full screen of texels into a target. */

import * as THREE from 'three';

const TRIANGLE_VERTEX = `
  void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/** One triangle that covers the whole target. */
export function screenTriangle(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  return geometry;
}

export type Uniforms = Record<string, THREE.IUniform>;

/** Runs fragment shaders over whole targets, and gives back the renderer as it was. */
export class Passes {
  private readonly geometry = screenTriangle();
  private readonly mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(this.geometry);
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly materials: THREE.Material[] = [];

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  material(fragmentShader: string, uniforms: Uniforms): THREE.ShaderMaterial {
    const material = new THREE.ShaderMaterial({ vertexShader: TRIANGLE_VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false });
    this.materials.push(material);
    return material;
  }

  run(material: THREE.Material, target: THREE.WebGLRenderTarget | null): void {
    const { renderer } = this;
    const before = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    this.mesh.material = material;
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(before);
    renderer.autoClear = autoClear;
  }

  dispose(): void {
    this.geometry.dispose();
    for (const material of this.materials) material.dispose();
  }
}

/** A target of half floats, read texel by texel, or if `smooth` blended and shrunk like a picture. */
export function field(width: number, height: number, smooth = false): THREE.WebGLRenderTarget {
  const target = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: smooth ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter,
    magFilter: smooth ? THREE.LinearFilter : THREE.NearestFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    depthBuffer: false,
    generateMipmaps: smooth,
    anisotropy: smooth ? 8 : 1,
  });
  return target;
}
