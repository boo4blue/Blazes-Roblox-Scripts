// Bloom (High quality only): bright pixels — glowing particles, emissive mushrooms and crystals — bleed
// soft light. The scene renders into a half-float buffer; OutputPass applies tone mapping and sRGB like
// a direct render would. Numbers in fxTuning.json Bloom.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { FxTuning } from '../data/fxTypes';

export class Bloom {
  private composer: EffectComposer;
  private pass: RenderPass;

  constructor(renderer: THREE.WebGLRenderer, t: FxTuning['Bloom']) {
    const size = renderer.getSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(Math.max(size.x, 1), Math.max(size.y, 1), { type: THREE.HalfFloatType });
    this.composer = new EffectComposer(renderer, target);
    this.pass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    this.composer.addPass(this.pass);
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(Math.max(size.x, 1), Math.max(size.y, 1)), t.Strength, t.Radius, t.Threshold));
    this.composer.addPass(new OutputPass());
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    this.pass.scene = scene;
    this.pass.camera = camera;
    this.composer.render();
  }

  dispose(): void {
    this.composer.dispose();
  }
}
