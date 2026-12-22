/**
 * The Chicxulub impact at true size where it happened: a published simulation (Collins et al. 2020) cut open along the
 * impactor's path, one of its five published moments at a time.
 *
 * Data: app/public/geo/chicxulub/ (tools/pipeline/generate_chicxulub.py).
 *
 * It is solid rock, so it hides what is behind it: like the land (layers/terrain) it is drawn with a depth of its own,
 * wiped before the next thing that keeps one.
 */

import * as THREE from 'three';
import { LABEL_KIND_ORDER, type LabelGroup } from '../../render/labels';
import { EYE_SHIFT_GLSL, NearEyes } from '../../render/near-eyes';
import { RENDER_ORDER } from '../../render/order';
import { STEREO_BODY_CLASS } from '../../ui/cardboard';
import type { LayerContext, LayerInstance } from '../types';
import { FrameControl } from './control';
import type { FrameKey } from './layer';
import { momentText, parseSurface, placeOnEarth, sectionGeometry, surfaceGeometry, type ChicxulubFrame, type ChicxulubManifest } from './shape';

const PROJECT_GLSL = `
  ${EYE_SHIFT_GLSL}
  vec4 project(vec3 at) {
    vec4 viewPosition = modelViewMatrix * vec4(at, 1.0);
    viewPosition.xyz += uEyeShift;
    vec4 projected = projectionMatrix * viewPosition;
    // A logarithm of the distance, 10 m to 4000 km: the camera's own range leaves no precision here.
    float depth = clamp(log2(max(-viewPosition.z, 10.0) / 10.0) / log2(4.0e5), 0.0, 1.0);
    projected.z = (2.0 * depth - 1.0) * projected.w;
    return projected;
  }
`;

const SECTION_VERTEX = `
  varying vec2 vUv;
  ${PROJECT_GLSL}
  void main() {
    vUv = uv;
    gl_Position = project(position);
  }
`;

const SECTION_FRAGMENT = `
  uniform sampler2D uSection;
  varying vec2 vUv;
  void main() {
    vec4 rock = texture2D(uSection, vUv);
    if (rock.a < 0.5) discard;
    gl_FragColor = vec4(rock.rgb / rock.a, 1.0);
    #include <colorspace_fragment>
  }
`;

const GROUND_VERTEX = `
  attribute float aKelvin;
  varying float vKelvin;
  varying vec3 vNormalEarth;
  ${PROJECT_GLSL}
  void main() {
    vKelvin = aKelvin;
    vNormalEarth = normal;
    gl_Position = project(position);
  }
`;

const GROUND_FRAGMENT = `
  uniform vec3 uColor;
  uniform vec3 uLight;
  uniform float uKelvinShown;
  varying float vKelvin;
  varying vec3 vNormalEarth;
  void main() {
    float lit = 0.35 + 0.65 * max(dot(normalize(vNormalEarth), uLight), 0.0);
    // Hot rock is coloured by its temperature: from dull red at 800 K to yellow at 2500 K. A scale, not its true glow.
    float heat = smoothstep(700.0, 2500.0, vKelvin) * uKelvinShown;
    vec3 glow = mix(vec3(0.55, 0.05, 0.01), vec3(1.0, 0.72, 0.2), heat);
    vec3 color = mix(uColor * lit, glow * (0.6 + 0.4 * lit), smoothstep(600.0, 1000.0, vKelvin) * uKelvinShown);
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

const GROUND_COLOR = 0xe8ce8c;
const IMPACTOR_COLOR = 0xf0f0f0;
const ORDER = RENDER_ORDER.globe + 0.06;

async function fetchSurface(context: LayerContext, frame: ChicxulubFrame): Promise<ArrayBuffer> {
  const file = `geo/chicxulub/surface-${frame.key}.bin`;
  const response = await fetch(context.assetUrl(file));
  if (!response.ok || !response.body) throw new Error(`${file}: HTTP ${response.status}`);
  return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

export async function createChicxulubLayer(context: LayerContext): Promise<LayerInstance> {
  const manifest = await context.fetchJson<ChicxulubManifest>(context.assetUrl('geo/chicxulub/chicxulub.json'));
  const loader = new THREE.TextureLoader();
  // All of them now: a guide's next moment must not wait for its files.
  const [grounds, pictures] = await Promise.all([
    Promise.all(manifest.frames.map(async (frame) => surfaceGeometry(manifest, parseSurface(frame, await fetchSurface(context, frame))))),
    Promise.all(manifest.frames.map(async (frame) => {
      const texture = await loader.loadAsync(context.assetUrl(`geo/chicxulub/section-${frame.key}.png`));
      texture.colorSpace = THREE.SRGBColorSpace;
      // Kinds of rock, not a photograph: the edges stay sharp close by.
      texture.magFilter = THREE.NearestFilter;
      texture.anisotropy = context.renderer.capabilities.getMaxAnisotropy();
      return texture;
    })),
  ]);

  const nearEyes = new NearEyes();
  const group = new THREE.Group();
  group.name = 'chicxulub-impact';
  group.visible = false;
  context.earthRoot.add(group);

  // Light from high in the south, to show the ground's shape; nobody knows the hour.
  const light = placeOnEarth(-60, -100, 0, new THREE.Vector3()).sub(placeOnEarth(0, 0, 0, new THREE.Vector3())).normalize();
  light.add(placeOnEarth(0, 0, 0, new THREE.Vector3()).normalize()).normalize();
  const rock = (color: number, kelvinShown: number): THREE.ShaderMaterial =>
    new THREE.ShaderMaterial({
      vertexShader: GROUND_VERTEX,
      fragmentShader: GROUND_FRAGMENT,
      uniforms: {
        uEyeShift: nearEyes.uEyeShift,
        uColor: { value: new THREE.Color(color) },
        uLight: { value: light },
        uKelvinShown: { value: kelvinShown },
      },
      side: THREE.DoubleSide,
    });
  const groundMaterial = rock(GROUND_COLOR, 1);
  const sectionMaterial = new THREE.ShaderMaterial({
    vertexShader: SECTION_VERTEX,
    fragmentShader: SECTION_FRAGMENT,
    uniforms: { uEyeShift: nearEyes.uEyeShift, uSection: { value: pictures[0] } },
    side: THREE.DoubleSide,
  });
  const bodyMaterial = rock(IMPACTOR_COLOR, 0);
  const bodyShape = new THREE.SphereGeometry(manifest.impactor.radius * 1000, 48, 32);

  const groundMesh = new THREE.Mesh(grounds[0], groundMaterial);
  const section = sectionGeometry(manifest);
  const sectionMesh = new THREE.Mesh(section, sectionMaterial);
  const body = new THREE.Mesh(bodyShape, bodyMaterial);
  placeOnEarth(manifest.impactor.x, 0, manifest.impactor.z, body.position);
  // The section comes last and is always drawn: it wipes the depth the three share.
  for (const [i, mesh] of [groundMesh, body, sectionMesh].entries()) {
    mesh.renderOrder = ORDER + 0.001 * i;
    mesh.frustumCulled = false;
    nearEyes.attach(mesh);
    group.add(mesh);
  }
  sectionMesh.onAfterRender = (renderer) => renderer.clearDepth();

  let visible = false;
  let shown: FrameKey = '20';
  let label: LabelGroup | null = null;
  const control = new FrameControl(context.renderer.domElement.parentElement ?? document.body, manifest.frames, STEREO_BODY_CLASS, show);

  function show(key: FrameKey): void {
    const at = manifest.frames.findIndex((frame) => frame.key === key);
    if (at < 0) throw new Error(`chicxulub: no moment ${key} in the data`);
    shown = key;
    const frame = manifest.frames[at];
    groundMesh.geometry = grounds[at];
    sectionMaterial.uniforms.uSection.value = pictures[at];
    body.visible = frame.seconds === 0;
    control.update(key);
    context.setStatus(`simulation · ${momentText(frame.seconds)}`, 'info');
    label?.remove();
    label = context.addLabels({
      rank: LABEL_KIND_ORDER.indexOf('country') - 0.6,
      style: { fontPx: 12, color: '#ffffff', bold: true },
      frame: 'earth',
      labels: [
        { text: `Simulation: ${momentText(frame.seconds)}`, priority: 0, position: placeOnEarth(-105, 0, 24, new THREE.Vector3()) },
        { text: 'Crust', priority: 1, position: placeOnEarth(-120, 0, -18, new THREE.Vector3()) },
        { text: 'Mantle', priority: 2, position: placeOnEarth(-120, 0, -46, new THREE.Vector3()) },
        ...(frame.seconds === 0
          ? [{ text: `Impactor, ${Math.round(2 * manifest.impactor.radius)} km across`, priority: 1, position: placeOnEarth(manifest.impactor.x, 0, 26, new THREE.Vector3()) }]
          : []),
      ],
    });
    label.setVisible(visible);
  }
  show(shown);

  return {
    setParams(values) {
      if (typeof values.frame === 'string') show(values.frame as FrameKey);
    },
    setVisible(next) {
      visible = next;
      group.visible = next;
      label?.setVisible(next);
      control.setVisible(next);
    },
    update(frame) {
      nearEyes.update(frame.camera, frame.eyes === 2);
    },
    dispose() {
      label?.remove();
      control.dispose();
      group.removeFromParent();
      for (const texture of pictures) texture.dispose();
      for (const geometry of [...grounds, section, bodyShape]) geometry.dispose();
      for (const material of [groundMaterial, sectionMaterial, bodyMaterial]) material.dispose();
    },
  };
}
