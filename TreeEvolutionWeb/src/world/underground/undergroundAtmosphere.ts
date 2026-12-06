// The feel of being under the soil: as the camera goes below the surface the fog turns brown and
// close, the sky and the surface world are hidden, the light becomes a dim earthy ambient plus a
// warm glow from the controlled root tip, and dust drifts around the camera. Blends over the first
// BlendDepth metres so the dive through the surface is continuous. Runs after DayNightLighting.
// The fog colour shows the soil layer the camera is in (user 2026-12-06): dark brown topsoil, reddish clay subsoil,
// grey deep stone, blending over LayerBlend metres at each boundary (Underground.Layers depths).
import * as THREE from 'three';
import { GrowthLook } from '../../config/webTuning';
import type { UndergroundAtmosphereTuning } from '../../data/growthTypes';
import type { Atmosphere } from '../../render/atmosphere';
import { SeededRandom } from '../random';

const DUST_SEED = 0xd057;
const DUST_DRIFT = 0.05; // m/s

export class UndergroundAtmosphere {
  /** 0 above ground .. 1 fully underground. */
  blend = 0;
  readonly tipLight: THREE.PointLight;
  private readonly dust: THREE.Points;
  private readonly dustUniforms;
  private readonly fogColor: THREE.Color;
  private readonly fogTop: THREE.Color;
  private readonly fogSub: THREE.Color;
  private readonly fogDeep: THREE.Color;
  private readonly skyColor: THREE.Color;
  private readonly groundColor: THREE.Color;
  private readonly baseNear: number;
  private readonly baseFar: number;

  constructor(
    private scene: THREE.Scene,
    private atmosphere: Atmosphere,
    private t: UndergroundAtmosphereTuning,
    private undergroundGroup: THREE.Object3D,
    private surfaceGroup: THREE.Object3D,
    dustCount: number,
    /** Depths under the surface where the subsoil and the deep layer start. */
    private layers: { subsoil: number; deep: number },
  ) {
    this.fogColor = new THREE.Color(...t.FogColor);
    this.fogTop = this.fogColor.clone();
    this.fogSub = new THREE.Color(...t.FogColorSubsoil);
    this.fogDeep = new THREE.Color(...t.FogColorDeep);
    this.skyColor = new THREE.Color(...t.AmbientSky);
    this.groundColor = new THREE.Color(...t.AmbientGround);
    const fog = scene.fog as THREE.Fog;
    this.baseNear = fog.near;
    this.baseFar = fog.far;
    // Always in the scene (intensity 0 above ground): adding / removing lights recompiles shaders.
    this.tipLight = new THREE.PointLight(new THREE.Color(...t.TipLightColor), 0, t.TipLightDistance, 1.6);
    scene.add(this.tipLight);

    const rng = new SeededRandom(DUST_SEED);
    const box = GrowthLook.dustBox;
    const pos = new Float32Array(dustCount * 3);
    for (let i = 0; i < pos.length; i++) pos[i] = rng.range(0, box);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dustUniforms = {
      uCam: { value: new THREE.Vector3() },
      uTime: { value: 0 },
      uAlpha: { value: 0 },
      uSize: { value: 1 },
      uColor: { value: new THREE.Color(GrowthLook.dust) },
    };
    this.dust = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.dustUniforms,
        transparent: true,
        depthWrite: false,
        fog: false,
        vertexShader: /* glsl */ `
          uniform vec3 uCam; uniform float uTime; uniform float uSize;
          varying float vFade;
          void main() {
            float box = ${box.toFixed(2)};
            vec3 p = position + vec3(sin(uTime * 0.3 + position.y) , -uTime, cos(uTime * 0.2 + position.x)) * ${DUST_DRIFT.toFixed(3)};
            p = mod(p - uCam + box * 0.5, box) - box * 0.5 + uCam; // wraps around the camera
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            float d = length(mv.xyz);
            vFade = 1.0 - smoothstep(box * 0.25, box * 0.5, d);
            gl_PointSize = uSize / max(-mv.z, 0.05);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; uniform float uAlpha; varying float vFade;
          void main() {
            vec2 c = gl_PointCoord - 0.5;
            float a = smoothstep(0.5, 0.1, length(c)) * uAlpha * vFade;
            if (a < 0.01) discard;
            gl_FragColor = vec4(uColor, a);
          }`,
      }),
    );
    this.dust.frustumCulled = false;
    this.dust.visible = false;
    scene.add(this.dust);
  }

  /** Point size scale depends on the projection (call on resize / FOV change). */
  setViewport(heightPx: number, fovDeg: number): void {
    const focalPx = heightPx / (2 * Math.tan((fovDeg * Math.PI) / 360));
    this.dustUniforms.uSize.value = GrowthLook.dustSize * focalPx;
  }

  /**
   * depthBelowSurface: metres the camera is under the terrain (negative above). tip: light source
   * (controlled root tip) or null. Real time for the dust drift.
   */
  apply(camera: THREE.Camera, depthBelowSurface: number, tip: THREE.Vector3 | null, realTime: number): void {
    const t = this.t;
    const x = Math.min(Math.max(depthBelowSurface / t.BlendDepth, 0), 1);
    const b = x * x * (3 - 2 * x);
    this.blend = b;
    const under = b > 0;
    this.undergroundGroup.visible = under;
    this.surfaceGroup.visible = b < 1;
    this.atmosphere.skyDome.visible = b < 0.5;
    this.dust.visible = under;
    this.tipLight.intensity = under && tip ? t.TipLightIntensity * b : 0;
    if (tip) this.tipLight.position.copy(tip);
    if (!under) {
      const fog = this.scene.fog as THREE.Fog;
      fog.near = this.baseNear;
      fog.far = this.baseFar;
      return;
    }
    const fog = this.scene.fog as THREE.Fog;
    const step = (edge: number) => Math.min(Math.max((depthBelowSurface - edge) / t.LayerBlend + 0.5, 0), 1);
    this.fogColor.copy(this.fogTop).lerp(this.fogSub, step(this.layers.subsoil)).lerp(this.fogDeep, step(this.layers.deep));
    fog.color.lerp(this.fogColor, b);
    this.atmosphere.sky.fogColor.value.copy(fog.color); // background
    fog.near = this.baseNear + (t.FogNear - this.baseNear) * b;
    fog.far = this.baseFar + (t.FogFar - this.baseFar) * b;
    const hemi = this.atmosphere.hemi;
    hemi.color.lerp(this.skyColor, b);
    hemi.groundColor.lerp(this.groundColor, b);
    hemi.intensity += (t.AmbientIntensity - hemi.intensity) * b;
    this.atmosphere.sun.intensity *= 1 - b;
    this.dustUniforms.uCam.value.copy(camera.position);
    this.dustUniforms.uTime.value = realTime;
    this.dustUniforms.uAlpha.value = 0.55 * b;
  }
}
