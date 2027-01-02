// How each of an object's actions appears right now (port of TreeActionEvaluator).
import type { PerkId } from '../data/speciesTypes';
import { defaultRuleInput, evaluateActionRule, actionBlockReasonText, type ActionState } from '../core/actionRules';
import { RESOURCE_IDS, type ResourceId } from '../core/resourceLedger';
import type { DataStore } from '../data/dataStore';
import type { ActionDef, IconName, ResourceAmount } from '../data/types';
import { UE_TO_M } from '../wasm/coreBridge';
import type { Interactable } from './interactable';
import type { TreeProgress } from './progress';
import type { TreeResources } from './treeResources';
import type { Evolution } from './evolution';
import type { TreeUpgrades } from './upgrades';

export interface TreeContext {
  resources: TreeResources;
  progress: TreeProgress;
  evolution: Evolution;
  upgrades: TreeUpgrades;
  trunk: [number, number, number];
  /** The tree's Tier rank (Step 3); 0 when absent. */
  tier?: number;
  /** Species-only perk value (Advanced Tree Evolution); 0 when absent. */
  perk?: (id: PerkId) => number;
  /** × strike damage: a combined limb's summed strength (game/growth/limbGroup.ts); 1 when absent. */
  damageScale?: number;
}

export interface ActionView {
  actionId: string;
  label: string;
  description: string;
  icon: IconName;
  state: ActionState;
  statusText: string;
}

export function collectedResources(action: ActionDef, target: Interactable): ResourceId[] {
  return RESOURCE_IDS.filter((id) => {
    const listed = !action.Collects || action.Collects.length === 0 || action.Collects.includes(id);
    return listed && target.capacity(id) > 0;
  });
}

/** Root reach in metres, including the Deep Roots upgrade. */
export function rootReachM(data: DataStore, tree: TreeContext): number {
  return data.tuning.Interaction.RootReach * UE_TO_M * (1 + tree.upgrades.bonus('RootReach'));
}

export function isInReach(data: DataStore, target: Interactable, tree: TreeContext): boolean {
  return target.horizontalDistanceFrom(tree.trunk[0], tree.trunk[2]) <= rootReachM(data, tree);
}

export function formatAmounts(data: DataStore, amounts: ResourceAmount[] | undefined, signed: boolean): string {
  return (amounts ?? [])
    .filter((a) => a.Amount > 0)
    .map((a) => `${signed ? '+' : ''}${Math.round(a.Amount)} ${data.resource(a.Resource).DisplayName}`)
    .join(', ');
}

export function evaluateOne(data: DataStore, action: ActionDef, target: Interactable, tree: TreeContext): { state: ActionState; status: string } {
  const input = defaultRuleInput();
  input.hasRequiredAbility = tree.progress.has(action.RequiredAbility);
  input.hideWhenUnavailable = !!action.bHideWhenUnavailable;
  input.targetValid = target.isAvailable();
  input.requiresReach = !!action.bRequiresReach;
  input.inReach = isInReach(data, target, tree);
  input.canAffordCost = tree.resources.canAfford(action.Cost);
  switch (action.Effect) {
    case 'Analyze':
      input.alreadyDone = target.isAnalyzed();
      break;
    case 'Protect':
      input.alreadyDone = target.isProtected();
      break;
    case 'Attack':
      input.targetValid = input.targetValid && target.getHealth() > 0;
      break;
    case 'Collect':
      input.collectsResources = true;
      for (const id of collectedResources(action, target)) {
        input.collectableAmount += target.amount(id);
        input.storageRoom += tree.resources.room(id);
      }
      break;
    case 'None':
    case 'Inspect':
      break;
  }
  const result = evaluateActionRule(input);
  const lock = action.Effect === 'Collect' && result.state === 'available' ? target.locked?.() ?? '' : '';
  if (lock) return { state: 'unavailable', status: lock };
  let status: string;
  if (result.state === 'locked') {
    const ability = data.findAbility(action.RequiredAbility ?? '');
    status = `Requires ${ability ? ability.DisplayName : action.RequiredAbility}`;
  } else if (result.reason === 'cannotAfford') {
    status = `Needs ${formatAmounts(data, action.Cost, false)}`;
  } else if (result.state === 'unavailable') {
    status = actionBlockReasonText(result.reason);
  } else {
    status = action.Cost && action.Cost.length > 0 ? `Costs ${formatAmounts(data, action.Cost, false)}` : '';
  }
  return { state: result.state, status };
}

export function evaluateActions(data: DataStore, target: Interactable, tree: TreeContext): ActionView[] {
  const views: ActionView[] = [];
  for (const id of target.definition?.Actions ?? []) {
    const action = data.findAction(id);
    if (!action) continue;
    const { state, status } = evaluateOne(data, action, target, tree);
    if (state === 'hidden') continue;
    views.push({ actionId: action.Id, label: action.DisplayName, description: action.ShortDescription, icon: action.Icon, state, statusText: status });
  }
  return views;
}
