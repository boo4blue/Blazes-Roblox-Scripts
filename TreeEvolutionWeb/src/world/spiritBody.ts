// Spirit Servant 3D body: the anime spirit from the character viewer (concept/anime: shared VRM base body,
// cel shader, pale-gold look, motes and halo). The model and its code are only downloaded once she is
// summoned (dynamic import, ~11 MB model). Until it arrives a soft glow stands in for her. She floats a
// little above the ground with a slow bob, is hidden while faded or inside a body (a small glow then
// rides above the body she possesses).
import * as THREE from 'three';
import type { SpiritBodyTuning } from '../data/spiritTypes';
import type { LoadedCharacter } from '../../concept/anime/characters.js';
import vrmUrl from '../../concept/anime/base.vrm?url';

export interface SpiritView {
  summoned: boolean;
  faded: boolean;
  x: number;
  z: number;
  /** radians, direction (cos, sin) in x / z */
  heading: number;
  /** Where the body she is in stands (null in her own body). */
  host: { x: number; y: number; z: number } | null;
  /** Hide her own body (the control camera's eye view). */
  eyeView: boolean;
}

const MODEL_HEIGHT = 1.6; // m: the base model's height
const GLOW_SIZE = 0.9; // stand-in glow, × body scale
const HOST_GLOW_SIZE = 0.45; // m
const HOST_GLOW_LIFT = 0.55; // m above the possessed body's origin

/** The page may host the model elsewhere (a hosted copy too large for its file list): <meta name="spirit-model" content="url">. */
function modelUrl(): string {
  return document.querySelector<HTMLMetaElement>('meta[name="spirit-model"]')?.content || vrmUrl;
}

function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,248,220,1)');
  gr.addColorStop(0.35, 'rgba(255,226,150,0.55)');
  gr.addColorStop(1, 'rgba(255,210,120,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class SpiritBody {
  readonly group = new THREE.Group();
  private model = new THREE.Group();
  private standIn: THREE.Sprite;
  private hostGlow: THREE.Sprite;
  private char: LoadedCharacter | null = null;
  private fxTick: ((dt: number, t: number) => void) | null = null;
  private lighting: ((camera: THREE.Camera) => void) | null = null;
  private loading = false;
  /** Set when the model failed to load (the glow stays). */
  failed = false;

  constructor(
    private t: SpiritBodyTuning,
    private ground: (x: number, z: number) => number,
  ) {
    this.group.name = 'spirit';
    this.group.visible = false;
    this.model.scale.setScalar(t.ModelScale);
    this.group.add(this.model);
    const tex = glowTexture();
    const mat = () => new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.standIn = new THREE.Sprite(mat());
    this.standIn.scale.set(GLOW_SIZE * t.ModelScale, MODEL_HEIGHT * t.ModelScale, 1);
    this.standIn.position.y = (MODEL_HEIGHT * t.ModelScale) / 2;
    this.group.add(this.standIn);
    this.hostGlow = new THREE.Sprite(mat());
    this.hostGlow.scale.setScalar(HOST_GLOW_SIZE);
    this.hostGlow.visible = false;
  }

  /** Add to the scene (the host glow lives outside her group). */
  addTo(scene: THREE.Scene): void {
    scene.add(this.group, this.hostGlow);
  }

  get loaded(): boolean {
    return !!this.char;
  }

  /** Starts downloading her model and its code (once). */
  load(): void {
    if (this.loading) return;
    this.loading = true;
    Promise.all([import('../../concept/anime/characters.js'), import('../../concept/anime/outfits.js'), import('../../concept/anime/fx.js'), import('../../concept/anime/genshinShader.js')])
      .then(async ([chars, outfits, fx, shader]) => {
        const c = await chars.loadCharacter(modelUrl(), outfits.LOOKS.spirit);
        this.char = c;
        this.model.add(c.root);
        this.fxTick = fx.spiritFx(c.root);
        this.lighting = shader.updateLighting;
        this.standIn.visible = false;
      })
      .catch((e: unknown) => {
        this.failed = true;
        console.warn('Spirit model failed to load; the glow stays', e);
      });
  }

  update(dt: number, time: number, v: SpiritView, camera: THREE.Camera): void {
    const own = v.summoned && !v.faded && !v.host;
    this.group.visible = own;
    this.hostGlow.visible = v.summoned && !!v.host;
    if (v.host) {
      this.hostGlow.position.set(v.host.x, v.host.y + HOST_GLOW_LIFT, v.host.z);
      (this.hostGlow.material as THREE.SpriteMaterial).opacity = 0.6 + 0.25 * Math.sin(time * 2);
    }
    if (!own) return;
    const bob = this.t.BobHeight * Math.sin(time * Math.PI * 2 * this.t.BobHz);
    this.group.position.set(v.x, this.ground(v.x, v.z) + this.t.FloatHeight + bob, v.z);
    // The model faces +Z; heading h points along (cos h, sin h).
    this.group.rotation.y = Math.PI / 2 - v.heading;
    this.model.visible = !v.eyeView;
    this.standIn.visible = !this.char && !v.eyeView;
    if (this.char) {
      this.char.update(dt, time);
      this.fxTick?.(dt, time);
      this.lighting?.(camera);
    }
  }

  /** Where the control camera looks. */
  focus(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.group.position).setY(this.group.position.y + this.t.CameraTargetHeight * this.t.ModelScale);
  }
}
