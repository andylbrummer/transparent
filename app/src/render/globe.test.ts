import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { EARTH_RADIUS_M } from '@transparent-earth/core';
import { GROUND_EYE_M } from '../view/standing-place';
import { DEFAULT_SURFACE_GAIN, NEAR_SURFACE_MAX, RECEDING_SURFACE, GlobeRenderer, TWILIGHT_SUN_ELEVATION_DEG, nearSurfaceStrength } from './globe';
import { PREM_LAYERS } from './prem';

describe('GlobeRenderer', () => {
  it('shows every shell and the surface until one is switched off', () => {
    const globe = new GlobeRenderer();
    const shown = (globe.getMesh().material as THREE.ShaderMaterial).uniforms.uLayerShown.value as Float32Array;
    expect([...shown]).toEqual(PREM_LAYERS.map(() => 1));
    globe.setShellVisible('crust', false);
    globe.setShellVisible('outer core', false);
    expect(globe.isShellVisible('crust')).toBe(false);
    expect(globe.isShellVisible('inner core')).toBe(true);
    expect([...shown]).toEqual(PREM_LAYERS.map((l) => (l.name === 'crust' || l.name === 'outer core' ? 0 : 1)));
    globe.setShellVisible('crust', true);
    expect(globe.isShellVisible('crust')).toBe(true);
  });

  it('fades a shell by any amount without recompiling, and a fade never turns a switched-off shell on', () => {
    const globe = new GlobeRenderer();
    const material = globe.getMesh().material as THREE.ShaderMaterial;
    const shown = material.uniforms.uLayerShown.value as Float32Array;
    const index = PREM_LAYERS.findIndex((l) => l.name === 'outer core');
    const version = material.version;
    globe.setShellOpacity('outer core', 0.5);
    expect(shown[index]).toBe(0.5);
    expect(globe.shellStrength('outer core')).toBe(0.5);
    expect(globe.isShellVisible('outer core')).toBe(true);
    globe.setShellVisible('outer core', false);
    globe.setShellOpacity('outer core', 1);
    expect(shown[index]).toBe(0);
    globe.setShellVisible('outer core', true);
    expect(shown[index]).toBe(1);
    globe.setShellOpacity('outer core', 2);
    expect(shown[index]).toBe(1);
    // A uniform write only: the program is the one compiled at the start.
    expect(material.version).toBe(version);
  });

  it('steps the base imagery back behind data, but not another map chosen in its place', () => {
    const globe = new GlobeRenderer();
    const uniforms = (globe.getMesh().material as THREE.ShaderMaterial).uniforms;
    globe.setSurfaceImagery(new THREE.Texture());
    globe.setSurfaceReceding(true);
    expect(uniforms.uSurfaceGain.value).toBe(RECEDING_SURFACE.gain);
    globe.setSurfaceOverride(new THREE.Texture(), 2);
    expect(uniforms.uSurfaceGain.value).toBe(2);
    expect(uniforms.uSurfaceSaturation.value).toBe(1);
    expect(uniforms.uSurfaceKnee.value).toBe(0);
    globe.setSurfaceOverride(null);
    expect(uniforms.uSurfaceGain.value).toBe(RECEDING_SURFACE.gain);
    globe.setSurfaceReceding(false);
    expect(uniforms.uSurfaceGain.value).toBe(DEFAULT_SURFACE_GAIN);
  });

  it('never frustum-culls its fullscreen quad', () => {
    expect(new GlobeRenderer().getMesh().frustumCulled).toBe(false);
  });

  it('tracks the camera position and orientation', () => {
    const globe = new GlobeRenderer();
    const camera = new THREE.PerspectiveCamera(45, 2, 0.1, 1e9);
    camera.position.set(0, 0, 40_000_000);
    camera.lookAt(0, 0, 0);
    camera.rotateZ(0.3);

    globe.update(camera, 800);

    const uniforms = (globe.getMesh().material as THREE.ShaderMaterial).uniforms;
    expect(uniforms.uCameraPos.value.z).toBe(40_000_000);
    const expected = new THREE.Matrix3().setFromMatrix4(
      new THREE.Matrix4().makeRotationFromQuaternion(camera.quaternion)
    );
    expect(uniforms.uCameraRot.value.elements).toEqual(expected.elements);
    expect(uniforms.uAspect.value).toBeCloseTo(2, 12);
    // One pixel of an 800 px tall, 45° view: keeps the horizon a pixel wide.
    expect(uniforms.uPixelAngle.value).toBeCloseTo((2 * Math.tan((22.5 * Math.PI) / 180)) / 800, 12);
  });

  it('precomputes each shell term in double precision for a camera at the surface', () => {
    const globe = new GlobeRenderer();
    const camera = new THREE.PerspectiveCamera();
    // Eye height above the crust: in float32, |p|^2 - r^2 would cancel to noise.
    camera.position.set(EARTH_RADIUS_M + GROUND_EYE_M, 0, 0);

    globe.update(camera, 800);

    const uniforms = (globe.getMesh().material as THREE.ShaderMaterial).uniforms;
    const layerC = uniforms.uLayerC.value as Float32Array;
    const crust = layerC[PREM_LAYERS.length - 1];
    expect(crust).toBeCloseTo(2 * EARTH_RADIUS_M * GROUND_EYE_M + GROUND_EYE_M * GROUND_EYE_M, -1);
    // Horizon dips by sqrt(2h/R) ~ 0.04° at eye height: below float32's 1 - x resolution.
    expect(uniforms.uHorizonSin.value).toBeCloseTo(-Math.sqrt((2 * GROUND_EYE_M) / EARTH_RADIUS_M), 7);
    expect(uniforms.uHorizonSin.value).toBeLessThan(0);
    const innerCoreRadius = PREM_LAYERS[0].radiusKm * 1000;
    expect(layerC[0]).toBeCloseTo((EARTH_RADIUS_M + GROUND_EYE_M) ** 2 - innerCoreRadius ** 2, -7);
  });

  it('marks the surface imagery ready once a texture is set', () => {
    const globe = new GlobeRenderer();
    const uniforms = (globe.getMesh().material as THREE.ShaderMaterial).uniforms;
    expect(uniforms.uSurfaceReady.value).toBe(0);
    const texture = new THREE.Texture();
    globe.setSurfaceImagery(texture);
    expect(uniforms.uSurface.value).toBe(texture);
    expect(uniforms.uSurfaceReady.value).toBe(1);
    expect(texture.generateMipmaps).toBe(false);
    // The raw shader writes no output encoding, so samples must not be linearised.
    expect(texture.colorSpace).toBe(THREE.NoColorSpace);
  });

  it('shows an override in place of the base imagery and goes back to the base', () => {
    const globe = new GlobeRenderer();
    const uniforms = (globe.getMesh().material as THREE.ShaderMaterial).uniforms;
    const base = new THREE.Texture();
    const nightLights = new THREE.Texture();

    // An override can arrive before the base has loaded, or when it never does.
    globe.setSurfaceOverride(nightLights, 3);
    expect(uniforms.uSurface.value).toBe(nightLights);
    expect(uniforms.uSurfaceReady.value).toBe(1);
    expect(uniforms.uSurfaceGain.value).toBe(3);
    expect(nightLights.generateMipmaps).toBe(false);

    globe.setSurfaceImagery(base);
    expect(uniforms.uSurface.value).toBe(nightLights);

    globe.setSurfaceOverride(null);
    expect(uniforms.uSurface.value).toBe(base);
    expect(uniforms.uSurfaceGain.value).toBe(DEFAULT_SURFACE_GAIN);
  });

  it('shades the night side into the surface itself, not over the interior', () => {
    const globe = new GlobeRenderer();
    const material = globe.getMesh().material as THREE.ShaderMaterial;
    const uniforms = material.uniforms;
    expect(uniforms.uNightReady.value).toBe(0);
    const night = new THREE.Texture();
    globe.setNightSide(night);
    expect(uniforms.uNight.value).toBe(night);
    expect(uniforms.uNightReady.value).toBe(1);
    expect(night.generateMipmaps).toBe(false);
    globe.sunDirection.set(0, 1, 0);
    expect(uniforms.uSunDirection.value.y).toBe(1);
    // The night is mixed into the surface's own colour, before that colour is
    // composited behind the shells in front of it.
    const shader = material.fragmentShader;
    const nightAt = shader.indexOf('uNightReady > 0.5');
    expect(nightAt).toBeGreaterThan(shader.indexOf('if (i == SURFACE)'));
    expect(nightAt).toBeLessThan(shader.indexOf('color += trans * a * tint'));
    // Twilight from the Sun 1° up to 12° down.
    expect(shader).toContain(`smoothstep(${Math.sin((TWILIGHT_SUN_ELEVATION_DEG.start * Math.PI) / 180).toFixed(4)}, ${Math.sin((TWILIGHT_SUN_ELEVATION_DEG.end * Math.PI) / 180).toFixed(4)}`);
    globe.setNightSide(null);
    expect(uniforms.uNightReady.value).toBe(0);
  });

  it('says whether the surface shows an image at all', () => {
    const globe = new GlobeRenderer();
    expect(globe.hasSurfaceImagery()).toBe(false);
    globe.setSurfaceOverride(new THREE.Texture());
    expect(globe.hasSurfaceImagery()).toBe(true);
    globe.setSurfaceOverride(null);
    expect(globe.hasSurfaceImagery()).toBe(false);
  });

  it('falls back to the flat surface colour when an override is cleared with no base', () => {
    const globe = new GlobeRenderer();
    const uniforms = (globe.getMesh().material as THREE.ShaderMaterial).uniforms;
    globe.setSurfaceOverride(new THREE.Texture());
    globe.setSurfaceOverride(null);
    expect(uniforms.uSurfaceReady.value).toBe(0);
  });
});

describe('nearSurfaceStrength', () => {
  it('leaves the ground underfoot clear on the ground and draws it as a faint map from tens of kilometres up', () => {
    expect(nearSurfaceStrength(GROUND_EYE_M)).toBe(0);
    expect(nearSurfaceStrength(2_000)).toBe(0);
    expect(nearSurfaceStrength(10_000)).toBeGreaterThan(0);
    expect(nearSurfaceStrength(10_000)).toBeLessThan(NEAR_SURFACE_MAX);
    expect(nearSurfaceStrength(50_000)).toBeCloseTo(NEAR_SURFACE_MAX, 12);
    expect(nearSurfaceStrength(1_000_000)).toBe(NEAR_SURFACE_MAX);
  });

  it('draws the ground overhead of a lowered eye as it draws the ground under a raised one', () => {
    const globe = new GlobeRenderer();
    const uniforms = (globe.getMesh().material as THREE.ShaderMaterial).uniforms;
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(EARTH_RADIUS_M - 30_000, 0, 0);
    globe.update(camera, 800);
    expect(uniforms.uNearSurface.value).toBeCloseTo(nearSurfaceStrength(30_000), 6);
    expect((uniforms.uLayerC.value as Float32Array)[PREM_LAYERS.length - 1]).toBeLessThan(0);
  });
});
