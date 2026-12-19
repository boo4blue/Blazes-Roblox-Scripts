// Runs the lost villager in the world: the arrival schedule (humanArrival.ts), the character it becomes
// (humanState.ts) and its 3D body (world/humanBody.ts).
//  - When the arrival says 'arrive', a villager appears at the map's edge (named from Names in turn) and walks in
//    at Arrival.WalkSpeed to its wait point, WaitDistance from the trunk; there it waits, facing the tree.
//  - Once joined it idles FollowDistance from the trunk, facing the tree (taking control: phase 1c).
//  - On death the arrival schedules the next villager (legacy choices: phase 4).
// Save: GameSave.human. Gifts and the card: ui/humanCard.ts (phase 1b, next).
import type * as THREE from 'three';
import type { HumanLookKey, HumanTuning } from '../../data/humanTypes';
import type { SpiritAnimTuning } from '../../data/spiritTypes';
import { HumanArrival, type ArrivalApi, type ArrivalSave, type HumanGift } from './humanArrival';
import { HumanCharacter, type HumanApi, type HumanSave } from './humanState';
import { HumanBody } from '../../world/humanBody';

export interface HumanHostSave {
  arrival: ArrivalSave;
  body?: HumanSave;
}

export class HumanHost {
  readonly arrival: HumanArrival;
  readonly character: HumanCharacter;
  readonly body: HumanBody;

  constructor(
    private t: HumanTuning,
    spiritAnim: SpiritAnimTuning,
    ground: (x: number, z: number) => number,
    private arrivalApi: ArrivalApi,
    humanApi: HumanApi,
  ) {
    this.arrival = new HumanArrival(t.Arrival, arrivalApi);
    this.character = new HumanCharacter(t, humanApi);
    this.character.onDeath = () => this.arrival.lost();
    this.body = new HumanBody(t, spiritAnim, ground);
  }

  addTo(scene: THREE.Scene): void {
    scene.add(this.body.group);
  }

  /** The current villager's look: the Looks entry of its name (a woman's look if the name is not listed). */
  look(): HumanLookKey {
    const i = this.t.Names.indexOf(this.character.name);
    return i >= 0 ? this.t.Looks[i] : 'villager';
  }

  /** The name the next / current villager has. */
  private nameFor(count: number): string {
    const n = this.t.Names;
    return n[(Math.max(1, count) - 1) % n.length];
  }

  /** Makes the next villager come now (dev / tests): they appear at the edge and walk in. */
  callNow(): void {
    if (this.arrival.phase !== 'away') return;
    this.arrival.dueAt = this.arrivalApi.now();
    this.tickSchedule();
  }

  private tickSchedule(): void {
    if (this.arrival.tick() !== 'arrive') return;
    const p = this.arrival.spawnPoint();
    const c = this.character;
    c.appear(this.nameFor(this.arrival.count), p.x, p.z);
    c.goal = this.arrival.waitPoint(p.x, p.z);
    c.goalSpeed = this.t.Arrival.WalkSpeed;
  }

  /** World-time step (the villager walks, regenerates; the schedule advances). */
  tick(dt: number): void {
    this.tickSchedule();
    const c = this.character;
    if (!c.present) return;
    c.tick(dt);
    if (!c.present) return;
    const a = this.arrival;
    if (a.phase === 'walking' && !c.goal) a.reached();
    if (!c.controlled && !c.goal && (a.phase === 'waiting' || a.phase === 'joined')) this.faceTrunk();
    if (a.phase === 'joined' && !c.controlled && !c.goal) {
      const tr = this.arrivalApi.trunk();
      const d = Math.hypot(c.x - tr.x, c.z - tr.z);
      if (d > this.t.Body.FollowDistance * 2) {
        const k = this.t.Body.FollowDistance / (d || 1);
        c.goal = { x: tr.x + (c.x - tr.x) * k, z: tr.z + (c.z - tr.z) * k };
        c.goalSpeed = null;
      }
    }
  }

  private faceTrunk(): void {
    const c = this.character;
    const tr = this.arrivalApi.trunk();
    c.heading = Math.atan2(tr.z - c.z, tr.x - c.x);
  }

  /** Real-time body update (after the world moved). timeScale: world s per real s. */
  updateBody(realDt: number, realTime: number, timeScale: number, camera: THREE.Camera): void {
    const c = this.character;
    const speed = c.goalSpeed ?? c.stats().speed;
    this.body.update(realDt, realTime, { present: c.present, x: c.x, z: c.z, heading: c.heading, maxSpeed: speed, timeScale, look: this.look() }, camera);
  }

  /** Gives a gift (trust); true when it made them join. Gift costs are paid by the caller. */
  give(g: HumanGift): boolean {
    const joined = this.arrival.give(g);
    if (joined) this.character.goal = null;
    return joined;
  }

  /** Villager to trunk, m (Infinity when none). */
  distanceToTrunk(): number {
    const c = this.character;
    if (!c.present) return Infinity;
    const tr = this.arrivalApi.trunk();
    return Math.hypot(c.x - tr.x, c.z - tr.z);
  }

  toSave(): HumanHostSave {
    return { arrival: this.arrival.toSave(), body: this.character.toSave() };
  }

  restore(s: HumanHostSave | undefined): void {
    if (!s) return;
    this.arrival.restore(s.arrival);
    if (this.arrival.phase !== 'away') this.character.restore(s.body);
    if (this.arrival.phase === 'walking' && this.character.present) {
      const c = this.character;
      c.goal = this.arrival.waitPoint(c.x, c.z);
      c.goalSpeed = this.t.Arrival.WalkSpeed;
    }
    // A save with a villager phase but no body (should not happen): start the schedule over.
    if (this.arrival.phase !== 'away' && !this.character.present) this.arrival.lost();
  }

  /** Test / debug view. */
  debug(): object {
    const c = this.character;
    return { phase: this.arrival.phase, trust: this.arrival.trust, dueIn: this.arrival.dueIn(), present: c.present, name: c.name, look: this.look(), level: c.level, health: c.health, x: c.x, z: c.z, heading: c.heading, goal: c.goal, loaded: this.body.loaded, failed: this.body.failed, walk: this.body.walkWeight, toTrunk: this.distanceToTrunk() };
  }
}
