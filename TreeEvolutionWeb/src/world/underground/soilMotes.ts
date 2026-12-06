// Floating soil around the camera underground (user 2026-12-06 "dirty water" overhaul): fine specks, small dark
// pebbles and tiny mineral glints that twinkle, all in one Points draw. They fill a box around the camera and wrap,
// drifting slowly downward, and fade out towards the box edge. Specks and pebbles take on the colour of the soil
// layer the camera is in, so the topsoil / clay / stone layers read even up close. Numbers: SoilMotes (webTuning.ts).
import * as THREE from 'three';
import { SoilMotes as M } from '../../config/webTuning';
import { SeededRandom } from '../random';

const SEED = 0xd057;
const f = (n: number) => n.toFixed(4);

/** Kind per mote: 0 speck, 1 pebble, 2 glint (pebbles first, then glints, the rest specks). */
export function moteKinds(count: number): Uint8Array {
  const kinds = new Uint8Array(count);
  const pebbles = Math.round(count * M.pebbleFraction);
  const glints = Math.round(count * M.glintFraction);
  for (let i = 0; i < count; i++) kinds[i] = i < pebbles ? 1 : i < pebbles + glints ? 2 : 0;
  return kinds;
}

export class SoilMotes {
  readonly points: THREE.Points;
  private readonly uniforms;
  private readonly speck = new THREE.Color(M.speckColor);
  private readonly pebble = new THREE.Color(M.pebbleColor);
  private readonly tint = new THREE.Color();

  constructor(count: number) {
    const rng = new SeededRandom(SEED);
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    for (let i = 0; i < pos.length; i++) pos[i] = rng.range(0, M.box);
    for (let i = 0; i < count; i++) seed[i] = rng.range(0, 1);
    const kinds = moteKinds(count);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(kinds), 1));
    this.uniforms = {
      uCam: { value: new THREE.Vector3() },
      uTime: { value: 0 },
      uAlpha: { value: 0 },
      uFocal: { value: 1 },
      uSpeck: { value: this.speck.clone() },
      uPebble: { value: this.pebble.clone() },
      uGlint: { value: new THREE.Color(M.glintColor) },
    };
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        fog: false,
        vertexShader: /* glsl */ `
          attribute float aSeed; attribute float aKind;
          uniform vec3 uCam; uniform float uTime; uniform float uFocal;
          varying float vFade; varying float vKind; varying float vTwinkle;
          void main() {
            float box = ${f(M.box)};
            vec3 p = position + vec3(sin(uTime * 0.3 + position.y), -uTime, cos(uTime * 0.2 + position.x)) * ${f(M.drift)};
            p = mod(p - uCam + box * 0.5, box) - box * 0.5 + uCam; // wraps around the camera
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            vFade = 1.0 - smoothstep(box * 0.25, box * 0.5, length(mv.xyz));
            vKind = aKind;
            vTwinkle = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * ${f(M.glintTwinkleHz * Math.PI * 2)} * (0.6 + aSeed) + aSeed * 40.0), 3.0);
            float size = aKind < 0.5 ? ${f(M.speckSize)} : aKind < 1.5 ? ${f(M.pebbleSize)} * (0.6 + 0.8 * aSeed) : ${f(M.glintSize)};
            gl_PointSize = size * uFocal / max(-mv.z, 0.05);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uSpeck; uniform vec3 uPebble; uniform vec3 uGlint; uniform float uAlpha;
          varying float vFade; varying float vKind; varying float vTwinkle;
          void main() {
            vec2 c = gl_PointCoord - 0.5;
            float r = length(c);
            vec3 col; float a;
            if (vKind < 0.5) { col = uSpeck; a = smoothstep(0.5, 0.1, r) * ${f(M.speckAlpha)}; }
            else if (vKind < 1.5) {
              // A rough little stone: hard edge, lit from above.
              float ang = atan(c.y, c.x);
              float edge = 0.42 + 0.03 * sin(ang * 3.0) + 0.02 * sin(ang * 7.0 + 1.3);
              a = step(r, edge) * ${f(M.pebbleAlpha)};
              col = uPebble * (1.25 - (c.y + 0.5) * 0.7);
            } else { col = uGlint * (0.6 + vTwinkle); a = smoothstep(0.5, 0.0, r) * vTwinkle * ${f(M.glintAlpha)}; }
            a *= uAlpha * vFade;
            if (a < 0.01) discard;
            gl_FragColor = vec4(col, a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  /** Point size scale depends on the projection (call on resize / FOV change). */
  setViewport(heightPx: number, fovDeg: number): void {
    this.uniforms.uFocal.value = heightPx / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  /** blend: 0 above ground .. 1 underground. layer: the soil layer's fog colour (its hue tints specks / pebbles). */
  update(camera: THREE.Camera, blend: number, layer: THREE.Color, realTime: number): void {
    this.points.visible = blend > 0;
    if (blend <= 0) return;
    const u = this.uniforms;
    u.uCam.value.copy(camera.position);
    u.uTime.value = realTime;
    u.uAlpha.value = blend;
    tintTowards(u.uSpeck.value, this.speck, layer, this.tint);
    tintTowards(u.uPebble.value, this.pebble, layer, this.tint);
  }
}

/** out = base shifted towards layer's hue (at base's brightness) by SoilMotes.layerTint. */
function tintTowards(out: THREE.Color, base: THREE.Color, layer: THREE.Color, tmp: THREE.Color): void {
  const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const l = lum(layer);
  if (l <= 1e-6) {
    out.copy(base);
    return;
  }
  tmp.copy(layer).multiplyScalar(lum(base) / l);
  out.copy(base).lerp(tmp, M.layerTint);
}
