// Port of Core/ActionRules.cpp: how an action appears in the contextual menu.

export type ActionState = 'hidden' | 'locked' | 'unavailable' | 'available';

export type ActionBlockReason =
  | 'none'
  | 'notListed'
  | 'missingAbility'
  | 'targetGone'
  | 'alreadyDone'
  | 'outOfReach'
  | 'depleted'
  | 'storageFull'
  | 'cannotAfford';

export interface ActionRuleInput {
  listedOnObject: boolean;
  hasRequiredAbility: boolean;
  hideWhenUnavailable: boolean; // "(when possible)" actions disappear instead of greying out
  targetValid: boolean;
  alreadyDone: boolean;
  requiresReach: boolean;
  inReach: boolean;
  collectsResources: boolean;
  collectableAmount: number; // what the object holds of the collected types
  storageRoom: number; // free tree storage of the collected types
  canAffordCost: boolean;
}

export interface ActionRuleResult {
  state: ActionState;
  reason: ActionBlockReason;
}

const EMPTY_EPSILON = 0.001;

export function defaultRuleInput(): ActionRuleInput {
  return {
    listedOnObject: true,
    hasRequiredAbility: true,
    hideWhenUnavailable: false,
    targetValid: true,
    alreadyDone: false,
    requiresReach: false,
    inReach: true,
    collectsResources: false,
    collectableAmount: 0,
    storageRoom: 0,
    canAffordCost: true,
  };
}

export function evaluateActionRule(i: ActionRuleInput): ActionRuleResult {
  if (!i.listedOnObject) return { state: 'hidden', reason: 'notListed' };
  // Future unlocks stay visible (greyed) so the player learns what evolution will bring.
  if (!i.hasRequiredAbility) return { state: 'locked', reason: 'missingAbility' };
  let block: ActionBlockReason = 'none';
  if (!i.targetValid) block = 'targetGone';
  else if (i.alreadyDone) block = 'alreadyDone';
  else if (i.requiresReach && !i.inReach) block = 'outOfReach';
  else if (i.collectsResources && i.collectableAmount <= EMPTY_EPSILON) block = 'depleted';
  else if (i.collectsResources && i.storageRoom <= EMPTY_EPSILON) block = 'storageFull';
  else if (!i.canAffordCost) block = 'cannotAfford';
  if (block === 'none') return { state: 'available', reason: 'none' };
  return { state: i.hideWhenUnavailable ? 'hidden' : 'unavailable', reason: block };
}

export function actionBlockReasonText(r: ActionBlockReason): string {
  switch (r) {
    case 'none': return '';
    case 'notListed': return 'Not possible here';
    case 'missingAbility': return 'Requires evolution';
    case 'targetGone': return 'Nothing left';
    case 'alreadyDone': return 'Already done';
    case 'outOfReach': return 'Out of root reach';
    case 'depleted': return 'Depleted';
    case 'storageFull': return 'Storage full';
    case 'cannotAfford': return 'Not enough energy';
  }
}
