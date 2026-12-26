// Port of Core/ResourceLedger.cpp. ResourceLedger = the tree's storage, ResourcePool = what an
// object in the world holds (with optional regeneration).

export const RESOURCE_IDS = ['NatureEnergy', 'Mana', 'Water', 'Nutrients'] as const;
export type ResourceId = (typeof RESOURCE_IDS)[number];
export type ResourceAmounts = Record<ResourceId, number>;

const AFFORD_EPSILON = 1e-4;
const DEFAULT_CAPACITY = 100;

export function zeroAmounts(): ResourceAmounts {
  return { NatureEnergy: 0, Mana: 0, Water: 0, Nutrients: 0 };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

export class ResourceLedger {
  private values = zeroAmounts();
  private capacities: ResourceAmounts = { NatureEnergy: DEFAULT_CAPACITY, Mana: DEFAULT_CAPACITY, Water: DEFAULT_CAPACITY, Nutrients: DEFAULT_CAPACITY };

  setCapacity(id: ResourceId, capacity: number): void {
    this.capacities[id] = Math.max(capacity, 0);
    this.values[id] = clamp(this.values[id], 0, this.capacities[id]);
  }

  setValue(id: ResourceId, value: number): void {
    this.values[id] = clamp(value, 0, this.capacities[id]);
  }

  getValue(id: ResourceId): number {
    return this.values[id];
  }

  getCapacity(id: ResourceId): number {
    return this.capacities[id];
  }

  getRoom(id: ResourceId): number {
    return Math.max(this.capacities[id] - this.values[id], 0);
  }

  /** Adds up to amount; returns how much was actually stored. */
  add(id: ResourceId, amount: number): number {
    if (amount <= 0) return 0;
    const accepted = Math.min(amount, this.getRoom(id));
    this.values[id] += accepted;
    return accepted;
  }

  canAfford(cost: ResourceAmounts): boolean {
    return RESOURCE_IDS.every((id) => !(cost[id] > 0 && this.values[id] + AFFORD_EPSILON < cost[id]));
  }

  /** All-or-nothing. */
  spend(cost: ResourceAmounts): boolean {
    if (!this.canAfford(cost)) return false;
    for (const id of RESOURCE_IDS) {
      if (cost[id] > 0) this.values[id] = Math.max(this.values[id] - cost[id], 0);
    }
    return true;
  }
}

export class ResourcePool {
  private amounts = zeroAmounts();
  private capacities = zeroAmounts();
  private regen = zeroAmounts();

  configure(id: ResourceId, capacity: number, startFraction: number, regenPerSecond: number): void {
    this.capacities[id] = Math.max(capacity, 0);
    this.amounts[id] = this.capacities[id] * clamp(startFraction, 0, 1);
    this.regen[id] = Math.max(regenPerSecond, 0);
  }

  reset(): void {
    this.amounts = zeroAmounts();
    this.capacities = zeroAmounts();
    this.regen = zeroAmounts();
  }

  getAmount(id: ResourceId): number {
    return this.amounts[id];
  }

  setAmount(id: ResourceId, amount: number): void {
    this.amounts[id] = clamp(amount, 0, this.capacities[id]);
  }

  getCapacity(id: ResourceId): number {
    return this.capacities[id];
  }

  totalAmount(): number {
    return RESOURCE_IDS.reduce((s, id) => s + this.amounts[id], 0);
  }

  totalCapacity(): number {
    return RESOURCE_IDS.reduce((s, id) => s + this.capacities[id], 0);
  }

  /** 0 = full, 1 = fully drained; 0 for objects that hold nothing. */
  depletionFraction(): number {
    const cap = this.totalCapacity();
    return cap > 0 ? 1 - this.totalAmount() / cap : 0;
  }

  take(id: ResourceId, amount: number): number {
    if (amount <= 0) return 0;
    const taken = Math.min(amount, this.amounts[id]);
    this.amounts[id] -= taken;
    return taken;
  }

  tick(dt: number): void {
    if (dt <= 0) return;
    for (const id of RESOURCE_IDS) {
      this.amounts[id] = Math.min(this.amounts[id] + this.regen[id] * dt, this.capacities[id]);
    }
  }

  refill(): void {
    this.amounts = { ...this.capacities };
  }
}
