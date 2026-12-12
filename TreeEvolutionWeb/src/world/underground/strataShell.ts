// The far earth underground drawn as layered soil instead of flat fog (user 2026-12-06 "dirty water" overhaul).
// A camera-centred sphere at the fog's far distance shows horizontal bands as if painted on a wall SoilStrata.
// wallDistance away: topsoil, clay subsoil and deep stone by depth under the surface, in the fog colour of each layer
// × SoilStrata.gain, with wandering edges, thin sediment lines and grains. It is drawn first among the transparent
// objects and writes depth, so everything nearer covers it (the fog takes them to the fog colour as they near it)
// while water and motes still draw over it. Numbers: SoilStrata (webTuning.ts); colours: growthTuning.json Atmosphere.
import * as THREE from 'three';
import { SoilStrata as S } from '../../config/webTuning';

const f = (n: number) => n.toFixed(4);
/** Just inside the fog's far distance, so the shell never hides a thing the fog has not finished hiding. */
const SHELL_AT_FOG_FAR = 0.98;

export class StrataShell {
  readonly mesh: THREE.Mesh;
  private readonly uniforms;

  constructor(top: THREE.Color, sub: THREE.Color, deep: THREE.Color) {
    this.uniforms = {
      uTop: { value: top.clone() },
      uSub: { value: sub.clone() },
      uDeep: { value: deep.clone() },
      uCamY: { value: 0 },
      uSurfaceY: { value: 0 },
      uSubDepth: { value: 1 },
      uDeepDepth: { value: 3 },
      uAlpha: { value: 0 },
    };
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: true,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = (modelMatrix * vec4(position, 0.0)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop; uniform vec3 uSub; uniform vec3 uDeep;
        uniform float uCamY; uniform float uSurfaceY; uniform float uSubDepth; uniform float uDeepDepth; uniform float uAlpha;
        varying vec3 vDir;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          vec3 d = normalize(vDir);
          float across = max(length(d.xz), 0.08);
          float h = uCamY + ${f(S.wallDistance)} * d.y / across; // height where the view ray meets the wall
          float ang = atan(d.z, d.x);
          float depth = uSurfaceY - h;
          depth += ${f(S.waviness)} * (0.6 * sin(ang * 3.0 + depth * 0.7) + 0.4 * sin(ang * 7.3 + 1.7));
          float k = ${f(S.layerSharpness)};
          vec3 col = mix(uTop, uSub, smoothstep(uSubDepth - k, uSubDepth + k, depth));
          col = mix(col, uDeep, smoothstep(uDeepDepth - k, uDeepDepth + k, depth));
          // Broad sub-bands, thin sediment lines and grains.
          col *= 0.85 + 0.3 * hash(vec2(floor(depth * 2.0), 3.7));
          float s = abs(fract(depth * ${f(S.sedimentLines)} + 0.08 * sin(ang * 11.0)) - 0.5) * 2.0;
          col *= 1.0 - ${f(S.sedimentDepth)} * smoothstep(0.82, 1.0, s);
          float g = hash(floor(vec2(ang * 90.0, depth * 40.0)));
          col *= 1.0 + ${f(S.speckles)} * (g - 0.5) * step(0.7, abs(g - 0.5) * 2.0 + 0.4);
          gl_FragColor = vec4(col * ${f(S.gain)}, uAlpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), material);
    this.mesh.renderOrder = -1; // first of the transparent pass
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /**
   * blend: 0 above ground .. 1 underground. surfaceY: ground height over the camera. subDepth / deepDepth: depths
   * under the surface where the clay and the stone start. fogFar: the scene fog's far distance now.
   */
  update(camera: THREE.Camera, blend: number, surfaceY: number, subDepth: number, deepDepth: number, fogFar: number): void {
    this.mesh.visible = blend > 0;
    if (blend <= 0) return;
    this.mesh.position.copy(camera.position);
    this.mesh.scale.setScalar(fogFar * SHELL_AT_FOG_FAR);
    const u = this.uniforms;
    u.uCamY.value = camera.position.y;
    u.uSurfaceY.value = surfaceY;
    u.uSubDepth.value = subDepth;
    u.uDeepDepth.value = deepDepth;
    u.uAlpha.value = blend;
  }
}
