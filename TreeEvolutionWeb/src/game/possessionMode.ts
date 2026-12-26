// Step 6b: the Possession / Shared Sight mode: ties the link logic (possession.ts) to its camera
// (possessionCamera.ts), HUD (ui/possessionHud.ts) and input (joystick + keyboard, like limb control).
// app.ts starts it from a friendly creature's card and calls the update functions each frame.
import * as THREE from 'three';
import type { PossessionTuning } from '../data/beastTypes';
import { lookInvertY } from '../config/webTuning';
import type { HudRoot } from '../ui/hud';
import { PossessionHud } from '../ui/possessionHud';
import type { Creature } from '../world/creature';
import type { Interactable } from './interactable';
import { LimbInput } from './limbInput';
import { Possession, creatureName, type EndReason, type LinkKind, type PossessAction, type PossessActionId, type PossessionHost } from './possession';
import { PossessionCamera, type CameraSpace, type ViewMode } from './possessionCamera';
import { clearOccluder } from '../render/occluder';

/** Spirit Servant: what the camera follows while the player steers her. */
export interface SpiritFocus {
  pos: THREE.Vector3;
  /** radians, creature heading convention (cos, sin) in x / z */
  heading: number;
  /** Select radius of the body she holds (m): the camera pulls back for big ones. Omitted for her own body. */
  radius?: number;
  /** × her size from Shrink (connected underground phase 2): the camera comes in closer. Omitted = 1. */
  shrink?: number;
  setHidden(on: boolean): void;
}

const HUD_REFRESH_SECONDS = 0.2;

/** Something the player steers directly (no Mana link): the Spirit Servant (spiritControl.ts) or the player's own
 *  human (player/playerLink.ts). */
export interface ControlPawn {
  /** '' when control started, otherwise why not. */
  begin(): string;
  end(): void;
  /** World time: joystick direction in world space; input 0..1; camera pitch (deg, up +); stick forward part. */
  steer(x: number, z: number, dt: number, input?: number, pitchDeg?: number, forward?: number): void;
  actions(): PossessAction[];
  act(id: string): string;
  status(): { title: string; line: string; warn: string };
}
export type PawnKind = 'spirit' | 'human';
interface PawnSlot {
  link: ControlPawn;
  focus: () => SpiritFocus | null;
  /** Toasts on taking over / letting go. */
  startText: string;
  endText: string;
}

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
  /** UI units the action buttons sit higher while you are the human (the hand bar is under them). */
  humanActionLift = 0;
  private input: LimbInput;
  private view: ViewMode = 'behind';
  private returning = false;
  private refresh = 0;
  private turn = 0;
  private pawns: Partial<Record<PawnKind, PawnSlot>> = {};
  /** The pawn the player steers now (null = none, or a creature link). */
  private on: PawnKind | null = null;
  /** Tapping the status panel while steering her (app: opens her menu). */
  onSpiritStatus: (() => void) | null = null;
  /** The Return button while playing as the human (app: switch back to the tree). */
  onHumanExit: (() => void) | null = null;

  private get spiritOn(): boolean {
    return this.on === 'spirit';
  }

  private get pawn(): PawnSlot | null {
    return this.on ? (this.pawns[this.on] ?? null) : null;
  }

  /** The walk space for the camera underground (connected underground phase 2). */
  setSpace(space: CameraSpace | null): void {
    this.cam.space = space;
  }

  /** Tree crowns the behind camera keeps out of (game/canopyAvoid.ts). */
  setCrowns(crowns: PossessionCamera['crowns']): void {
    this.cam.crowns = crowns;
  }

  constructor(private d: PossessionModeDeps) {
    this.link = new Possession(d.tuning, d.host);
    this.cam = new PossessionCamera(d.camera, d.tuning.Camera, d.ground);
    this.input = new LimbInput(d.joystick.deadzone);
    this.hudView = new PossessionHud(d.hud.element, d.joystick.radius, {
      joystick: (x, y) => this.input.setJoystick(x, y),
      exit: () => this.exit(),
      toggleView: () => this.toggleView(),
      action: (id) => this.act(id as PossessActionId),
      statusTap: () => {
        if (this.on === 'spirit') this.onSpiritStatus?.();
      },
    });
    this.link.onEnd = (reason, kind, it) => this.ended(reason, kind, it);
  }

  get active(): boolean {
    return this.link.active !== null || this.on !== null;
  }

  /** True while the player steers the Spirit Servant. */
  get steeringSpirit(): boolean {
    return this.spiritOn;
  }

  /** True while the player plays as their own human. */
  get steeringHuman(): boolean {
    return this.on === 'human';
  }

  attachSpirit(link: ControlPawn, focus: () => SpiritFocus | null): void {
    this.pawns.spirit = { link, focus, startText: 'You take over the Spirit Servant', endText: 'The spirit goes back to her own ways' };
  }

  attachHuman(link: ControlPawn, focus: () => SpiritFocus | null): void {
    this.pawns.human = { link, focus, startText: '', endText: '' };
  }

  /** Take over the Spirit Servant (no Mana, any distance). '' when it started. */
  startSpirit(): string {
    return this.startPawn('spirit', 'The spirit is not here');
  }

  /** Play as the human (role 'human'). '' when it started. */
  startHuman(): string {
    return this.startPawn('human', 'You have no body yet');
  }

  /** Leaves human control without the Return button's role switch (app: role changed elsewhere). */
  stopHuman(): void {
    if (this.on === 'human') this.endPawn();
  }

  private startPawn(kind: PawnKind, noBody: string): string {
    const slot = this.pawns[kind];
    if (!slot) return '';
    const why = this.active ? 'Return to the tree first' : slot.link.begin();
    const f = why ? null : slot.focus();
    if (why || !f) {
      if (!why) slot.link.end();
      this.d.toast(why || noBody);
      return why || 'no body';
    }
    this.on = kind;
    this.view = 'behind';
    this.returning = false;
    this.cam.beginGlide();
    this.cam.resetLook(f.heading);
    this.input.enabled = true;
    this.input.reset();
    this.hudView.show(true, true);
    this.hudView.setStatusTap(kind === 'spirit');
    this.hudView.setActionLift(kind === 'human' ? this.humanActionLift : 0); // above the hand bar (phase B)
    this.d.modeChanged(true);
    this.refresh = HUD_REFRESH_SECONDS;
    if (slot.startText) this.d.toast(slot.startText);
    return '';
  }

  private endPawn(): void {
    const slot = this.pawn;
    if (!slot) return;
    this.on = null;
    slot.link.end();
    slot.focus()?.setHidden(false);
    this.input.enabled = false;
    this.input.reset();
    this.hudView.show(false, false);
    this.hudView.setStatusTap(false);
    this.hudView.setActionLift(0);
    this.cam.beginGlide();
    this.returning = true;
    this.d.modeChanged(false);
    if (slot.endText) this.d.toast(slot.endText);
    this.d.save();
  }

  get viewMode(): ViewMode {
    return this.view;
  }

  /** '' when it started, otherwise why not (also shown as a toast). */
  start(kind: LinkKind, it: Interactable): string {
    const why = this.on === 'spirit' ? 'Let go of the spirit first' : this.on === 'human' ? 'Switch to the tree first' : this.link.start(kind, it);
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
    if (this.on === 'human' && this.onHumanExit) this.onHumanExit();
    else if (this.on) this.endPawn();
    else this.link.end('return');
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
    const msg = this.pawn ? this.pawn.link.act(id) : this.link.act(id);
    if (msg) this.d.toast(msg);
    this.refresh = HUD_REFRESH_SECONDS;
  }

  /** Right-side drags look around; true when used here. */
  look(dx: number, dy: number, h: number): boolean {
    if (!this.active) return false;
    const l = this.d.look();
    this.cam.addLookDrag(dx, dy, h, l.degreesPerScreenHeight, l.sensitivity, lookInvertY(l.invertY)); // drag up = look down (DragLook)
    return true;
  }

  releaseInput(): void {
    this.hudView.releaseAll();
    this.input.reset();
  }

  /** World time, before the creatures update: movement input, Mana drain, snap-back. */
  updateWorld(worldDt: number): void {
    if (this.pawn) {
      const s = this.input.steer();
      this.turn = s.turn;
      const yaw = (this.cam.viewYaw * Math.PI) / 180;
      this.pawn.link.steer(Math.cos(yaw) * s.forward, Math.sin(yaw) * s.forward, worldDt, Math.max(Math.abs(s.forward), Math.abs(s.turn)), this.cam.viewPitch, s.forward);
      return;
    }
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
    clearOccluder(); // cam.update sets it again while it follows a body
    if (this.pawn) {
      const f = this.pawn.focus();
      if (f) {
        this.cam.turn(this.turn, realDt);
        this.cam.update(realDt, f.pos, this.view, f.radius ?? 0, f.shrink ?? 1);
        f.setHidden(this.view === 'eye');
      }
      return;
    }
    const l = this.link.active;
    const body = l ? this.d.body(l.it) : null;
    if (l && body) {
      this.cam.turn(this.turn, realDt);
      this.cam.update(realDt, body.root.position, this.view, l.it.selectRadius);
      body.bodyHidden = this.view === 'eye';
    } else if (this.returning) this.returning = this.cam.update(realDt, null, this.view);
  }

  /** Real time: HUD numbers and buttons. */
  updateHud(realDt: number): void {
    if (!this.active) return;
    this.refresh += realDt;
    if (this.refresh < HUD_REFRESH_SECONDS) return;
    this.refresh = 0;
    if (this.pawn) {
      const s = this.pawn.link.status();
      this.hudView.setStatus(s.title, s.line, s.warn, '', this.view);
      this.hudView.setActions(this.pawn.link.actions());
      return;
    }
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
