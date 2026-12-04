// The tree's four resources: storage (ledger), passive regeneration and change notifications.
// Port of UTreeResourceComponent.
import { RESOURCE_IDS, ResourceLedger, zeroAmounts, type ResourceAmounts, type ResourceId } from '../core/resourceLedger';
import type { ResourceAmount, ResourceDef } from '../data/types';

export type ResourceListener = (id: ResourceId, value: number, delta: number) => void;

const REGEN_TICK_SECONDS = 0.25;
const REGEN_NOTIFY_STEP = 1; // regen is reported to listeners in whole units

export class TreeResources {
  readonly ledger = new ResourceLedger();
  private regen = zeroAmounts();
  private extraRegen = zeroAmounts(); // Step 2: leaves on living branches
  private defs: ResourceDef[] = [];
  private regenAccumulator = zeroAmounts();
  private sinceTick = 0;
  private listeners: ResourceListener[] = [];

  configure(defs: ResourceDef[]): void {
    this.defs = defs;
    for (const d of defs) {
      this.ledger.setCapacity(d.Resource, d.Capacity);
      this.ledger.setValue(d.Resource, d.Start);
      this.regen[d.Resource] = d.RegenPerSecond;
    }
  }

  /** Upgrade effects: extra capacity on every resource and a Nature Energy regen multiplier. */
  applyBonuses(capacityBonus: number, energyRegenScale: number, manaRegenScale = 1): void {
    for (const d of this.defs) {
      this.ledger.setCapacity(d.Resource, d.Capacity + capacityBonus);
      this.regen[d.Resource] = d.RegenPerSecond * (d.Resource === 'NatureEnergy' ? energyRegenScale : d.Resource === 'Mana' ? manaRegenScale : 1);
      this.notify(d.Resource, 0);
    }
  }

  regenPerSecond(id: ResourceId): number {
    return this.regen[id] + this.extraRegen[id];
  }

  /** Extra passive regeneration on top of the tuning / upgrade rate (e.g. branch leaves). */
  setExtraRegen(id: ResourceId, perSecond: number): void {
    this.extraRegen[id] = Math.max(0, perSecond);
  }

  /**
   * Adds a small continuous amount (root connections, mana branches) without gain effects: the
   * HUD bar moves, but no "+N" label or crown pulse every frame.
   */
  trickle(id: ResourceId, amount: number): number {
    if (!(amount > 0)) return 0;
    const stored = this.ledger.add(id, amount);
    this.regenAccumulator[id] += stored;
    if (this.regenAccumulator[id] >= REGEN_NOTIFY_STEP) {
      this.regenAccumulator[id] = 0;
      this.notify(id, 0);
    }
    return stored;
  }

  /** Removes up to amount quietly (continuous growth costs); returns what was removed. */
  drain(id: ResourceId, amount: number): number {
    const take = Math.min(Math.max(amount, 0), this.ledger.getValue(id));
    if (take <= 0) return 0;
    this.ledger.setValue(id, this.ledger.getValue(id) - take);
    return take;
  }

  onChange(listener: ResourceListener): void {
    this.listeners.push(listener);
  }

  private notify(id: ResourceId, delta: number): void {
    for (const l of this.listeners) l(id, this.ledger.getValue(id), delta);
  }

  get(id: ResourceId): number {
    return this.ledger.getValue(id);
  }

  capacity(id: ResourceId): number {
    return this.ledger.getCapacity(id);
  }

  room(id: ResourceId): number {
    return this.ledger.getRoom(id);
  }

  add(id: ResourceId, amount: number): number {
    const stored = this.ledger.add(id, amount);
    if (stored > 0) this.notify(id, stored);
    return stored;
  }

  /** Restores saved values without gain effects. */
  restore(values: Partial<Record<ResourceId, number>>): void {
    for (const id of RESOURCE_IDS) {
      const v = values[id];
      if (typeof v === 'number' && Number.isFinite(v)) this.ledger.setValue(id, v);
      this.notify(id, 0);
    }
  }

  static toAmounts(list: ResourceAmount[] | undefined): ResourceAmounts {
    const a = zeroAmounts();
    for (const e of list ?? []) a[e.Resource] += e.Amount;
    return a;
  }

  canAfford(cost: ResourceAmount[] | undefined): boolean {
    return this.ledger.canAfford(TreeResources.toAmounts(cost));
  }

  spend(cost: ResourceAmount[] | undefined): boolean {
    const amounts = TreeResources.toAmounts(cost);
    if (!this.ledger.spend(amounts)) return false;
    for (const id of RESOURCE_IDS) if (amounts[id] > 0) this.notify(id, -amounts[id]);
    return true;
  }

  /** World time: regeneration slows with the world. */
  tick(worldDt: number): void {
    this.sinceTick += worldDt;
    if (this.sinceTick < REGEN_TICK_SECONDS) return;
    const dt = this.sinceTick;
    this.sinceTick = 0;
    for (const id of RESOURCE_IDS) {
      const rate = this.regen[id] + this.extraRegen[id];
      if (rate <= 0) continue;
      this.regenAccumulator[id] += this.ledger.add(id, rate * dt);
      if (this.regenAccumulator[id] >= REGEN_NOTIFY_STEP) {
        this.regenAccumulator[id] = 0;
        // Delta 0: the HUD updates the bar but shows no "+N" label and the crown does not pulse.
        this.notify(id, 0);
      }
    }
  }
}
