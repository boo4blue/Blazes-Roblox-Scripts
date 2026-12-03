// Per-object gameplay state (port of UTreeInteractableComponent): what it holds, health,
// analyzed / protected / consumed state and respawn. Visual reactions subscribe to its events.
import { ResourcePool, RESOURCE_IDS, type ResourceId } from '../core/resourceLedger';
import { HOLD_DEFAULT_START_FRACTION, type DataStore } from '../data/dataStore';
import type { ObjectDef } from '../data/types';
import type { GameClock } from './clock';

export interface InteractableEvents {
  consumed?: () => void;
  respawned?: () => void;
  damaged?: () => void;
  died?: () => void;
  protected?: () => void;
  definitionChanged?: () => void;
  collected?: (amount: number) => void;
}

/** What the save file stores per object. */
export interface InteractableSave {
  def: string;
  amounts: Partial<Record<ResourceId, number>>;
  consumed: boolean;
  dead: boolean;
  respawnIn: number; // world seconds, -1 = never
  analyzed: boolean;
  health: number;
  protectedFor: number; // world seconds
}

export class Interactable {
  private definitionId: string;
  readonly pool = new ResourcePool();
  private consumed = false;
  private dead = false;
  private analyzed = false;
  private respawnAt = -1;
  private protectedUntil = -1;
  private health = 0;
  selected = false;
  events: InteractableEvents = {};

  constructor(
    readonly index: number, // layout placement index (stable save key)
    definitionId: string,
    private readonly data: DataStore,
    private readonly clock: GameClock,
    /** Live world position of the selection sphere centre (metres). */
    readonly focusPoint: () => [number, number, number],
    readonly selectRadius: number,
    /** Live position of the object's origin (for reach checks). */
    readonly origin: () => [number, number, number],
    readonly footprintRadius: number,
  ) {
    this.definitionId = definitionId;
    this.configurePool();
    this.health = this.maxHealth();
  }

  get definition(): ObjectDef | undefined {
    return this.data.findObject(this.definitionId);
  }

  get id(): string {
    return this.definitionId;
  }

  private configurePool(): void {
    this.pool.reset();
    for (const h of this.definition?.Holds ?? []) {
      this.pool.configure(h.Resource, h.Capacity, h.StartFraction ?? HOLD_DEFAULT_START_FRACTION, h.RegenPerSecond ?? 0);
    }
  }

  isAvailable(): boolean {
    return !this.consumed && !this.dead;
  }
  isConsumed(): boolean {
    return this.consumed;
  }
  isAnalyzed(): boolean {
    return this.analyzed;
  }
  isProtected(): boolean {
    return this.protectedUntil > this.clock.worldTime;
  }
  getHealth(): number {
    return this.health;
  }
  maxHealth(): number {
    return this.definition?.MaxHealth ?? 0;
  }
  amount(id: ResourceId): number {
    return this.pool.getAmount(id);
  }
  capacity(id: ResourceId): number {
    return this.pool.getCapacity(id);
  }
  depletion(): number {
    return this.pool.depletionFraction();
  }

  /** Horizontal distance from a point to the object's edge (metres). */
  horizontalDistanceFrom(x: number, z: number): number {
    const [ox, , oz] = this.origin();
    return Math.max(0, Math.hypot(ox - x, oz - z) - this.footprintRadius);
  }

  take(id: ResourceId, amount: number): number {
    return this.pool.take(id, amount);
  }

  markAnalyzed(): void {
    this.analyzed = true;
  }

  notifyCollected(amount: number): void {
    this.events.collected?.(amount);
  }

  consume(): void {
    if (this.consumed) return;
    this.consumed = true;
    const respawn = this.definition?.RespawnSeconds ?? 0;
    this.respawnAt = respawn > 0 ? this.clock.worldTime + respawn : -1;
    this.events.consumed?.();
  }

  applyDamage(amount: number): void {
    if (this.dead || amount <= 0) return;
    this.health = Math.max(0, this.health - amount);
    this.events.damaged?.();
    if (this.health > 0) return;
    this.dead = true;
    const remains = this.definition?.RemainsId;
    this.events.died?.();
    if (remains) {
      // The body stays in the world as a new, interactable object.
      this.dead = false;
      this.changeDefinition(remains);
      this.health = 0;
    }
  }

  protect(seconds: number): void {
    this.protectedUntil = this.clock.worldTime + seconds;
    this.events.protected?.();
  }

  changeDefinition(id: string): void {
    this.definitionId = id;
    this.analyzed = false;
    this.configurePool();
    this.events.definitionChanged?.();
  }

  /** World time. Returns true when the object came back this frame. */
  tick(worldDt: number): void {
    if (this.consumed) {
      if (this.respawnAt > 0 && this.clock.worldTime >= this.respawnAt) {
        this.consumed = false;
        this.respawnAt = -1;
        this.pool.refill();
        this.events.respawned?.();
      }
      return;
    }
    this.pool.tick(worldDt);
  }

  toSave(): InteractableSave {
    const amounts: Partial<Record<ResourceId, number>> = {};
    for (const id of RESOURCE_IDS) if (this.pool.getCapacity(id) > 0) amounts[id] = this.pool.getAmount(id);
    return {
      def: this.definitionId,
      amounts,
      consumed: this.consumed,
      dead: this.dead,
      respawnIn: this.respawnAt > 0 ? Math.max(0, this.respawnAt - this.clock.worldTime) : -1,
      analyzed: this.analyzed,
      health: this.health,
      protectedFor: Math.max(0, this.protectedUntil - this.clock.worldTime),
    };
  }

  /** Restores state; fires the events visuals need (consumed, died->remains, protected). */
  restore(s: InteractableSave): void {
    if (s.def !== this.definitionId && this.data.findObject(s.def)) {
      // e.g. a hare that became remains: play the death so the body is posed.
      this.events.died?.();
      this.changeDefinition(s.def);
    }
    for (const id of RESOURCE_IDS) {
      const v = s.amounts[id];
      if (typeof v === 'number') this.pool.setAmount(id, v);
    }
    this.analyzed = !!s.analyzed;
    this.health = typeof s.health === 'number' ? s.health : this.health;
    this.dead = !!s.dead;
    if (s.protectedFor > 0) this.protect(s.protectedFor);
    if (s.consumed) {
      this.consumed = true;
      this.respawnAt = s.respawnIn >= 0 ? this.clock.worldTime + s.respawnIn : -1;
      this.events.consumed?.();
    }
  }
}
