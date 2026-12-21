// WebGL renderer with quality presets, the Graphics tab's live settings (apply) and an automatic step-down: if the
// average frame rate stays low, it turns bloom off first, then lowers the resolution, then turns shadows off.
import * as THREE from 'three';
import { AutoQuality, QUALITY_PRESETS, Render, type QualityLevel } from '../config/webTuning';
import { FX } from '../data/fxTypes';
import { needsFullChain, type GraphicsSettings } from '../config/graphicsSettings';
import { Bloom } from './bloom';
import { installFogDisplayColor } from './displayColor';
import type { SunSource } from './godRays';

export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  private preset;
  private pixelRatio: number;
  private frameTimes: number[] = [];
  private sampleTime = 0;
  private elapsed = 0;
  private bloom: Bloom | null = null;
  private sunSource: () => SunSource | null = () => null;
  onShadowsChanged: (enabled: boolean, mapSize: number) => void = () => {};

  private graphics: GraphicsSettings;

  /** graphics: the Graphics tab's settings (config/graphicsSettings.ts); `quality` is its world build base. */
  constructor(canvas: HTMLCanvasElement, readonly quality: QualityLevel, graphics: GraphicsSettings) {
    this.preset = QUALITY_PRESETS[quality];
    this.graphics = { ...graphics };
    installFogDisplayColor(); // same fog colour with and without the post chain
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.preset.antialias, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = Render.toneMappingExposure;
    this.renderer.shadowMap.enabled = graphics.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, graphics.resolution);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.applyPost(graphics);
  }

  /** The Graphics tab's settings, applied at once (all but `base`, which needs a restart). */
  apply(g: GraphicsSettings): void {
    const prev = this.graphics;
    this.graphics = { ...g };
    const ratio = Math.min(window.devicePixelRatio || 1, g.resolution);
    if (ratio !== this.pixelRatio) {
      this.pixelRatio = ratio;
      this.renderer.setPixelRatio(ratio);
      const size = this.renderer.getSize(new THREE.Vector2());
      this.resize(size.x, size.y);
    }
    if (g.shadows !== this.renderer.shadowMap.enabled || g.shadowSize !== prev.shadowSize) {
      this.renderer.shadowMap.enabled = g.shadows;
      this.onShadowsChanged(g.shadows, g.shadowSize);
    }
    this.applyPost(g);
  }

  /** Builds, rebuilds (when the depth chain is needed or not any more) or drops the post chain, then sets it. */
  private applyPost(g: GraphicsSettings): void {
    const full = needsFullChain(g);
    if (this.bloom && (!g.postFx || this.bloomFull !== full)) {
      this.bloom.dispose();
      this.bloom = null;
    }
    if (g.postFx && !this.bloom) {
      this.bloom = new Bloom(this.renderer, FX.Bloom, () => this.sunSource(), full);
      this.bloomFull = full;
      const size = this.renderer.getSize(new THREE.Vector2());
      this.bloom.setSize(size.x, size.y, this.pixelRatio);
    }
    this.bloom?.configure(g);
  }

  private bloomFull = false;

  /** Old "Bloom & colour grade" switch: the post chain on / off. */
  setPostFx(on: boolean): void {
    this.apply({ ...this.graphics, postFx: on });
  }

  /** The effects running now, for tests. */
  get postRunning() {
    return this.bloom?.running ?? null;
  }

  /** Where the god rays point (High with bloom on): the sky dome's sun, or null when it is hidden. */
  setSunSource(source: () => SunSource | null): void {
    this.sunSource = source;
  }

  /** God ray strength last frame (0 = off or no bloom), for tests. */
  get godRayStrength(): number {
    return this.bloom?.godRays?.lastStrength ?? 0;
  }

  /** Depth of field running (Graphics tab; render/depthOfField.ts), for tests. */
  get dofOn(): boolean {
    return !!this.bloom?.running.dof;
  }
  get bloomOn(): boolean {
    return this.bloom !== null;
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.bloom) this.bloom.render(scene, camera);
    else this.renderer.render(scene, camera);
  }

  get presetValues() {
    return this.preset;
  }

  get currentPixelRatio() {
    return this.pixelRatio;
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.bloom?.setSize(width, height, this.pixelRatio);
  }

  /** Tried first when the frame rate is low (the game thins its grass): returns what it lowered, or null when it
   *  cannot lower anything more (then bloom, resolution and shadows step down as before). */
  onLowFrameRate: (() => string | null) | null = null;

  /** Tests only: keep the current quality (the headless browser is always slow). */
  holdQuality = false;

  /** Call once per frame with the real frame time. */
  monitor(realDt: number): void {
    if (this.holdQuality || !this.graphics.autoQuality) return;
    this.elapsed += realDt;
    if (this.elapsed < AutoQuality.warmupSeconds) return;
    this.frameTimes.push(realDt);
    this.sampleTime += realDt;
    if (this.sampleTime < AutoQuality.sampleSeconds) return;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.frameTimes = [];
    this.sampleTime = 0;
    if (1 / avg >= AutoQuality.stepDownBelowFps) return;
    const lowered = this.onLowFrameRate?.() ?? null;
    if (lowered) {
      console.info(`[quality] low frame rate (${(1 / avg).toFixed(0)} fps): ${lowered}`);
    } else if (this.bloom) {
      this.bloom.dispose();
      this.bloom = null;
      console.info(`[quality] low frame rate (${(1 / avg).toFixed(0)} fps): bloom off`);
    } else if (this.pixelRatio - AutoQuality.pixelRatioStep >= AutoQuality.minPixelRatio) {
      this.pixelRatio -= AutoQuality.pixelRatioStep;
      this.renderer.setPixelRatio(this.pixelRatio);
      const size = this.renderer.getSize(new THREE.Vector2());
      this.renderer.setSize(size.x, size.y, false);
      console.info(`[quality] low frame rate (${(1 / avg).toFixed(0)} fps): pixel ratio -> ${this.pixelRatio.toFixed(2)}`);
    } else if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.enabled = false;
      this.onShadowsChanged(false, this.graphics.shadowSize);
      console.info(`[quality] low frame rate (${(1 / avg).toFixed(0)} fps): shadows off`);
    }
  }
}
