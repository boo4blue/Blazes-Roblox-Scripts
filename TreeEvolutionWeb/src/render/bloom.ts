// Bloom & colour grade (every quality, Settings switch): bright pixels — glowing particles, emissive mushrooms
// and crystals — bleed soft light. The scene renders into a half-float buffer; OutputPass applies tone mapping
// and sRGB like a direct render would; the colour grade (colorGrade.ts) comes last. On High (`full`) ambient
// occlusion (ambientOcclusion.ts), god rays (godRays.ts) and depth of field (depthOfField.ts) are added to the scene
// before the bloom. Numbers in
// fxTuning.json Bloom.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { FxTuning } from '../data/fxTypes';
import { GodRaysPass, type SunSource } from './godRays';
import { aimAmbientOcclusion, createAmbientOcclusion } from './ambientOcclusion';
import { createColorGradePass } from './colorGrade';
import { DepthOfFieldPass, SceneDepthRenderPass } from './depthOfField';
import type { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';

export class Bloom {
  private composer: EffectComposer;
  private pass: RenderPass;
  /** Far-distance blur (render/depthOfField.ts); High only. */
  readonly dof: DepthOfFieldPass | null = null;
  /** Light shafts from the sun, before bloom (render/godRays.ts); High only. */
  readonly godRays: GodRaysPass | null = null;
  /** Soft contact shadows (render/ambientOcclusion.ts); High only. */
  readonly ao: GTAOPass | null = null;

  /** `full`: also ambient occlusion and god rays (High quality). */
  constructor(renderer: THREE.WebGLRenderer, t: FxTuning['Bloom'], sun: () => SunSource | null, full = true) {
    const size = renderer.getSize(new THREE.Vector2());
    const w = Math.max(size.x, 1);
    const h = Math.max(size.y, 1);
    // High: the targets carry the scene's depth for the depth of field (each its own depth texture).
    // depthTexture must be null, not undefined, when off: undefined overrides three's null default and the composer's
    // clone of the target then crashes (Medium / Low would not start).
    const target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthTexture: full ? new THREE.DepthTexture(w, h) : null });
    this.composer = new EffectComposer(renderer, target);
    if (full) this.composer.renderTarget2.depthTexture = new THREE.DepthTexture(w, h);
    const scenePass = full ? new SceneDepthRenderPass(new THREE.Scene(), new THREE.PerspectiveCamera()) : null;
    this.pass = scenePass ?? new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    this.composer.addPass(this.pass);
    if (full) {
      // The depth of field goes first: the scene's depth is still intact (later passes clear that target).
      this.dof = new DepthOfFieldPass(scenePass!);
      this.composer.addPass(this.dof);
      this.ao = createAmbientOcclusion(Math.max(size.x, 1), Math.max(size.y, 1));
      this.composer.addPass(this.ao);
      this.godRays = new GodRaysPass(sun);
      this.composer.addPass(this.godRays);
    }
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(Math.max(size.x, 1), Math.max(size.y, 1)), t.Strength, t.Radius, t.Threshold));
    this.composer.addPass(new OutputPass());
    this.composer.addPass(createColorGradePass());
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    this.pass.scene = scene;
    this.pass.camera = camera;
    if (this.ao) aimAmbientOcclusion(this.ao, scene, camera);
    this.godRays?.aim(camera);
    this.dof?.aim(camera);
    this.composer.render();
  }

  dispose(): void {
    this.composer.dispose();
  }
}
