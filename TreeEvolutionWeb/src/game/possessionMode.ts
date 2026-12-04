// Step 6b: the Possession / Shared Sight mode: ties the link logic (possession.ts) to its camera
// (possessionCamera.ts), HUD (ui/possessionHud.ts) and input (joystick + keyboard, like limb control).
// app.ts starts it from a friendly creature's card and calls the update functions each frame.
import * as THREE from 'three';
import type { PossessionTuning } from '../data/beastTypes';
import type { HudRoot } from '../ui/hud';
import { PossessionHud } from '../ui/possessionHud';
import type { Creature } from '../world/creature';
import type { Interactable } from './interactable';
import { LimbInput } from './limbInput';
import { Possession, creatureName, type EndReason, type LinkKind, type PossessActionId, type PossessionHost } from './possession';
import { PossessionCamera, type ViewMode } from './possessionCamera';

const HUD_REFRESH_SECONDS = 0.2;

export interface PossessionModeDeps {
  camera: THREE.PerspectiveCamera;
  hud: HudRoot;
  tuning: PossessionTuning;
  joystick: { radius: number; deadzone: number };
  /** Drag-to-look settings (same as the tree view). */
  look: () => { degreesPerScreenHeight: number; sensitivity: number; invertY: boolean };
  ground(x: number, z: number): number;
  host: PossessionHost;
  body(it: Interactable): Creature | null;
  /** Entering / leaving the mode (hide the tree-view HUD, deselect). */
  modeChanged(on: boolean): void;
  toast(text: string): void;
  save(): void;
}

export class PossessionMode {
  readonly link: Possession;
  private cam: PossessionCamera;
  private hudView: PossessionHud;
  private input: LimbInput;
  private view: ViewMode = 'behind';
  private returning = false;
  private refresh = 0;
  private turn = 0;

  constructor(private d: PossessionModeDeps) {
    this.link = new Possession(d.tuning, d.host);
    this.cam = new PossessionCamera(d.camera, d.tuning.Camera, d.ground);
    this.input = new LimbInput(d.joystick.deadzone);
    this.hudView = new PossessionHud(d.hud.element, d.joystick.radius, {
      joystick: (x, y) => this.input.setJoystick(x, y),
      exit: () => this.exit(),
      toggleView: () => this.toggleView(),
      action: (id) => this.act(id as PossessActionId),
    });
    this.link.onEnd = (reason, kind, it) => this.ended(reason, kind, it);
  }

  get active(): boolean {
    return this.link.active !== null;
  }

  get viewMode(): ViewMode {
    return this.view;
  }

  /** '' when it started, otherwise why not (also shown as a toast). */
  start(kind: LinkKind, it: Interactable): string {
    const why = this.link.start(kind, it);
    if (why) {
      this.d.toast(why);
      return why;
    }
    const body = this.d.body(it)!;
    this.view = 'behind';
    this.returning = false;
    this.cam.beginGlide();
    this.cam.resetLook(-body.root.rotation.y); // the creature's heading
    this.input.enabled = kind === 'possess';
    this.input.reset();
    this.hudView.show(true, kind === 'possess');
    this.d.modeChanged(true);
    this.refresh = HUD_REFRESH_SECONDS;
    this.d.toast(kind === 'possess' ? `You possess the ${creatureName(it)}` : `You see through the ${creatureName(it)}'s eyes`);
    return '';
  }

  /** The Return button. */
  exit(): void {
    this.link.end('return');
  }

  private ended(reason: EndReason, kind: LinkKind, it: Interactable): void {
    const body = this.d.body(it);
    if (body) body.bodyHidden = false;
    this.input.enabled = false;
    this.input.reset();
    this.hudView.show(false, false);
    this.cam.beginGlide();
    this.returning = true;
    this.d.modeChanged(false);
    const name = creatureName(it);
    if (reason === 'mana') this.d.toast(`Out of Mana: back to the tree`);
    else if (reason === 'hurt') {
      it.events.damaged?.(); // it runs for it
      this.d.toast(`Your ${name} is badly hurt: back to the tree, and it flees`);
    } else if (reason === 'lost') this.d.toast(`The link to the ${name} broke: back to the tree`);
    else this.d.toast(kind === 'possess' ? `You let go of the ${name}` : `You stop sharing the ${name}'s sight`);
    this.d.save();
  }

  toggleView(): void {
    this.view = this.view === 'behind' ? 'eye' : 'behind';
    this.refresh = HUD_REFRESH_SECONDS;
  }

  private act(id: PossessActionId): void {
    const msg = this.link.act(id);
    if (msg) this.d.toast(msg);
    this.refresh = HUD_REFRESH_SECONDS;
  }

  /** Right-side drags look around; true when used here. */
  look(dx: number, dy: number, h: number): boolean {
    if (!this.active) return false;
    const l = this.d.look();
    this.cam.addLookDrag(dx, dy, h, l.degreesPerScreenHeight, l.sensitivity, l.invertY);
    return true;
  }

  releaseInput(): void {
    this.hudView.releaseAll();
    this.input.reset();
  }

  /** World time, before the creatures update: movement input, Mana drain, snap-back. */
  updateWorld(worldDt: number): void {
    const l = this.link.active;
    if (!l) return;
    if (l.kind === 'possess') {
      const s = this.input.steer();
      this.turn = s.turn;
      const yaw = (this.cam.viewYaw * Math.PI) / 180;
      this.link.setMove(Math.cos(yaw) * s.forward, Math.sin(yaw) * s.forward);
    } else this.turn = 0;
    this.link.tick(worldDt);
  }

  /** Real time, after the tree-view rig and the limb camera wrote their poses. */
  updateCamera(realDt: number): void {
    const l = this.link.active;
    const body = l ? this.d.body(l.it) : null;
    if (l && body) {
      this.cam.turn(this.turn, realDt);
      this.cam.update(realDt, body.root.position, this.view);
      body.bodyHidden = this.view === 'eye';
    } else if (this.returning) this.returning = this.cam.update(realDt, null, this.view);
  }

  /** Real time: HUD numbers and buttons. */
  updateHud(realDt: number): void {
    if (!this.active) return;
    this.refresh += realDt;
    if (this.refresh < HUD_REFRESH_SECONDS) return;
    this.refresh = 0;
    const s = this.link.status();
    this.hudView.setStatus(s.title, s.line, s.warn, this.link.seen(this.cam.viewYaw), this.view);
    this.hudView.setActions(this.link.actions());
  }

  layout(): void {
    const hud = this.d.hud;
    const L = hud.layout;
    this.hudView.layout(hud.scale, L.safe, L.resourcePanel.x + L.resourcePanel.w);
  }
}
