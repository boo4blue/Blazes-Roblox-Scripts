// Runs an action on the selected object (port of TreeActionExecutor): re-checks it, spends the
// cost, applies the effect and reports what happened.
import { ACTION_DEFAULT_COLLECT_FRACTION, type DataStore } from '../data/dataStore';
import type { ActionDef, ResourceAmount } from '../data/types';
import { collectedResources, evaluateOne, formatAmounts, type TreeContext } from './actionEvaluator';
import type { Interactable } from './interactable';
import { formatPoints, killPoints, remainsPoints } from './creatureStats';
import { RANK } from '../data/rankTypes';
import { monsterTier, rankDamageFactor } from './treeRank';
import { questBus } from './questEvents';

export interface ActionOutcome {
  succeeded: boolean;
  message: string;
  gained: ResourceAmount[];
  showInspectDetails: boolean;
  targetGone: boolean;
  /** Evolution points earned by this action (already added to tree.evolution). */
  evolution: number;
}

function executeCollect(data: DataStore, action: ActionDef, target: Interactable, tree: TreeContext, out: ActionOutcome): void {
  let total = 0;
  let capacityTotal = 0;
  for (const id of collectedResources(action, target)) capacityTotal += target.capacity(id);
  const fraction = action.CollectFraction ?? ACTION_DEFAULT_COLLECT_FRACTION;
  for (const id of collectedResources(action, target)) {
    const held = target.amount(id);
    const want = action.bConsumesTarget ? held : target.capacity(id) * fraction;
    const moved = Math.min(want, held, tree.resources.room(id));
    if (moved <= 0) continue;
    target.take(id, moved);
    const stored = tree.resources.add(id, moved);
    total += stored;
    out.gained.push({ Resource: id, Amount: stored });
    if (stored > 0) questBus.emit({ type: 'absorb', resource: id, amount: stored, source: target.id });
  }
  const name = target.definition?.DisplayName ?? '';
  // Remains of a levelled creature pay Evolution in proportion to how much of them was absorbed.
  const levelDef = target.levelDef();
  if (levelDef && !target.isCreatureForm() && capacityTotal > 0 && total > 0) {
    out.evolution = remainsPoints(levelDef, target.getLevel(), total / capacityTotal);
    tree.evolution.add(out.evolution, 'absorb');
  }
  if (action.bConsumesTarget) {
    target.consume();
    out.targetGone = true;
  } else {
    target.notifyCollected(total);
  }
  out.message = `${formatAmounts(data, out.gained, true)} - ${name}`;
  if (out.evolution > 0) out.message += ` · Evolution +${formatPoints(out.evolution)}`;
}

export function executeAction(data: DataStore, actionId: string, target: Interactable, tree: TreeContext): ActionOutcome {
  const out: ActionOutcome = { succeeded: false, message: '', gained: [], showInspectDetails: false, targetGone: false, evolution: 0 };
  const action = data.findAction(actionId);
  if (!action) return out;
  const { state, status } = evaluateOne(data, action, target, tree);
  if (state !== 'available') {
    out.message = status;
    return out;
  }
  if (action.Effect === 'None') {
    // Data-only action with no behaviour yet (ability from a later step): never charge for it.
    out.message = 'Nothing happens yet';
    return out;
  }
  if (!tree.resources.spend(action.Cost)) {
    out.message = status;
    return out;
  }
  out.succeeded = true;
  const name = target.definition?.DisplayName ?? '';
  switch (action.Effect) {
    case 'Inspect':
      out.showInspectDetails = true;
      break;
    case 'Analyze':
      target.markAnalyzed();
      out.showInspectDetails = true;
      out.message = `Analyzed ${name}`;
      break;
    case 'Collect':
      executeCollect(data, action, target, tree, out);
      break;
    case 'Attack': {
      const r = strikeCreature(target, action.Damage ?? 0, tree, 'Your roots lash');
      out.message = r.message;
      out.evolution = r.evolution;
      break;
    }
    case 'Protect':
      target.protect(action.ProtectSeconds ?? 0);
      out.message = `${name} shelters under your leaves (${Math.round(action.ProtectSeconds ?? 0)} s)`;
      break;
  }
  return out;
}

export interface StrikeResult {
  message: string;
  evolution: number;
  killed: boolean;
}

/**
 * Hits a creature with `baseDamage` + the AttackDamage bonus, reduced by rank suppression when the
 * creature's tier is above the tree's. A kill pays Evolution by the creature's level.
 */
export function strikeCreature(target: Interactable, baseDamage: number, tree: TreeContext, verb: string): StrikeResult {
  const name = target.definition?.DisplayName ?? '';
  if (target.guard?.()) return { message: `The ${name} is your friend - you will not hurt it`, evolution: 0, killed: false };
  const kind = target.id; // read before the hit: a killed creature turns into its remains
  const level = target.getLevel();
  const levelDef = target.levelDef();
  const tier = level > 0 ? monsterTier(RANK, level) : 0;
  const factor = rankDamageFactor(RANK, tree.tier ?? 0, tier);
  const hit = target.applyDamage((baseDamage + tree.upgrades.bonus('AttackDamage')) * factor * (tree.damageScale ?? 1));
  if (hit.dealt > 0) questBus.emit({ type: 'hit', target: target.index });
  const tag = level > 0 ? `${name} Lv ${level}` : name;
  const suppressed = factor < 1 ? ' (higher tier: half damage)' : '';
  if (!hit.killed) return { message: `${verb} the ${tag} (-${hit.dealt.toFixed(1)} health)${suppressed} - it flees!`, evolution: 0, killed: false };
  questBus.emit({ type: 'kill', target: kind, by: 'tree', level });
  if (!levelDef) return { message: `The ${name} falls still`, evolution: 0, killed: true };
  const evolution = killPoints(levelDef, level);
  tree.evolution.add(evolution, 'kill');
  return { message: `Killed ${tag} · Evolution +${formatPoints(evolution)}`, evolution, killed: true };
}
