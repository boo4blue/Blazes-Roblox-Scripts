// Sun, sky light, fog and sky dome built from Atmosphere tuning (same values as AForestAtmosphere).
import * as THREE from 'three';
import { Render } from '../config/webTuning';
import type { AtmosphereTuning } from '../data/types';

export interface SkyUniforms {
  top: { value: THREE.Color };
  horizon: { value: THREE.Color };
  fogColor: { value: THREE.Color };
}

export interface Atmosphere {
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  sky: SkyUniforms;
  /** Gradient sky dome (hidden underground). */
  skyDome: THREE.Mesh;
  setShadows(enabled: boolean, mapSize: number): void;
  setDrawDistance(metres: number): void;
  /** Centres the sun's shadow box on (x, y, z) (the sun keeps its direction). */
  centreShadows(x: number, y: number, z: number): void;
}

/** Where the shadow box goes for a camera at (x, z): on the clearing's centre until the camera is
 *  `followBeyond` m out (the open world), then under the camera in `snap` m steps (fewer jumps). */
export function shadowCentre(x: number, z: number, followBeyond: number, snap: number): [number, number] {
  if (Math.hypot(x, z) <= followBeyond) return [0, 0];
  return [Math.round(x / snap) * snap, Math.round(z / snap) * snap];
}

const DEG = Math.PI / 180;

export function createAtmosphere(scene: THREE.Scene, a: AtmosphereTuning, drawDistance: number): Atmosphere {
  const sunColor = new THREE.Color(a.SunColor.R, a.SunColor.G, a.SunColor.B);
  const sun = new THREE.DirectionalLight(sunColor, a.SunIntensityLux * Render.luxToIntensity);
  // Unreal rotator (pitch, yaw) -> light travel direction; three.js wants the light's position.
  const pitch = a.SunPitch * DEG;
  const yaw = a.SunYaw * DEG;
  const travel = new THREE.Vector3(Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw));
  sun.position.copy(travel.clone().multiplyScalar(-Render.sunDistanceM));
  sun.target.position.set(0, 0, 0);
  const cam = sun.shadow.camera;
  cam.left = -Render.shadowRadiusM;
  cam.right = Render.shadowRadiusM;
  cam.top = Render.shadowRadiusM;
  cam.bottom = -Render.shadowRadiusM;
  cam.near = 1;
  cam.far = Render.sunDistanceM * 2;
  sun.shadow.bias = Render.shadowBias;
  sun.shadow.normalBias = Render.shadowNormalBias;
  scene.add(sun, sun.target);

  const hemi = new THREE.HemisphereLight(Render.skyFillColor, Render.groundBounceColor, a.SkyLightIntensity * Render.skyLightToHemisphere);
  scene.add(hemi);

  const fogColor = new THREE.Color(a.FogColor.R, a.FogColor.G, a.FogColor.B);
  scene.fog = new THREE.Fog(fogColor, a.FogStartDistance / 100, drawDistance);

  const skyUniforms: SkyUniforms = {
    top: { value: new THREE.Color(Render.skyTopColor) },
    horizon: { value: new THREE.Color(Render.skyHorizonColor) },
    fogColor: { value: fogColor },
  };
  // Gradient sky dome: horizon blends into the fog colour so the forest wall fades out cleanly.
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1, 24, 12),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: skyUniforms as unknown as Record<string, THREE.IUniform>,
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
      fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 fogColor; varying vec3 vDir;
        void main(){ float h = clamp(vDir.y, 0.0, 1.0); vec3 c = mix(horizon, top, pow(h, 0.6)); c = mix(fogColor, c, smoothstep(-0.02, 0.18, vDir.y));
        gl_FragColor = vec4(c, 1.0); }`,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  sky.onBeforeRender = (_r, _s, camera) => sky.position.copy(camera.position);
  scene.add(sky);
  scene.background = fogColor;

  return {
    sun,
    hemi,
    sky: skyUniforms,
    skyDome: sky,
    setShadows(enabled, mapSize) {
      sun.castShadow = enabled;
      if (sun.shadow.mapSize.x !== mapSize) {
        sun.shadow.mapSize.set(mapSize, mapSize);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
      }
    },
    setDrawDistance(metres) {
      (scene.fog as THREE.Fog).far = metres;
    },
    centreShadows(x, y, z) {
      const t = sun.target.position;
      if (t.x === x && t.y === y && t.z === z) return;
      sun.position.x += x - t.x;
      sun.position.y += y - t.y;
      sun.position.z += z - t.z;
      t.set(x, y, z);
      sun.target.updateMatrixWorld();
    },
  };
}
