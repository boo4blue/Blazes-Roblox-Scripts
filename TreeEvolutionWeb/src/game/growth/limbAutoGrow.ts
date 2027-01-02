// Auto-grow for tap-to-act: steers the controlled tip straight at a tapped target until the chosen
// plan is in reach, then hands back "arrived" so the caller runs the action. It grows through the
// normal LimbNetwork.step (same energy cost per metre, same obstacles and bounds). It refuses targets
// beyond the limb's remaining length and gives up when the target is gone, energy runs out, the
// limb hits its max length or the tip stops getting closer (not counted while it is still turning
// toward the target, up to TurnGraceSeconds). Any joystick input cancels (caller).
import * as THREE from 'three';
import type { AutoGrowTuning } from '../../data/growthTypes';
import { headingDirection, headingFromDirection, type SteerInput } from './growthSteering';
import type { Limb } from './limb';
import { targetAlive, targetLabel, targetPoint, type TapPlan, type TapTarget } from './tapTargets';

export interface AutoGrowJob {
  limb: Limb;
  target: TapTarget;
  plan: TapPlan;
  /** Closest the tip has been (for the stuck check) and the world time it got there. */
  best: number;
  bestAt: number;
  /** Last world time (job-relative) the tip was not heading at the target (turning). */
  turningAt: number;
  elapsed: number;
}

export type AutoGrowTick = { kind: 'steer'; steer: SteerInput; left: number } | { kind: 'arrived' } | { kind: 'failed'; reason: string };

/** How close auto-grow goes: a little inside the plan's reach, so the action surely runs. */
export function arriveDistance(plan: TapPlan, t: AutoGrowTuning): number {
  return plan.reach - Math.min(plan.reach * (1 - t.ArriveFraction), t.ArriveMarginMaxMetres);
}

/** Metres the tip still has to grow to bring the plan into reach (straight-line estimate). */
export function growNeeded(plan: TapPlan, tip: THREE.Vector3, t: AutoGrowTuning): number {
  return Math.max(0, plan.distance(tip) - arriveDistance(plan, t));
}

export class LimbAutoGrow {
  job: AutoGrowJob | null = null;

  constructor(private t: AutoGrowTuning) {}

  get active(): boolean {
    return this.job !== null;
  }

  /**
   * Checks the plan and starts. Returns '' when started, 'now' when already in reach (run it at once),
   * otherwise why it was refused.
   */
  start(limb: Limb, target: TapTarget, plan: TapPlan, lengthLeft: number): string {
    if (!plan.enabled) return plan.detail;
    const tip = limb.tip();
    if (plan.distance(tip) <= plan.reach) {
      this.job = null;
      return 'now';
    }
    if (limb.sealed) return 'This tip has split - control one of its children';
    if (limb.withered) return 'Withered - pull it back to heal';
    if (limb.connection !== null) return 'Connected - disconnect to grow';
    if (limb.wrapping !== null) return 'Holding a creature - release it to grow';
    const need = growNeeded(plan, tip, this.t);
    if (need > lengthLeft + 1e-6) return `Too far: needs about ${need.toFixed(1)} m more, ${limb.name} can grow ${Math.max(0, lengthLeft).toFixed(1)} m`;
    const d = plan.distance(tip);
    this.job = { limb, target, plan, best: d, bestAt: 0, turningAt: 0, elapsed: 0 };
    return '';
  }

  cancel(): void {
    this.job = null;
  }

  /** One world-time step: where to steer, or the outcome. Call after the previous step moved the tip. */
  tick(dt: number): AutoGrowTick {
    const j = this.job;
    if (!j) return { kind: 'failed', reason: '' };
    const tip = j.limb.tip();
    if (!targetAlive(j.target)) return this.fail(`The ${targetLabel(j.target).toLowerCase()} is gone`);
    const d = j.plan.distance(tip);
    if (d <= arriveDistance(j.plan, this.t)) {
      this.job = null;
      return { kind: 'arrived' };
    }
    j.elapsed += dt;
    const why = j.limb.blockReason;
    if (why === 'Not enough Nature Energy') return this.fail('Out of Nature Energy - stopped');
    if (why.startsWith('Max length')) return d <= j.plan.reach ? this.arrive() : this.fail(`${why} - cannot reach it`);
    const dir = new THREE.Vector3().subVectors(targetPoint(j.target), tip);
    const facing = headingDirection(j.limb.yaw, j.limb.pitch).angleTo(dir) <= (this.t.AlignDegrees * Math.PI) / 180;
    if (d < j.best - this.t.StuckProgressMetres) {
      j.best = d;
      j.bestAt = j.elapsed;
    }
    // While turning toward it (a U-turn first moves away) the stuck timer waits, up to TurnGraceSeconds.
    if (!facing) j.turningAt = j.elapsed;
    const noProgress = j.elapsed - Math.max(j.bestAt, j.turningAt);
    if (noProgress > this.t.StuckSeconds || j.elapsed - j.bestAt > this.t.TurnGraceSeconds) {
      // Close enough for the plain action (just short of the safety margin)? Then do it.
      if (d <= j.plan.reach) return this.arrive();
      return this.fail(why ? `${why} - stopped` : 'Cannot get any closer - stopped');
    }
    const [yaw, pitch] = headingFromDirection(dir);
    return { kind: 'steer', steer: { forward: 1, turn: 0, vertical: 0, aim: { yaw, pitch } }, left: Math.max(0, d - arriveDistance(j.plan, this.t)) };
  }

  private arrive(): AutoGrowTick {
    this.job = null;
    return { kind: 'arrived' };
  }

  private fail(reason: string): AutoGrowTick {
    this.job = null;
    return { kind: 'failed', reason };
  }
}
