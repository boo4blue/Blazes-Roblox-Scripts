// Spirit Servant 3D body: the anime spirit from the character viewer (concept/anime: shared VRM base body,
// cel shader, pale-gold look, motes and halo). The model and its code are only downloaded once she is
// summoned (dynamic import, ~11 MB model). Until it arrives a soft glow stands in for her. She floats a
// little above the ground with a slow bob (higher while flying), is hidden while faded or inside a body (a
// small glow then rides above the body she possesses). Her poses: world/spiritAnimator.ts. Moments
// (event()): she dives into a body she possesses and rises out of it on release, sinks and dissolves
// when she fades, and grows back when she re-forms or is summoned.
import * as THREE from 'three';
import type { SpiritAnimTuning, SpiritBodyTuning } from '../data/spiritTypes';
import { SpiritAnimator, type CastKind } from './spiritAnimator';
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
  /** m above her float height (flying). */
  lift: number;
  /** 0..1: how much of the flying pose applies (spiritFlight.lift()). */
  flying: number;
  /** 0..1 takeoff / landing squat. */
  crouch: number;
  /** m per world second that counts as her full speed now. */
  maxSpeed: number;
  /** World seconds per real second right now (menus slow the world). */
  timeScale: number;
  /** Her form's look (spiritForms.ts): aura colour and size, body size; omitted = her starting look. */
  look?: SpiritLook;
  /** Feet height while she is down in the dug spaces (connected underground phase 2); omitted = the ground. */
  floorY?: number;
  /** × size from Shrink (game/spiritUnder.ts); omitted = 1. */
  shrink?: number;
}

export interface SpiritLook {
  color: string;
  /** m (0 = no aura). */
  aura: number;
  /** × body size. */
  scale: number;
  opacity: number;
  /** ± opacity of the slow pulse, and its rate. */
  pulse: number;
  pulseHz: number;
}

export type SpiritMoment = 'bolt' | 'haunt' | 'ward' | 'possess' | 'release' | 'fade' | 'reform';

type Move = { kind: 'dive' | 'emerge' | 'fade' | 'reform'; t: number; dur: number; from: THREE.Vector3; to: THREE.Vector3; prevSpin?: number };

const MODEL_HEIGHT = 1.6; // m: the base model's height
const GLOW_SIZE = 0.9; // stand-in glow, × body scale
const HOST_GLOW_SIZE = 0.45; // m
const HOST_GLOW_LIFT = 0.55; // m above the possessed body's origin

/** The page may host the model elsewhere (a hosted copy too large for its file list): <meta name="spirit-model" content="url">. */
function modelUrl(): string {
  return document.querySelector<HTMLMetaElement>('meta[name="spirit-model"]')?.content || vrmUrl;
}

/** White soft disc for the form aura (tinted by the form's colour). */
function auraTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)');
  gr.addColorStop(0.45, 'rgba(255,255,255,0.35)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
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
  /** Her form's aura (behind her, tinted); hidden in her starting form. */
  private aura: THREE.Sprite;
  private auraColor = '';
  private char: LoadedCharacter | null = null;
  private fxTick: ((dt: number, t: number) => void) | null = null;
  private lighting: ((camera: THREE.Camera) => void) | null = null;
  private loading = false;
  private anim: SpiritAnimator | null = null;
  private move: Move | null = null;
  private last = new THREE.Vector3();
  private lastHeading = 0;
  private hasLast = false;
  /** × size from Shrink now (the camera target height). */
  private sizeNow = 1;
  private lastHost: THREE.Vector3 | null = null;
  /** Set when the model failed to load (the glow stays). */
  failed = false;
  /** Bytes of her model downloaded so far, and the total (0: not known yet). */
  received = 0;
  total = 0;

  constructor(
    private t: SpiritBodyTuning,
    private a: SpiritAnimTuning,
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
    this.aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: auraTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.aura.name = 'spirit-aura';
    this.aura.position.y = (MODEL_HEIGHT * t.ModelScale) / 2;
    this.aura.renderOrder = -1;
    this.aura.visible = false;
    this.group.add(this.aura);
  }

  /** Her form's aura and body size. */
  private applyLook(look: SpiritLook | undefined, time: number, hidden: boolean, shrink = 1): void {
    const scale = (look?.scale ?? 1) * shrink;
    this.sizeNow = shrink; // the camera target follows Shrink only (form sizes keep the old target)
    this.model.scale.setScalar(this.t.ModelScale * scale);
    this.standIn.scale.set(GLOW_SIZE * this.t.ModelScale * scale, MODEL_HEIGHT * this.t.ModelScale * scale, 1);
    const on = !!look && look.aura > 0 && !hidden;
    this.aura.visible = on;
    if (!on || !look) return;
    const m = this.aura.material as THREE.SpriteMaterial;
    if (this.auraColor !== look.color) {
      m.color.set(look.color);
      this.auraColor = look.color;
    }
    this.aura.position.y = (MODEL_HEIGHT * this.t.ModelScale * scale) / 2;
    this.aura.scale.set(look.aura, look.aura * 1.25, 1);
    m.opacity = Math.max(0, Math.min(1, look.opacity + look.pulse * Math.sin(time * Math.PI * 2 * look.pulseHz)));
  }

  /** The aura showing now and its colour (tests). */
  get auraState(): { visible: boolean; color: string; size: number } {
    return { visible: this.aura.visible, color: this.auraColor, size: this.aura.scale.x };
  }

  /** Add to the scene (the host glow lives outside her group). */
  addTo(scene: THREE.Scene): void {
    scene.add(this.group, this.hostGlow);
  }

  /** Her model has started downloading (or is done). */
  get loadStarted(): boolean {
    return this.loading;
  }

  get loaded(): boolean {
    return !!this.char;
  }

  /** While her body loads (only the glow shows): "arriving…", then "arriving 45%" (or "arriving 4.2 MB" if the size is unknown); '' once loaded or not loading. */
  /** 0..1 of her model downloaded (0 while the size is unknown). */
  get loadedFraction(): number {
    return this.total > 0 ? Math.min(1, this.received / this.total) : 0;
  }

  get loadingText(): string {
    if (this.char || !this.loading || this.failed) return ''; // failed: the glow stays (warned in the console)
    if (this.received <= 0) return 'arriving…';
    if (this.total > 0) return `arriving ${Math.min(99, Math.floor((100 * this.received) / this.total))}%`;
    return `arriving ${(this.received / 1e6).toFixed(1)} MB`;
  }

  /** Starts downloading her model and its code (once). */
  load(): void {
    if (this.loading) return;
    this.loading = true;
    Promise.all([import('../../concept/anime/characters.js'), import('../../concept/anime/outfits.js'), import('../../concept/anime/fx.js'), import('../../concept/anime/genshinShader.js')])
      .then(async ([chars, outfits, fx, shader]) => {
        const c = await chars.loadCharacter(modelUrl(), outfits.LOOKS.spirit, (got, total) => {
          this.received = got;
          this.total = total;
        });
        this.char = c;
        this.model.add(c.root);
        this.fxTick = fx.spiritFx(c.root);
        this.lighting = shader.updateLighting;
        const vrm = c.vrm as { humanoid?: { getNormalizedBoneNode(n: string): THREE.Object3D | null } };
        this.anim = new SpiritAnimator(this.a, (n) => vrm.humanoid?.getNormalizedBoneNode(n));
        this.standIn.visible = false;
      })
      .catch((e: unknown) => {
        this.failed = true;
        console.warn('Spirit model failed to load; the glow stays', e);
      });
  }

  /** A moment of hers: skill casts play a pose, the others a short move of her whole body. */
  event(kind: SpiritMoment, x: number, y: number, z: number, to?: { x: number; y: number; z: number }): void {
    if (kind === 'bolt' || kind === 'haunt' || kind === 'ward') {
      if (!this.group.visible) return; // cast from inside a body
      let yaw = 0;
      if (to) {
        yaw = Math.atan2(to.x - this.group.position.x, to.z - this.group.position.z) - this.group.rotation.y;
        yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
      }
      this.anim?.play(kind as CastKind, yaw);
      return;
    }
    const A = this.a;
    const here = this.group.position.clone();
    const at = new THREE.Vector3(x, y, z);
    if (kind === 'possess') this.move = { kind: 'dive', t: 0, dur: A.DiveSeconds, from: this.hasLast ? here : at.clone(), to: at };
    else if (kind === 'release') this.move = { kind: 'emerge', t: 0, dur: A.EmergeSeconds, from: this.lastHost?.clone() ?? at.clone(), to: at.setY(this.ground(x, z) + this.t.FloatHeight) };
    else if (kind === 'fade') this.move = { kind: 'fade', t: 0, dur: A.FadeSeconds, from: here, to: here.clone().setY(here.y - A.FadeSink) };
    else {
      at.setY(this.ground(x, z) + this.t.FloatHeight);
      this.move = { kind: 'reform', t: 0, dur: A.ReformGrowSeconds, from: at, to: at.clone() };
    }
  }

  /** The moment playing now ('' when none), for tests. */
  get moment(): string {
    return this.move?.kind ?? '';
  }

  /** Animator for tests / debug (null until the model has loaded). */
  get animator(): SpiritAnimator | null {
    return this.anim;
  }

  update(dt: number, time: number, v: SpiritView, camera: THREE.Camera): void {
    const own = v.summoned && !v.faded && !v.host;
    this.hostGlow.visible = v.summoned && !!v.host;
    if (v.host) {
      this.hostGlow.position.set(v.host.x, v.host.y + HOST_GLOW_LIFT, v.host.z);
      (this.hostGlow.material as THREE.SpriteMaterial).opacity = 0.6 + 0.25 * Math.sin(time * 2);
      this.lastHost = new THREE.Vector3(v.host.x, v.host.y, v.host.z);
    }
    const m = this.move;
    if (m) {
      m.t += dt;
      if (m.t >= m.dur) this.move = null;
    }
    if (m && this.move) {
      this.playMove(m, dt, time, camera);
      return;
    }
    this.group.visible = own;
    this.group.scale.setScalar(1);
    if (!own) {
      this.hasLast = false;
      return;
    }
    const bob = this.t.BobHeight * Math.sin(time * Math.PI * 2 * this.t.BobHz);
    const k = v.shrink ?? 1;
    this.group.position.set(v.x, (v.floorY ?? this.ground(v.x, v.z)) + (this.t.FloatHeight + bob) * k + v.lift, v.z);
    // The model faces +Z; heading h points along (cos h, sin h).
    this.group.rotation.y = Math.PI / 2 - v.heading;
    this.model.visible = !v.eyeView;
    this.standIn.visible = !this.char && !v.eyeView;
    this.applyLook(v.look, time, v.eyeView, k);
    // Measured speed (world m/s) and turn rate drive the stride and the bank.
    let speed = 0;
    let turn = 0;
    let climb = 0;
    const worldDt = dt * v.timeScale;
    if (this.hasLast && worldDt > 1e-6) {
      speed = Math.hypot(v.x - this.last.x, v.z - this.last.z) / worldDt;
      climb = (v.lift - this.last.y) / worldDt / Math.max(v.maxSpeed, 1e-6);
      turn = Math.atan2(Math.sin(v.heading - this.lastHeading), Math.cos(v.heading - this.lastHeading)) / worldDt;
    }
    this.last.set(v.x, v.lift, v.z);
    this.lastHeading = v.heading;
    this.hasLast = true;
    this.anim?.update({ dt, time, speed: speed * v.timeScale, maxSpeed: v.maxSpeed * v.timeScale, turnRate: turn, lift: v.flying, crouch: v.crouch, climb });
    this.tickModel(dt, time, camera);
  }

  private tickModel(dt: number, time: number, camera: THREE.Camera): void {
    if (!this.char) return;
    this.char.update(dt, time);
    this.fxTick?.(dt, time);
    this.lighting?.(camera);
  }

  /** Dive / emerge / fade / re-form: her whole body moves, spins and scales. */
  private playMove(m: Move, dt: number, time: number, camera: THREE.Camera): void {
    const A = this.a;
    const k = Math.min(1, m.t / m.dur);
    const e = k * k * (3 - 2 * k); // smoothstep
    this.group.visible = true;
    this.model.visible = true;
    this.standIn.visible = !this.char;
    this.group.position.lerpVectors(m.from, m.to, e);
    let scale = 1;
    if (m.kind === 'dive') {
      this.group.position.y += A.DiveArc * Math.sin(Math.PI * k);
      scale = 1 + (A.DiveEndScale - 1) * e;
    } else if (m.kind === 'emerge') {
      this.group.position.y += A.DiveArc * Math.sin(Math.PI * k);
      scale = A.DiveEndScale + (1 - A.DiveEndScale) * e;
    } else if (m.kind === 'fade') scale = 1 - e;
    else scale = Math.max(0.001, e);
    this.group.scale.setScalar(Math.max(0.001, scale));
    const spin = m.kind === 'dive' || m.kind === 'fade' ? e : 1 - e;
    this.group.rotation.y += A.SpinTurns * 2 * Math.PI * (spin - (m.prevSpin ?? 0));
    m.prevSpin = spin;
    this.anim?.update({ dt, time, speed: 0, maxSpeed: 1, turnRate: 0, lift: m.kind === 'dive' ? 1 : 0, crouch: 0 });
    this.tickModel(dt, time, camera);
  }

  /** Where the control camera looks. */
  focus(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.group.position).setY(this.group.position.y + this.t.CameraTargetHeight * this.t.ModelScale * this.sizeNow);
  }
}
