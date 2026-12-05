// Spirit Servant gathering for the tree: on the tap card, an object that holds resources offers the
// tree's own Collect actions (Absorb, Harvest, Extract, ...). She takes the resources into her hands (at
// most Tap.CarryCapacity per trip, never more than the tree has room for), carries them back and they go
// into the tree's stock when she comes within Tap.DepositReach of the trunk (also later, if the player
// steered her away first). The action's Cost is paid from the tree's stock when she collects; remains of a
// levelled creature pay Evolution then too (as the tree's own Collect does). The load is not saved.
import type { ResourceId } from '../core/resourceLedger';
import type { DataStore } from '../data/dataStore';
import { ACTION_DEFAULT_COLLECT_FRACTION } from '../data/dataStore';
import type { ActionDef, IconName, ResourceAmount } from '../data/types';
import { collectedResources, formatAmounts, type TreeContext } from './actionEvaluator';
import { formatPoints, remainsPoints } from './creatureStats';
import type { Interactable } from './interactable';
import { questBus } from './questEvents';

export class SpiritCarry {
  private load = new Map<ResourceId, number>();

  constructor(readonly capacity: number) {}

  get total(): number {
    let n = 0;
    for (const v of this.load.values()) n += v;
    return n;
  }

  /** How much more she can carry. */
  room(): number {
    return Math.max(0, this.capacity - this.total);
  }

  amount(id: ResourceId): number {
    return this.load.get(id) ?? 0;
  }

  add(id: ResourceId, n: number): number {
    const moved = Math.max(0, Math.min(n, this.room()));
    if (moved > 0) this.load.set(id, this.amount(id) + moved);
    return moved;
  }

  /** What she carries, largest first. */
  list(): ResourceAmount[] {
    return [...this.load.entries()].filter(([, v]) => v > 1e-9).map(([Resource, Amount]) => ({ Resource, Amount })).sort((a, b) => b.Amount - a.Amount);
  }

  clear(): void {
    this.load.clear();
  }

  /** Into the tree's stock; returns what was stored (what does not fit stays in her hands). */
  deposit(tree: TreeContext): ResourceAmount[] {
    const out: ResourceAmount[] = [];
    for (const [id, n] of [...this.load.entries()]) {
      const stored = tree.resources.add(id, n);
      const left = n - stored;
      if (left > 1e-9) this.load.set(id, left);
      else this.load.delete(id);
      if (stored > 0) {
        out.push({ Resource: id, Amount: stored });
        questBus.emit({ type: 'absorb', resource: id, amount: stored, source: 'spirit' });
      }
    }
    return out;
  }
}

/** One Collect action on the tap card. */
export interface CollectOption {
  action: ActionDef;
  label: string;
  icon: IconName;
  detail: string;
  /** '' when she can do it (distance aside). */
  block: string;
}

/** How much of `id` she would take from `target` with `action` right now. */
function wantOf(action: ActionDef, target: Interactable, id: ResourceId): number {
  const held = target.amount(id);
  const fraction = action.CollectFraction ?? ACTION_DEFAULT_COLLECT_FRACTION;
  return Math.min(held, action.bConsumesTarget ? held : target.capacity(id) * fraction);
}

/** The tree's Collect actions on this object, judged for her (her reach, her hands, the tree's room). */
export function collectOptions(data: DataStore, target: Interactable, tree: TreeContext, carry: SpiritCarry): CollectOption[] {
  if (target.isCreatureForm() || !target.isAvailable()) return [];
  const out: CollectOption[] = [];
  for (const id of target.definition?.Actions ?? []) {
    const a = data.findAction(id);
    if (!a || a.Effect !== 'Collect') continue;
    const ids = collectedResources(a, target);
    if (!ids.length) continue;
    const has = tree.progress.has(a.RequiredAbility);
    if (!has && a.bHideWhenUnavailable) continue;
    const want: ResourceAmount[] = ids.map((r) => ({ Resource: r, Amount: Math.min(wantOf(a, target, r), Math.max(0, tree.resources.room(r) - carry.amount(r))) }));
    const total = want.reduce((s, w) => s + w.Amount, 0);
    let block = '';
    if (!has) block = `Needs ${data.tuning.Abilities.find((x) => x.Id === a.RequiredAbility)?.DisplayName ?? a.RequiredAbility}`;
    else if (ids.every((r) => target.amount(r) <= 0)) block = 'Nothing left to take';
    else if (total <= 0) block = 'The tree has no room for it';
    else if (carry.room() <= 0) block = 'Her hands are full: bring it to the tree first';
    else if (!tree.resources.canAfford(a.Cost)) block = `Needs ${formatAmounts(data, a.Cost, false)}`;
    const take = Math.min(total, carry.room());
    const cost = a.Cost?.length ? ` · costs ${formatAmounts(data, a.Cost, false)}` : '';
    const what = want.filter((w) => w.Amount > 0).map((w) => data.resource(w.Resource).DisplayName).join(', ');
    out.push({ action: a, label: a.DisplayName, icon: a.Icon, detail: block ? '' : `Carry ~${Math.round(take)} ${what} to the tree${cost}`, block });
  }
  return out;
}

/** She collects into her hands; returns the toast text. */
export function collectInto(data: DataStore, action: ActionDef, target: Interactable, tree: TreeContext, carry: SpiritCarry): string {
  const name = target.definition?.DisplayName ?? '';
  if (!target.isAvailable()) return `${name} is gone`;
  if (carry.room() <= 0) return 'Her hands are full: bring it to the tree first';
  if (!tree.resources.spend(action.Cost)) return `Needs ${formatAmounts(data, action.Cost, false)}`;
  const ids = collectedResources(action, target);
  let capacityTotal = 0;
  for (const id of ids) capacityTotal += target.capacity(id);
  const got: ResourceAmount[] = [];
  let total = 0;
  for (const id of ids) {
    const moved = Math.min(wantOf(action, target, id), Math.max(0, tree.resources.room(id) - carry.amount(id)), carry.room());
    if (moved <= 0) continue;
    target.take(id, moved);
    carry.add(id, moved);
    total += moved;
    got.push({ Resource: id, Amount: moved });
  }
  let text = got.length ? `The spirit carries ${formatAmounts(data, got, false)} from the ${name}` : `Nothing to take from the ${name}`;
  const levelDef = target.levelDef();
  if (levelDef && capacityTotal > 0 && total > 0) {
    const pts = remainsPoints(levelDef, target.getLevel(), total / capacityTotal);
    tree.evolution.add(pts, 'absorb');
    text += ` · Evolution +${formatPoints(pts)}`;
  }
  if (action.bConsumesTarget) target.consume();
  else target.notifyCollected(total);
  return text;
}
