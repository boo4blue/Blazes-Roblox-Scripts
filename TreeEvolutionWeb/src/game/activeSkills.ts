// Active skills learned at breakthroughs: using one spends its resource and starts a cooldown
// (real time, so a slowed world does not stretch it); lasting effects run on world time.
//  - Razor Leaves: ranged hit on the selected creature (same kill rules as a root attack).
//  - Morning Mist: hurt creatures do not flee while it lasts.
//  - Drowse Spores: creatures within Radius of the trunk move at SlowFactor while it lasts.
import type { RankTuning, SkillDef, SkillId } from '../data/rankTypes';
import type { TreeContext } from './actionEvaluator';
import { strikeCreature } from './actionExecutor';
import type { Interactable } from './interactable';
import type { TreeRank } from './treeRank';

export interface SkillUse {
  ok: boolean;
  message: string;
  evolution: number;
  killed: boolean;
}

export interface SkillView {
  def: SkillDef;
  /** Real seconds of cooldown left. */
  cooldown: number;
  /** World seconds the effect still lasts (0 for instant skills / inactive). */
  active: number;
  /** Why it cannot be used right now ('' = usable). */
  blocked: string;
}

export class ActiveSkills {
  private readyAt = new Map<SkillId, number>(); // real time
  private endsAt = new Map<SkillId, number>(); // world time
  private realNow = 0;
  private worldNow = 0;

  constructor(
    private t: RankTuning,
    private rank: TreeRank,
  ) {}

  def(id: SkillId): SkillDef {
    return this.t.Skills.find((s) => s.Id === id)!;
  }

  /** Call every frame with the clock's current times. */
  tick(realTime: number, worldTime: number): void {
    this.realNow = realTime;
    this.worldNow = worldTime;
  }

  isActive(id: SkillId): boolean {
    return (this.endsAt.get(id) ?? -Infinity) > this.worldNow;
  }

  calm(): boolean {
    return this.isActive('morning_mist');
  }

  speedFactor(dx: number, dz: number): number {
    if (!this.isActive('drowse_spores')) return 1;
    const d = this.def('drowse_spores');
    return dx * dx + dz * dz <= d.Radius * d.Radius ? d.SlowFactor : 1;
  }

  private distanceToTrunk(target: Interactable, tree: TreeContext): number {
    const p = target.focusPoint();
    return Math.hypot(p[0] - tree.trunk[0], p[2] - tree.trunk[2]);
  }

  /** Why a skill cannot be used now ('' if it can). */
  blocked(id: SkillId, tree: TreeContext, target: Interactable | null): string {
    const d = this.def(id);
    if (!this.rank.has(id)) return 'Not learned';
    const cd = (this.readyAt.get(id) ?? 0) - this.realNow;
    if (cd > 0) return `Ready in ${Math.ceil(cd)} s`;
    if (this.isActive(id)) return 'Already active';
    if (tree.resources.get(d.CostResource) + 1e-9 < d.Cost) return `Needs ${d.Cost} ${d.CostResource === 'NatureEnergy' ? 'Nature Energy' : d.CostResource}`;
    if (id === 'razor_leaves') {
      if (!target || !target.isCreatureForm() || !target.isAvailable()) return 'Select a creature first';
      if (this.distanceToTrunk(target, tree) > d.RangeMetres) return `Out of range (${d.RangeMetres} m)`;
    }
    return '';
  }

  views(tree: TreeContext, target: Interactable | null): SkillView[] {
    return this.rank.skills.map((id) => ({
      def: this.def(id),
      cooldown: Math.max(0, (this.readyAt.get(id) ?? 0) - this.realNow),
      active: Math.max(0, (this.endsAt.get(id) ?? 0) - this.worldNow),
      blocked: this.blocked(id, tree, target),
    }));
  }

  use(id: SkillId, tree: TreeContext, target: Interactable | null): SkillUse {
    const d = this.def(id);
    const why = this.blocked(id, tree, target);
    if (why) return { ok: false, message: `${d.Name}: ${why}`, evolution: 0, killed: false };
    if (!tree.resources.spend([{ Resource: d.CostResource, Amount: d.Cost }])) {
      return { ok: false, message: `${d.Name}: not enough ${d.CostResource}`, evolution: 0, killed: false };
    }
    this.readyAt.set(id, this.realNow + d.CooldownSeconds);
    if (d.DurationSeconds > 0) this.endsAt.set(id, this.worldNow + d.DurationSeconds);
    switch (id) {
      case 'razor_leaves': {
        const r = strikeCreature(target!, d.Damage, tree, 'Razor leaves slash');
        return { ok: true, message: r.message, evolution: r.evolution, killed: r.killed };
      }
      case 'morning_mist':
        return { ok: true, message: `Morning Mist: creatures lose track of you (${d.DurationSeconds} s)`, evolution: 0, killed: false };
      case 'drowse_spores':
        return { ok: true, message: `Drowse Spores: creatures within ${d.Radius} m slow down (${d.DurationSeconds} s)`, evolution: 0, killed: false };
    }
  }
}
