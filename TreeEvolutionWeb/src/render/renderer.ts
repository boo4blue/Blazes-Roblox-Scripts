// WebGL renderer with quality presets and an automatic step-down: if the average frame rate stays
// low, it lowers the resolution first, then turns shadows off.
import * as THREE from 'three';
import { AutoQuality, QUALITY_PRESETS, Render, type QualityLevel } from '../config/webTuning';

export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  private preset;
  private pixelRatio: number;
  private frameTimes: number[] = [];
  private sampleTime = 0;
  private elapsed = 0;
  onShadowsChanged: (enabled: boolean, mapSize: number) => void = () => {};

  constructor(canvas: HTMLCanvasElement, readonly quality: QualityLevel) {
    this.preset = QUALITY_PRESETS[quality];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.preset.antialias, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = Render.toneMappingExposure;
    this.renderer.shadowMap.enabled = this.preset.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, this.preset.pixelRatioCap);
    this.renderer.setPixelRatio(this.pixelRatio);
  }

  get presetValues() {
    return this.preset;
  }

  get currentPixelRatio() {
    return this.pixelRatio;
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
  }

  /** Call once per frame with the real frame time. */
  monitor(realDt: number): void {
    this.elapsed += realDt;
    if (this.elapsed < AutoQuality.warmupSeconds) return;
    this.frameTimes.push(realDt);
    this.sampleTime += realDt;
    if (this.sampleTime < AutoQuality.sampleSeconds) return;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.frameTimes = [];
    this.sampleTime = 0;
    if (1 / avg >= AutoQuality.stepDownBelowFps) return;
    if (this.pixelRatio - AutoQuality.pixelRatioStep >= AutoQuality.minPixelRatio) {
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
