// Species skills (Advanced Tree Evolution part 2): each enabled path's species grants one skill,
// used from the same skill bar as the Tier skills. Using one spends its resource and starts a
// cooldown (real time). Everything it affects is within RadiusMetres of the trunk, or of the
// controlled tip (`origin`):
//  - wild creatures, nearest first up to MaxTargets: hit for Damage (same kill rules as a root attack)
//    and stunned for ParalyseSeconds;
//  - friendly creatures: heal FriendHealFraction of their max health;
//  - with LimbHealFraction, every root and branch heals that fraction of its max health.
// Damage and healing are multiplied by the grant's Power (an advanced form strengthens its skill).
// A skill that would do nothing (no wild creature in range / nothing hurt) cannot be used.
// Numbers: speciesTuning.json Skills.
import type { SpeciesSkillDef, SpeciesSkillId, SpeciesTuning } from '../data/speciesTypes';
import type { TreeContext } from './actionEvaluator';
import { strikeCreature } from './actionExecutor';
import type { Interactable } from './interactable';
import { paralysis } from './paralysis';
import type { TreeSpecies } from './species';

export interface HealableLimb {
  health: number;
  readonly maxHealth: number;
  withered: boolean;
  heal(amount: number, recoverFraction: number): void;
}

export interface SpeciesSkillHost {
  /** Every creature-form interactable (filtered here for availability). */
  creatures(): Interactable[];
  isFriendly(it: Interactable): boolean;
  /** The tree's roots and branches. */
  limbs(): HealableLimb[];
  tree(): TreeContext;
}

export interface SpeciesSkillUse {
  ok: boolean;
  message: string;
  evolution: number;
  /** Where the wild creatures hit are (for effects). */
  hit: Interactable[];
}

export interface SpeciesSkillView {
  def: SpeciesSkillDef;
  power: number;
  /** Real seconds of cooldown left. */
  cooldown: number;
  /** Species skills are instant. */
  active: number;
  blocked: string;
}

/** A withered limb only recovers once healed back to full. */
const RECOVER_AT_FULL = 1;

export class SpeciesSkills {
  private readyAt = new Map<SpeciesSkillId, number>();
  private realNow = 0;

  constructor(
    private t: SpeciesTuning,
    private species: TreeSpecies,
    private host: SpeciesSkillHost,
  ) {}

  def(id: SpeciesSkillId): SpeciesSkillDef {
    return this.t.Skills.find((s) => s.Id === id)!;
  }

  isSkill(id: string): id is SpeciesSkillId {
    return this.t.Skills.some((s) => s.Id === id);
  }

  /** Call every frame with the clock's real time. */
  tick(realTime: number): void {
    this.realNow = realTime;
  }

  /** Granted skills, in pick order. */
  get granted(): SpeciesSkillId[] {
    return [...this.species.skills().keys()];
  }

  power(id: SpeciesSkillId): number {
    return this.species.skills().get(id) ?? 0;
  }

  private inRange(def: SpeciesSkillDef, centre: [number, number]): { it: Interactable; d: number }[] {
    const out: { it: Interactable; d: number }[] = [];
    for (const it of this.host.creatures()) {
      if (!it.isCreatureForm() || !it.isAvailable()) continue;
      const p = it.focusPoint();
      const d = Math.hypot(p[0] - centre[0], p[2] - centre[1]);
      if (d <= def.RadiusMetres) out.push({ it, d });
    }
    return out.sort((a, b) => a.d - b.d);
  }

  private wild(def: SpeciesSkillDef, centre: [number, number]): Interactable[] {
    return this.inRange(def, centre)
      .filter((x) => !this.host.isFriendly(x.it))
      .slice(0, def.MaxTargets)
      .map((x) => x.it);
  }

  private hurtFriends(def: SpeciesSkillDef, centre: [number, number]): Interactable[] {
    return this.inRange(def, centre)
      .filter((x) => this.host.isFriendly(x.it) && x.it.getHealth() < x.it.maxHealth() - 1e-6)
      .map((x) => x.it);
  }

  private hurtLimbs(): HealableLimb[] {
    return this.host.limbs().filter((l) => l.health < l.maxHealth - 1e-6);
  }

  private centre(origin?: [number, number]): [number, number] {
    const tr = this.host.tree().trunk;
    return origin ?? [tr[0], tr[2]];
  }

  /** Why the skill cannot be used now ('' if it can). */
  blocked(id: SpeciesSkillId, origin?: [number, number]): string {
    const d = this.def(id);
    if (!this.power(id)) return 'Not your species';
    const cd = (this.readyAt.get(id) ?? 0) - this.realNow;
    if (cd > 0) return `Ready in ${Math.ceil(cd)} s`;
    const tree = this.host.tree();
    if (tree.resources.get(d.CostResource) + 1e-9 < d.Cost) return `Needs ${d.Cost} ${d.CostResource === 'NatureEnergy' ? 'Nature Energy' : d.CostResource}`;
    const c = this.centre(origin);
    const harms = d.Damage > 0 || d.ParalyseSeconds > 0;
    const heals = d.FriendHealFraction > 0 || d.LimbHealFraction > 0;
    const canHarm = harms && this.wild(d, c).length > 0;
    const canHeal = (d.FriendHealFraction > 0 && this.hurtFriends(d, c).length > 0) || (d.LimbHealFraction > 0 && this.hurtLimbs().length > 0);
    // Short: it is shown on a skill button.
    if (!canHarm && !canHeal) {
      if (harms && !heals) return `No prey in ${d.RadiusMetres} m`;
      return d.LimbHealFraction > 0 ? 'Nothing is hurt' : `Nobody hurt in ${d.RadiusMetres} m`;
    }
    return '';
  }

  views(origin?: [number, number]): SpeciesSkillView[] {
    return this.granted.map((id) => ({
      def: this.def(id),
      power: this.power(id),
      cooldown: Math.max(0, (this.readyAt.get(id) ?? 0) - this.realNow),
      active: 0,
      blocked: this.blocked(id, origin),
    }));
  }

  use(id: SpeciesSkillId, origin?: [number, number]): SpeciesSkillUse {
    const d = this.def(id);
    const why = this.blocked(id, origin);
    if (why) return { ok: false, message: `${d.Name}: ${why}`, evolution: 0, hit: [] };
    const tree = this.host.tree();
    if (!tree.resources.spend([{ Resource: d.CostResource, Amount: d.Cost }])) return { ok: false, message: `${d.Name}: not enough ${d.CostResource}`, evolution: 0, hit: [] };
    this.readyAt.set(id, this.realNow + d.CooldownSeconds);
    const power = this.power(id);
    const c = this.centre(origin);
    const parts: string[] = [];
    let evolution = 0;
    const hit: Interactable[] = [];
    if (d.Damage > 0 || d.ParalyseSeconds > 0) {
      let kills = 0;
      let stunned = 0;
      for (const it of this.wild(d, c)) {
        hit.push(it);
        let killed = false;
        if (d.Damage > 0) {
          const r = strikeCreature(it, d.Damage * power, tree, d.Name);
          evolution += r.evolution;
          killed = r.killed;
          if (killed) kills++;
        }
        if (!killed && d.ParalyseSeconds > 0 && !it.guard?.()) {
          paralysis.stun(it, d.ParalyseSeconds);
          stunned++;
        }
      }
      if (hit.length) parts.push(`hit ${hit.length}`);
      if (stunned) parts.push(`stunned ${stunned} for ${d.ParalyseSeconds} s`);
      if (kills) parts.push(`killed ${kills}`);
      if (evolution > 0) parts.push(`Evolution +${evolution.toFixed(1)}`);
    }
    if (d.FriendHealFraction > 0) {
      const friends = this.hurtFriends(d, c);
      for (const it of friends) it.healBy(d.FriendHealFraction * power * it.maxHealth());
      if (friends.length) parts.push(`healed ${friends.length} friend${friends.length > 1 ? 's' : ''} ${Math.round(d.FriendHealFraction * power * 100)}%`);
    }
    if (d.LimbHealFraction > 0) {
      const limbs = this.hurtLimbs();
      for (const l of limbs) l.heal(d.LimbHealFraction * power * l.maxHealth, RECOVER_AT_FULL);
      if (limbs.length) parts.push(`healed ${limbs.length} limb${limbs.length > 1 ? 's' : ''} ${Math.round(d.LimbHealFraction * power * 100)}%`);
    }
    return { ok: true, message: `${d.Name}: ${parts.join(' · ')}`, evolution, hit };
  }
}
