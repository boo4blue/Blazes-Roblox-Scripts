// Spirit Servant storage: her own Nature Energy / Mana / Water / Nutrients, each with its own cap
// (spiritTuning.json Storage.Caps). On the tap card, an object that holds resources offers the tree's own
// Collect actions (Absorb, Harvest, Extract, ...): she takes the resources into her storage (never more
// than her cap or than the tree has room for), carries them back and they go into the tree's stock when
// she comes within Tap.DepositReach of the trunk (also later, if the player steered her away first); what
// the tree has no room for stays with her. The action's Cost is paid from the tree's stock when she
// collects; remains of a levelled creature pay Evolution then too (as the tree's own Collect does). Saved
// with her (SpiritSave.store).
import { RESOURCE_IDS, type ResourceId } from '../core/resourceLedger';
import type { DataStore } from '../data/dataStore';
import { ACTION_DEFAULT_COLLECT_FRACTION } from '../data/dataStore';
import type { ActionDef, IconName, ResourceAmount } from '../data/types';
import { collectedResources, formatAmounts, type TreeContext } from './actionEvaluator';
import { formatPoints, remainsPoints } from './creatureStats';
import type { Interactable } from './interactable';
import { questBus } from './questEvents';

export type StoreSave = Partial<Record<ResourceId, number>>;

export class SpiritCarry {
  private load = new Map<ResourceId, number>();
  private base: Record<ResourceId, number>;
  private caps: Record<ResourceId, number>;

  /** caps: per resource, or one number for every resource. */
  constructor(caps: number | Record<ResourceId, number>) {
    this.base = Object.fromEntries(RESOURCE_IDS.map((id) => [id, typeof caps === 'number' ? caps : caps[id]])) as Record<ResourceId, number>;
    this.caps = { ...this.base };
  }

  /** × every cap (her Storage upgrade, spiritProgress.ts). What she holds is kept even above a smaller cap. */
  setScale(k: number): void {
    const f = Number.isFinite(k) && k > 0 ? k : 1;
    for (const id of RESOURCE_IDS) this.caps[id] = this.base[id] * f;
  }

  get total(): number {
    let n = 0;
    for (const v of this.load.values()) n += v;
    return n;
  }

  capacity(id: ResourceId): number {
    return this.caps[id] ?? 0;
  }

  /** How much more of `id` she can hold. */
  room(id: ResourceId): number {
    return Math.max(0, this.capacity(id) - this.amount(id));
  }

  amount(id: ResourceId): number {
    return this.load.get(id) ?? 0;
  }

  add(id: ResourceId, n: number): number {
    const moved = Math.max(0, Math.min(n, this.room(id)));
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

  /** Into the tree's stock; returns what was stored (what does not fit stays with her). */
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

  toSave(): StoreSave {
    const out: StoreSave = {};
    for (const [id, n] of this.load) if (n > 1e-9) out[id] = n;
    return out;
  }

  /** Unknown ids and bad numbers are dropped; amounts are clamped to the caps. */
  restore(s: StoreSave | undefined): void {
    this.load.clear();
    if (!s || typeof s !== 'object') return;
    for (const id of RESOURCE_IDS) {
      const n = s[id];
      if (typeof n === 'number' && Number.isFinite(n) && n > 0) this.load.set(id, Math.min(n, this.capacity(id)));
    }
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
    const fits = ids.map((r) => Math.min(wantOf(a, target, r), Math.max(0, tree.resources.room(r) - carry.amount(r))));
    const total = fits.reduce((s, n) => s + n, 0);
    const want: ResourceAmount[] = ids.map((r, i) => ({ Resource: r, Amount: Math.min(fits[i], carry.room(r)) }));
    const take = want.reduce((s, w) => s + w.Amount, 0);
    let block = '';
    if (!has) block = `Needs ${data.tuning.Abilities.find((x) => x.Id === a.RequiredAbility)?.DisplayName ?? a.RequiredAbility}`;
    else if (ids.every((r) => target.amount(r) <= 0)) block = 'Nothing left to take';
    else if (total <= 0) block = 'The tree has no room for it';
    else if (take <= 0) block = `Her ${ids.filter((_, i) => fits[i] > 0).map((r) => data.resource(r).DisplayName).join(' / ')} storage is full: bring it to the tree first`;
    else if (!tree.resources.canAfford(a.Cost)) block = `Needs ${formatAmounts(data, a.Cost, false)}`;
    const cost = a.Cost?.length ? ` · costs ${formatAmounts(data, a.Cost, false)}` : '';
    const what = want.filter((w) => w.Amount > 0).map((w) => data.resource(w.Resource).DisplayName).join(', ');
    out.push({ action: a, label: a.DisplayName, icon: a.Icon, detail: block ? '' : `Carry ~${Math.round(take)} ${what} to the tree${cost}`, block });
  }
  return out;
}

/** She collects into her storage; returns the toast text. */
export function collectInto(data: DataStore, action: ActionDef, target: Interactable, tree: TreeContext, carry: SpiritCarry): string {
  const name = target.definition?.DisplayName ?? '';
  if (!target.isAvailable()) return `${name} is gone`;
  const ids = collectedResources(action, target);
  if (ids.every((id) => carry.room(id) <= 0)) return 'Her storage is full: bring it to the tree first';
  if (!tree.resources.spend(action.Cost)) return `Needs ${formatAmounts(data, action.Cost, false)}`;
  let capacityTotal = 0;
  for (const id of ids) capacityTotal += target.capacity(id);
  const got: ResourceAmount[] = [];
  let total = 0;
  for (const id of ids) {
    const moved = Math.min(wantOf(action, target, id), Math.max(0, tree.resources.room(id) - carry.amount(id)), carry.room(id));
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
