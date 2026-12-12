// Bloom (High quality only): bright pixels — glowing particles, emissive mushrooms and crystals — bleed
// soft light. The scene renders into a half-float buffer; OutputPass applies tone mapping and sRGB like
// a direct render would; ambient occlusion (ambientOcclusion.ts) and god rays (godRays.ts)
// are added to the scene before the bloom. Numbers in
// fxTuning.json Bloom.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { FxTuning } from '../data/fxTypes';
import { GodRaysPass, type SunSource } from './godRays';
import { aimAmbientOcclusion, createAmbientOcclusion } from './ambientOcclusion';
import type { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';

export class Bloom {
  private composer: EffectComposer;
  private pass: RenderPass;
  /** Light shafts from the sun, before bloom (render/godRays.ts). */
  readonly godRays: GodRaysPass;
  /** Soft contact shadows (render/ambientOcclusion.ts). */
  readonly ao: GTAOPass;

  constructor(renderer: THREE.WebGLRenderer, t: FxTuning['Bloom'], sun: () => SunSource | null) {
    const size = renderer.getSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(Math.max(size.x, 1), Math.max(size.y, 1), { type: THREE.HalfFloatType });
    this.composer = new EffectComposer(renderer, target);
    this.pass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    this.composer.addPass(this.pass);
    this.ao = createAmbientOcclusion(Math.max(size.x, 1), Math.max(size.y, 1));
    this.composer.addPass(this.ao);
    this.godRays = new GodRaysPass(sun);
    this.composer.addPass(this.godRays);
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
    aimAmbientOcclusion(this.ao, scene, camera);
    this.godRays.aim(camera);
    this.composer.render();
  }

  dispose(): void {
    this.composer.dispose();
  }
}
