// WebGL renderer with quality presets and an automatic step-down: if the average frame rate stays
// low, it turns bloom off first, then lowers the resolution, then turns shadows off.
import * as THREE from 'three';
import { AutoQuality, QUALITY_PRESETS, Render, type QualityLevel } from '../config/webTuning';
import { FX } from '../data/fxTypes';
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

  /** postFx: "Bloom & colour grade" from Settings (on by default; render/bloom.ts). */
  constructor(canvas: HTMLCanvasElement, readonly quality: QualityLevel, postFx = true) {
    this.preset = QUALITY_PRESETS[quality];
    installFogDisplayColor(); // same fog colour with and without the post chain
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.preset.antialias, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = Render.toneMappingExposure;
    this.renderer.shadowMap.enabled = this.preset.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, this.preset.pixelRatioCap);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.setPostFx(postFx);
  }

  /** Bloom & colour grade on / off (Settings). Ambient occlusion and god rays come with it on High only. */
  setPostFx(on: boolean): void {
    if (on === (this.bloom !== null)) return;
    if (on) {
      this.bloom = new Bloom(this.renderer, FX.Bloom, () => this.sunSource(), this.quality === 'high');
      const size = this.renderer.getSize(new THREE.Vector2());
      this.bloom.setSize(size.x, size.y, this.pixelRatio);
    } else {
      this.bloom?.dispose();
      this.bloom = null;
    }
  }

  /** Where the god rays point (High with bloom on): the sky dome's sun, or null when it is hidden. */
  setSunSource(source: () => SunSource | null): void {
    this.sunSource = source;
  }

  /** God ray strength last frame (0 = off or no bloom), for tests. */
  get godRayStrength(): number {
    return this.bloom?.godRays?.lastStrength ?? 0;
  }

  /** Depth of field running (High with bloom on; render/depthOfField.ts), for tests. */
  get dofOn(): boolean {
    return (this.bloom?.dof ?? null) !== null;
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
    if (this.holdQuality) return;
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
      this.onShadowsChanged(false, this.preset.shadowMapSize);
      console.info(`[quality] low frame rate (${(1 / avg).toFixed(0)} fps): shadows off`);
    }
  }
}
