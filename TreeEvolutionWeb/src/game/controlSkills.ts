// Skills while a root or branch is controlled: they fire from its tip. Razor Leaves needs a tapped
// creature within its range of the tip (horizontal, as from the trunk) - when it is further, the limb
// auto-grows into range first (tapToAct.ts). Morning Mist and Drowse Spores fire at once, the spores
// centred on the tip.
import * as THREE from 'three';
import type { SkillId } from '../data/rankTypes';
import type { TreeContext } from './actionEvaluator';
import type { ActiveSkills } from './activeSkills';
import type { Limb } from './growth/limb';
import type { TapPlan, TapTarget } from './growth/tapTargets';
import type { TreeRank } from './treeRank';

/** The tip's (x, z), the origin skills are measured from while controlling. */
export function tipOrigin(limb: Limb): [number, number] {
  const tip = limb.tip();
  return [tip.x, tip.z];
}

/** Skills that need a target and grow into range: only Razor Leaves on a surface creature. */
export function razorPlan(skills: ActiveSkills, tree: TreeContext, limb: Limb, target: TapTarget): TapPlan | null {
  if (target.kind !== 'surface' || !target.creature) return null;
  const id: SkillId = 'razor_leaves';
  const d = skills.def(id);
  const it = target.it;
  const why = skills.blocked(id, tree, it, tipOrigin(limb), true);
  return {
    id: `skill:${id}`,
    label: d.Name,
    detail: why || `${d.Cost} ${d.CostResource === 'NatureEnergy' ? 'Energy' : d.CostResource} · ${d.RangeMetres} m from the tip`,
    icon: d.Icon,
    enabled: !why,
    reach: d.RangeMetres,
    distance: (tip: THREE.Vector3) => {
      const p = it.focusPoint();
      return Math.hypot(p[0] - tip.x, p[2] - tip.z);
    },
  };
}

/** Skill rows for the tap-to-act card (learned skills only). */
export function controlSkillPlans(rank: TreeRank, skills: ActiveSkills, tree: TreeContext, limb: Limb, target: TapTarget): TapPlan[] {
  if (!rank.has('razor_leaves')) return [];
  const p = razorPlan(skills, tree, limb, target);
  return p ? [p] : [];
}
