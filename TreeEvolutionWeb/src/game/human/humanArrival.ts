// When the lost villager comes, and winning them over. Pure logic over world time:
//  - 'away': nobody yet; the next villager is due at `dueAt` (Arrival.FirstDays into a new game, NextDays after a death).
//  - 'walking': they appear at the map's edge (a random point at SpawnRadiusFraction of the walk radius) and walk in.
//  - 'waiting': they stop WaitDistance from the trunk; gifts (fruit, spirit fruit, Life Essence) add trust.
//  - 'joined': trust reached TrustToJoin; a follower the player can control (humanState.ts holds the body).
// Gifts only count while they are within GiftReach + WaitDistance of the trunk (walking in close enough also works).
import type { HumanArrivalTuning } from '../../data/humanTypes';

export type ArrivalPhase = 'away' | 'walking' | 'waiting' | 'joined';
export type HumanGift = 'fruit' | 'spirit_fruit' | 'essence';

export interface ArrivalApi {
  now(): number;
  daySeconds(): number;
  trunk(): { x: number; z: number };
  worldRadius(): number;
  /** 0..1 */
  random(): number;
}

export interface ArrivalSave {
  phase: ArrivalPhase;
  dueAt: number;
  trust: number;
  count: number; // villagers so far (names, legacy)
}

export class HumanArrival {
  phase: ArrivalPhase = 'away';
  /** World time the next villager walks in (phase 'away'). */
  dueAt: number;
  trust = 0;
  /** Villagers that came so far, this one included. */
  count = 0;

  constructor(
    private t: HumanArrivalTuning,
    private api: ArrivalApi,
  ) {
    this.dueAt = api.now() + t.FirstDays * api.daySeconds();
  }

  /** World s until the next villager comes (0 when one is here). */
  dueIn(): number {
    return this.phase === 'away' ? Math.max(0, this.dueAt - this.api.now()) : 0;
  }

  /** Where a new villager appears. */
  spawnPoint(): { x: number; z: number } {
    const a = this.api.random() * Math.PI * 2;
    const r = this.api.worldRadius() * this.t.SpawnRadiusFraction;
    return { x: Math.cos(a) * r, z: Math.sin(a) * r };
  }

  /** The spot short of the trunk they walk to, coming from (x, z). */
  waitPoint(x: number, z: number): { x: number; z: number } {
    const tr = this.api.trunk();
    const dx = x - tr.x;
    const dz = z - tr.z;
    const d = Math.hypot(dx, dz) || 1;
    return { x: tr.x + (dx / d) * this.t.WaitDistance, z: tr.z + (dz / d) * this.t.WaitDistance };
  }

  /** Advances the schedule. Returns 'arrive' the moment a villager should appear. */
  tick(): 'arrive' | null {
    if (this.phase === 'away' && this.api.now() >= this.dueAt) {
      this.phase = 'walking';
      this.trust = 0;
      this.count++;
      return 'arrive';
    }
    return null;
  }

  /** The walking villager reached its wait point. */
  reached(): void {
    if (this.phase === 'walking') this.phase = 'waiting';
  }

  /** Trust a gift gives. */
  giftTrust(g: HumanGift): number {
    return g === 'fruit' ? this.t.FruitTrust : g === 'spirit_fruit' ? this.t.SpiritFruitTrust : this.t.EssenceTrust;
  }

  /** Why a gift cannot be given now ('' = it can). distance: villager to trunk, m. */
  giftBlock(distance: number): string {
    if (this.phase === 'away') return 'No villager is here';
    if (this.phase === 'joined') return 'They already follow the tree';
    const reach = this.t.WaitDistance + this.t.GiftReach;
    if (!(distance <= reach)) return `Too far from the tree (${distance.toFixed(0)} / ${reach.toFixed(0)} m)`;
    return '';
  }

  /** Gives a gift; returns true when this gift made them join. */
  give(g: HumanGift): boolean {
    if (this.phase !== 'walking' && this.phase !== 'waiting') return false;
    this.trust += this.giftTrust(g);
    if (this.trust >= this.t.TrustToJoin) {
      this.phase = 'joined';
      return true;
    }
    return false;
  }

  /** The villager died: the next one is due NextDays from now. */
  lost(): void {
    this.phase = 'away';
    this.trust = 0;
    this.dueAt = this.api.now() + this.t.NextDays * this.api.daySeconds();
  }

  toSave(): ArrivalSave {
    return { phase: this.phase, dueAt: this.dueAt, trust: this.trust, count: this.count };
  }

  restore(s: ArrivalSave | undefined): void {
    if (!s) return;
    this.phase = s.phase;
    this.dueAt = Number.isFinite(s.dueAt) ? s.dueAt : this.dueAt;
    this.trust = Math.max(0, s.trust || 0);
    this.count = Math.max(0, s.count || 0);
  }
}
