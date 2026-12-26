// The gradient sky dome: horizon -> top gradient that blends into the fog colour at the horizon (so the
// forest wall fades out cleanly), a warm haze band at the horizon, a sun (or moon) disc with a soft glow
// that follows the light, drifting procedural clouds lit by the sun, and twinkling stars at night. All in one cheap fragment
// shader on the dome, so it runs on every quality. Numbers: `SkyLook` in webTuning.ts.
import * as THREE from 'three';
import { SkyLook, Twilight } from '../config/webTuning';
import { DISPLAY_COLOR_GLSL } from './displayColor';

export interface SkyUniforms {
  top: { value: THREE.Color };
  horizon: { value: THREE.Color };
  fogColor: { value: THREE.Color };
  /** Direction towards the sun / moon (unit). */
  sunDir: { value: THREE.Vector3 };
  /** Disc colour × how visible it is (0 at dawn / dusk). */
  sunColor: { value: THREE.Color };
  time: { value: number };
  cloudCover: { value: number };
  cloudColor: { value: THREE.Color };
  cloudShade: { value: THREE.Color };
  haze: { value: THREE.Color };
  /** 0 day .. 1 full night: how much of the star field shows. */
  stars: { value: number };
}

const vertexShader = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const fragmentShader = DISPLAY_COLOR_GLSL + /* glsl */ `
uniform vec3 top; uniform vec3 horizon; uniform vec3 fogColor;
uniform vec3 sunDir; uniform vec3 sunColor; uniform float time;
uniform float cloudCover; uniform vec3 cloudColor; uniform vec3 cloudShade; uniform vec3 haze; uniform float stars;
varying vec3 vDir;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0; float a = 0.5;
  for (int k = 0; k < ${SkyLook.cloudOctaves}; k++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return v;
}

void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 c = mix(horizon, top, pow(h, 0.6));
  // Warm haze band just above the horizon.
  c = mix(c, haze, exp(-h * ${SkyLook.hazeFalloff.toFixed(2)}) * ${SkyLook.hazeStrength.toFixed(2)});
  float toSun = max(dot(d, sunDir), 0.0);
  // Sun glow and disc.
  c += sunColor * (pow(toSun, ${SkyLook.glowPower.toFixed(1)}) * ${SkyLook.glowStrength.toFixed(2)});
  c += sunColor * smoothstep(${SkyLook.discEdge.toFixed(5)}, ${SkyLook.discInner.toFixed(5)}, toSun) * ${SkyLook.discStrength.toFixed(2)};
  // Clouds on a flat layer overhead, fading out towards the horizon.
  float cloudMask = 0.0;
  if (d.y > 0.0 && cloudCover > 0.0) {
    vec2 uv = d.xz / (d.y + ${SkyLook.cloudCurve.toFixed(2)}) * ${SkyLook.cloudScale.toFixed(2)} + vec2(time * ${SkyLook.cloudSpeed.toFixed(4)}, time * ${(SkyLook.cloudSpeed * 0.37).toFixed(4)});
    float n = fbm(uv);
    float m = smoothstep(1.0 - cloudCover, 1.0 - cloudCover + ${SkyLook.cloudSoftness.toFixed(2)}, n);
    float thick = smoothstep(1.0 - cloudCover, 1.0, n);
    vec3 cc = mix(cloudColor, cloudShade, thick * 0.8);
    cc += sunColor * pow(toSun, 6.0) * ${SkyLook.cloudSunLit.toFixed(2)};
    cloudMask = m * smoothstep(0.0, ${SkyLook.cloudHorizonFade.toFixed(2)}, d.y);
    c = mix(c, cc, cloudMask);
  }
  // Stars at night (behind the clouds), twinkling.
  if (stars > 0.0 && d.y > 0.0) {
    vec2 sp = d.xz / (d.y + 1.0) * ${Twilight.starScale.toFixed(1)};
    vec2 cell = floor(sp);
    float r = hash(cell);
    if (r > ${(1 - Twilight.starDensity).toFixed(3)}) {
      vec2 pos = vec2(hash(cell + 3.1), hash(cell + 7.7)) * 0.8 + 0.1;
      float tw = 0.65 + 0.35 * sin(time * ${Twilight.starTwinkle.toFixed(2)} + r * 60.0);
      float s = smoothstep(${Twilight.starSize.toFixed(3)}, 0.0, length(fract(sp) - pos)) * tw * (0.4 + 0.6 * hash(cell + 1.3));
      c += vec3(0.85, 0.9, 1.0) * s * stars * smoothstep(0.03, 0.3, d.y) * (1.0 - cloudMask) * ${Twilight.starBrightness.toFixed(2)};
    }
  }
  c = mix(fogColor, c, smoothstep(-0.02, 0.18, d.y));
  gl_FragColor = vec4(teDisplayToScene(c), 1.0);
}`;

export function createSkyDome(uniforms: SkyUniforms): THREE.Mesh {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1, 24, 12),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
      vertexShader,
      fragmentShader,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  return sky;
}

export function skyUniforms(top: THREE.ColorRepresentation, horizon: THREE.ColorRepresentation, fogColor: THREE.Color): SkyUniforms {
  return {
    top: { value: new THREE.Color(top) },
    horizon: { value: new THREE.Color(horizon) },
    fogColor: { value: fogColor },
    sunDir: { value: new THREE.Vector3(0, 1, 0) },
    sunColor: { value: new THREE.Color(0, 0, 0) },
    time: { value: 0 },
    cloudCover: { value: SkyLook.cloudCover },
    cloudColor: { value: new THREE.Color(SkyLook.cloudColor) },
    cloudShade: { value: new THREE.Color(SkyLook.cloudShade) },
    haze: { value: new THREE.Color(SkyLook.hazeColor) },
    stars: { value: 0 },
  };
}

const tmp = new THREE.Vector3();
/** Points the disc at the light and dims it with the light (call before rendering, after lighting). */
export function followLight(u: SkyUniforms, light: THREE.DirectionalLight, fullIntensity: number, seconds: number): void {
  u.sunDir.value.copy(tmp.copy(light.position).sub(light.target.position).normalize());
  const vis = Math.min(1, Math.max(0, light.intensity / fullIntensity));
  u.sunColor.value.copy(light.color).multiplyScalar(vis);
  u.time.value = seconds;
}
