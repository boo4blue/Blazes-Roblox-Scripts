// Tap-to-act while controlling a root or branch: a tap picks the thing under the finger and opens a
// small card with what this limb can do with it (limb actions from tapTargets.ts plus skills the app
// adds). Choosing one runs it at once when the tip is already in reach, otherwise the limb auto-grows
// there (limbAutoGrow.ts) and runs it on arrival. Any joystick / key input cancels the auto-grow.
// Known limit: limb actions run through the normal in-reach action (nearest valid thing in reach of
// the tip), which is the tapped target in almost every case but not guaranteed when two are touching.
import * as THREE from 'three';
import type { AutoGrowTuning } from '../../data/growthTypes';
import { TapActionCard, type TapCardAction } from '../../ui/tapActionCard';
import type { BranchWorld } from './branchTypes';
import { costPerMetre } from './growthCosts';
import type { SteerInput } from './growthSteering';
import type { Limb } from './limb';
import type { LimbActionId } from './limbActions';
import { growNeeded, LimbAutoGrow } from './limbAutoGrow';
import { pickTapTarget, tapPlans, targetAlive, targetLabel, targetPoint, type TapPlan, type TapTarget } from './tapTargets';

export interface TapToActHost {
  camera: THREE.PerspectiveCamera;
  world: BranchWorld;
  controlled(): Limb | null;
  /** Metres the limb can still grow before its max length. */
  lengthLeft(limb: Limb): number;
  runAction(id: LimbActionId): void;
  /** Skills this limb could fire at the target from its tip (ids "skill:<id>"). */
  skillPlans(limb: Limb, target: TapTarget): TapPlan[];
  runSkill(id: string, target: TapTarget, origin: [number, number]): void;
  setView(yaw: number, pitch: number): void;
  toast(text: string): void;
}

const EMPTY_TEXT = 'Nothing this limb can do with it';
const fmt1 = (v: number) => v.toFixed(1);

export class TapToAct {
  readonly autoGrow: LimbAutoGrow;
  readonly card: TapActionCard;
  /** The tapped thing (kept after the card closes, for the skill bar) and the limb it was tapped for. */
  target: TapTarget | null = null;
  private limb: Limb | null = null;
  private plans: TapPlan[] = [];

  constructor(
    hudEl: HTMLElement,
    private h: TapToActHost,
    private t: AutoGrowTuning,
  ) {
    this.autoGrow = new LimbAutoGrow(t);
    this.card = new TapActionCard(hudEl, { pick: (id) => this.pick(id), close: () => this.card.close() });
  }

  /** A tap on the 3D view while controlling. Returns true when it was used. */
  tap(x: number, y: number, w: number, h: number): boolean {
    const limb = this.h.controlled();
    if (!limb) return false;
    const cam = this.h.camera;
    cam.updateMatrixWorld();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1), cam);
    const underground = cam.position.y < this.h.world.ground(cam.position.x, cam.position.z);
    const target = pickTapTarget(ray.ray, underground, this.h.world, this.t);
    if (!target) {
      this.card.close();
      return false;
    }
    this.target = target;
    this.limb = limb;
    this.card.open(targetLabel(target), '', [], EMPTY_TEXT);
    this.refresh();
    return true;
  }

  /** The tapped surface creature, if it is still there (Razor Leaves' target while controlling). */
  creatureTarget(): TapTarget | null {
    const t = this.target;
    return t && t.kind === 'surface' && t.creature && targetAlive(t) ? t : null;
  }

  /** Re-renders the open card (distances / costs change while growing); closes it when stale. */
  refresh(): void {
    if (!this.card.isOpen) return;
    const limb = this.h.controlled();
    const target = this.target;
    if (!limb || limb !== this.limb || !target || !targetAlive(target)) {
      this.card.close();
      return;
    }
    this.plans = [...tapPlans(limb, target, this.h.world), ...this.h.skillPlans(limb, target)];
    const tip = limb.tip();
    const left = this.h.lengthLeft(limb);
    const perM = costPerMetre(limb.t, limb.baseRadius);
    const actions: TapCardAction[] = this.plans.map((p) => {
      if (!p.enabled) return { id: p.id, label: p.label, detail: p.detail, icon: p.icon, enabled: false };
      if (p.distance(tip) <= p.reach) return { id: p.id, label: p.label, detail: `In reach · ${p.detail}`, icon: p.icon, enabled: true };
      const need = growNeeded(p, tip, this.t);
      if (need > left) return { id: p.id, label: p.label, detail: `Too far: needs ${fmt1(need)} m, can grow ${fmt1(Math.max(0, left))} m`, icon: p.icon, enabled: false };
      return { id: p.id, label: p.label, detail: `Grow ${fmt1(need)} m · ~${Math.ceil(need * perM)} Energy · ${p.detail}`, icon: p.icon, enabled: true };
    });
    const dist = targetPoint(target).distanceTo(tip);
    this.card.render(`${fmt1(dist)} m from the tip of ${limb.name}`, actions, EMPTY_TEXT);
  }

  private pick(id: string): void {
    const plan = this.plans.find((p) => p.id === id);
    if (!plan || !this.target) return;
    this.startPlan(plan, this.target);
  }

  /** Runs the plan now if in reach, otherwise starts growing to it. Refusals are toasted. */
  startPlan(plan: TapPlan, target: TapTarget): void {
    const limb = this.h.controlled();
    if (!limb) return;
    const r = this.autoGrow.start(limb, target, plan, this.h.lengthLeft(limb));
    if (r === 'now') {
      this.card.close();
      this.execute(plan, target, limb);
    } else if (r === '') {
      this.card.close();
      this.h.toast(`${limb.name} grows to the ${targetLabel(target).toLowerCase()} to ${plan.label.toLowerCase()}`);
    } else this.h.toast(r);
  }

  private execute(plan: TapPlan, target: TapTarget, limb: Limb): void {
    if (plan.id.startsWith('skill:')) {
      const tip = limb.tip();
      this.h.runSkill(plan.id.slice(6), target, [tip.x, tip.z]);
    } else this.h.runAction(plan.id as LimbActionId);
  }

  /**
   * One world step, before the network grows. `input` is the player's raw steer: any of it cancels.
   * Returns the steer to use while auto-growing, or null to use the player's own.
   */
  step(dt: number, input: SteerInput): SteerInput | null {
    const job = this.autoGrow.job;
    if (!job) return null;
    if (job.limb !== this.h.controlled()) {
      this.autoGrow.cancel();
      return null;
    }
    if (input.forward !== 0 || input.turn !== 0 || input.vertical !== 0) {
      this.cancel(`Stopped growing to the ${targetLabel(job.target).toLowerCase()}`);
      return null;
    }
    const r = this.autoGrow.tick(dt);
    if (r.kind === 'steer') {
      // The camera is left where the player put it (user 2026-12-07: no auto-rotating while controlling anything).
      return r.steer;
    }
    if (r.kind === 'arrived') this.execute(job.plan, job.target, job.limb);
    else if (r.reason) this.h.toast(r.reason);
    return null;
  }

  /** "growing to the water pocket (1.2 m)" while auto-growing, else ''. */
  status(): string {
    const job = this.autoGrow.job;
    if (!job) return '';
    const left = growNeeded(job.plan, job.limb.tip(), this.t);
    return `growing to the ${targetLabel(job.target).toLowerCase()} (${fmt1(left)} m)`;
  }

  cancel(message = ''): void {
    if (!this.autoGrow.active) return;
    this.autoGrow.cancel();
    if (message) this.h.toast(message);
  }

  /** Limb changed / control ended: drop everything quietly. */
  reset(): void {
    this.autoGrow.cancel();
    this.card.close();
    this.target = null;
    this.limb = null;
  }
}
