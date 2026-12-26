// Draws the particle pools: two point clouds sharing the sprite atlas, one adding light (glow: sparks,
// motes, stars) and one plain (dust, dirt). Each is a single draw call. Sizes are in metres and shrink
// with distance like real objects.
import * as THREE from 'three';
import type { FxTuning, ParticleRecipe } from '../../data/fxTypes';
import type { QualityLevel } from '../../config/webTuning';
import { ParticlePool, type EmitOptions } from './particlePool';
import { ATLAS_COLS, ATLAS_ROWS, createSpriteAtlas } from './fxSprites';

const VERTEX = /* glsl */ `
attribute vec4 aColor;
attribute float aSize;
attribute float aRot;
attribute float aCell;
uniform float uScale;
uniform float uMaxSize;
uniform vec2 uNearFade;
varying vec4 vColor;
varying float vRot;
varying float vCell;
void main() {
  vec4 mvp = modelViewMatrix * vec4(position, 1.0);
  // Fade out right in front of the camera, so a mote passing the lens is not a screen-sized blob.
  vColor = vec4(aColor.rgb, aColor.a * smoothstep(uNearFade.x, uNearFade.y, -mvp.z));
  vRot = aRot;
  vCell = aCell;
  vec4 mv = mvp;
  gl_PointSize = min(aSize * uScale / max(-mv.z, 0.05), uMaxSize);
  gl_Position = projectionMatrix * mv;
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uAtlas;
varying vec4 vColor;
varying float vRot;
varying float vCell;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float c = cos(vRot), s = sin(vRot);
  p = vec2(c * p.x - s * p.y, s * p.x + c * p.y) + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) discard;
  vec2 cell = vec2(mod(vCell, ${ATLAS_COLS.toFixed(1)}), floor(vCell / ${ATLAS_COLS.toFixed(1)}));
  // Canvas rows run down; the texture is flipped (v = 1 at the canvas top).
  vec2 uv = vec2((cell.x + p.x) / ${ATLAS_COLS.toFixed(1)}, 1.0 - (cell.y + p.y) / ${ATLAS_ROWS.toFixed(1)});
  vec4 tex = texture2D(uAtlas, uv);
  gl_FragColor = vec4(vColor.rgb * tex.rgb, vColor.a * tex.a);
  if (gl_FragColor.a < 0.004) discard;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

class Layer {
  readonly pool: ParticlePool;
  readonly points: THREE.Points;
  private geo = new THREE.BufferGeometry();
  private attrs: THREE.BufferAttribute[];

  constructor(capacity: number, t: FxTuning, additive: boolean, material: (additive: boolean) => THREE.ShaderMaterial) {
    this.pool = new ParticlePool(capacity, t.Particles.FadeIn, t.Particles.FadeOutFrom);
    const p = this.pool;
    const attr = (a: Float32Array, n: number) => new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage);
    this.attrs = [attr(p.pos, 3), attr(p.outColor, 4), attr(p.outSize, 1), attr(p.rot, 1), attr(p.cell, 1)];
    ['position', 'aColor', 'aSize', 'aRot', 'aCell'].forEach((n, i) => this.geo.setAttribute(n, this.attrs[i]));
    this.geo.setDrawRange(0, 0);
    this.points = new THREE.Points(this.geo, material(additive));
    this.points.frustumCulled = false; // particles move anywhere; the bounds would go stale
    this.points.renderOrder = additive ? 4 : 3;
  }

  sync(): void {
    const n = this.pool.count;
    this.geo.setDrawRange(0, n);
    if (n === 0) return;
    for (const a of this.attrs) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    }
  }
}

export class Particles {
  readonly group = new THREE.Group();
  private glow: Layer;
  private plain: Layer;
  private uniforms: { uAtlas: { value: THREE.Texture }; uScale: { value: number }; uMaxSize: { value: number }; uNearFade: { value: THREE.Vector2 } };
  private countScale: number;
  /** × every effect's particle count (Graphics tab "Effect particles"); each burst keeps at least 1. */
  amount = 1;

  constructor(private t: FxTuning, quality: QualityLevel) {
    this.uniforms = { uAtlas: { value: createSpriteAtlas() }, uScale: { value: 1 }, uMaxSize: { value: t.Particles.MaxSizePx }, uNearFade: { value: new THREE.Vector2(...t.Particles.NearFade) } };
    const material = (additive: boolean) =>
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
    const cap = t.Particles.MaxParticles[quality];
    this.countScale = t.Particles.CountScale[quality];
    this.glow = new Layer(cap, t, true, material);
    this.plain = new Layer(cap, t, false, material);
    this.group.add(this.plain.points, this.glow.points);
  }

  /** Plays a recipe by name at (x, y, z). Unknown names do nothing. */
  emit(name: string, x: number, y: number, z: number, o: EmitOptions = {}): number {
    const r: ParticleRecipe | undefined = this.t.Recipes[name];
    if (!r) return 0;
    return (r.Additive ? this.glow : this.plain).pool.emit(r, x, y, z, { ...o, countScale: (o.countScale ?? 1) * this.countScale * this.amount });
  }

  /** Call every frame (real time) with the camera, so sizes in metres become pixels. */
  update(dt: number, camera: THREE.PerspectiveCamera, renderer: THREE.WebGLRenderer): void {
    const h = renderer.getDrawingBufferSize(TMP).y;
    this.uniforms.uScale.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    for (const l of [this.glow, this.plain]) {
      l.pool.update(dt);
      l.sync();
    }
  }

  get count(): number {
    return this.glow.pool.count + this.plain.pool.count;
  }
}

const TMP = new THREE.Vector2();
