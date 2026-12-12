// The lost villager's 3D body (game/human/humanState.ts holds where it is): the shared anime base model in
// the villager outfit (concept/anime/outfits.js LOOKS.villager: chestnut hair, linen blouse, moss skirt, cream
// apron, belt and pouch, rust kerchief). The model and its code download only once a villager is present
// (dynamic import; the browser caches the shared model file, so the spirit and the villager download it once).
// Until it arrives a soft glow stands in. It walks on the ground with the spirit's walk pose (SpiritAnimator,
// grounded: no float or flight), its stride driven by how far it really moved. Numbers: humanTuning.json
// Body / Anim / Look.
import * as THREE from 'three';
import type { HumanLookKey, HumanTuning } from '../data/humanTypes';
import type { SpiritAnimTuning } from '../data/spiritTypes';
import { SpiritAnimator } from './spiritAnimator';
import type { LoadedCharacter } from '../../concept/anime/characters.js';
import vrmUrl from '../../concept/anime/base.vrm?url';

export interface HumanView {
  present: boolean;
  x: number;
  z: number;
  /** radians, direction (cos, sin) in x / z */
  heading: number;
  /** m/s that counts as its full walking speed */
  maxSpeed: number;
  /** World seconds per real second right now (menus slow the world). */
  timeScale: number;
  /** Hide the body (a first-person camera). */
  eyeView?: boolean;
  /** Which villager look (outfits.js LOOKS key). */
  look: HumanLookKey;
}

const MODEL_HEIGHT = 1.6; // m: the base model's height
const GLOW_WIDTH = 0.55; // × model height, stand-in glow

/** Same source as the spirit (a page may host the model elsewhere: <meta name="spirit-model">). */
function modelUrl(): string {
  return document.querySelector<HTMLMetaElement>('meta[name="spirit-model"]')?.content || vrmUrl;
}

function glowTexture(color: string): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const col = new THREE.Color(color);
  const rgb = `${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)}`;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, `rgba(${rgb},0.95)`);
  gr.addColorStop(0.4, `rgba(${rgb},0.45)`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class HumanBody {
  readonly group = new THREE.Group();
  private model = new THREE.Group();
  private standIn: THREE.Sprite;
  private char: LoadedCharacter | null = null;
  private lighting: ((camera: THREE.Camera) => void) | null = null;
  private loading = false;
  /** The look loaded or loading now. */
  private lookKey: HumanLookKey | null = null;
  private anim: SpiritAnimator | null = null;
  private readonly animTuning: SpiritAnimTuning;
  private last = new THREE.Vector2();
  private lastHeading = 0;
  private hasLast = false;
  /** Set when the model failed to load (the glow stays). */
  failed = false;

  constructor(
    private t: HumanTuning,
    spiritAnim: SpiritAnimTuning,
    private ground: (x: number, z: number) => number,
  ) {
    this.animTuning = { ...spiritAnim, ...(t.Anim as Partial<SpiritAnimTuning>) };
    this.group.name = 'human';
    this.group.visible = false;
    this.model.scale.setScalar(t.Body.ModelScale);
    this.group.add(this.model);
    const h = MODEL_HEIGHT * t.Body.ModelScale;
    this.standIn = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(t.Look.StandInColor), transparent: true, depthWrite: false }));
    this.standIn.scale.set(GLOW_WIDTH * h, h, 1);
    this.standIn.position.y = h / 2;
    this.group.add(this.standIn);
  }

  get loaded(): boolean {
    return !!this.char;
  }

  /** The look shown now (null before any). */
  get look(): HumanLookKey | null {
    return this.lookKey;
  }

  get loadStarted(): boolean {
    return this.loading;
  }

  /** Starts downloading the model and its code (once per look; a new villager with another look reloads it). */
  load(look: HumanLookKey): void {
    if (this.loading && this.lookKey === look) return;
    if (this.char) {
      this.model.remove(this.char.root);
      this.char = null;
      this.anim = null;
    }
    this.loading = true;
    this.failed = false;
    this.lookKey = look;
    Promise.all([import('../../concept/anime/characters.js'), import('../../concept/anime/outfits.js'), import('../../concept/anime/genshinShader.js')])
      .then(async ([chars, outfits, shader]) => {
        const c = await chars.loadCharacter(modelUrl(), outfits.LOOKS[look]);
        if (this.lookKey !== look) return; // another look was asked for meanwhile
        this.char = c;
        this.model.add(c.root);
        this.lighting = shader.updateLighting;
        const vrm = c.vrm as { humanoid?: { getNormalizedBoneNode(n: string): THREE.Object3D | null } };
        this.anim = new SpiritAnimator(this.animTuning, (n) => vrm.humanoid?.getNormalizedBoneNode(n));
        this.standIn.visible = false;
      })
      .catch((e: unknown) => {
        this.failed = true;
        console.warn('Villager model failed to load; the glow stays', e);
      });
  }

  update(dt: number, time: number, v: HumanView, camera: THREE.Camera): void {
    this.group.visible = v.present;
    if (!v.present) {
      this.hasLast = false;
      return;
    }
    this.load(v.look);
    this.group.position.set(v.x, this.ground(v.x, v.z), v.z);
    // The model faces +Z; heading h points along (cos h, sin h).
    this.group.rotation.y = Math.PI / 2 - v.heading;
    this.model.visible = !v.eyeView;
    this.standIn.visible = !this.char && !v.eyeView;
    let speed = 0;
    let turn = 0;
    const worldDt = dt * v.timeScale;
    if (this.hasLast && worldDt > 1e-6) {
      speed = Math.hypot(v.x - this.last.x, v.z - this.last.y) / worldDt;
      turn = Math.atan2(Math.sin(v.heading - this.lastHeading), Math.cos(v.heading - this.lastHeading)) / worldDt;
    }
    this.last.set(v.x, v.z);
    this.lastHeading = v.heading;
    this.hasLast = true;
    this.anim?.update({ dt, time, speed: speed * v.timeScale, maxSpeed: v.maxSpeed * v.timeScale, turnRate: turn, lift: 0, crouch: 0 });
    if (!this.char) return;
    this.char.update(dt, time);
    this.lighting?.(camera);
  }

  /** Where a camera looks on the body. */
  focus(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.group.position).setY(this.group.position.y + this.t.Body.CameraTargetHeight);
  }

  /** Walk pose weights (tests). */
  get walkWeight(): number {
    return this.anim?.weights().walk ?? 0;
  }
}
