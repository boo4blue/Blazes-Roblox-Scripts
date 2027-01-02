// Per-object gameplay state (port of UTreeInteractableComponent): what it holds, health,
// analyzed / protected / consumed state and respawn. Visual reactions subscribe to its events.
import { ResourcePool, RESOURCE_IDS, type ResourceId } from '../core/resourceLedger';
import { HOLD_DEFAULT_START_FRACTION, type DataStore } from '../data/dataStore';
import type { CreatureLevelDef, ObjectDef } from '../data/types';
import type { GameClock } from './clock';
import { damageAfterDefense, hasLevels, rollLevel, statsFor, type CreatureStats } from './creatureStats';

export interface InteractableEvents {
  consumed?: () => void;
  respawned?: () => void;
  damaged?: () => void;
  died?: () => void;
  protected?: () => void;
  definitionChanged?: () => void;
  collected?: (amount: number) => void;
  /** A fallen friend brought back where it lies (fallenFriends.ts). */
  revived?: () => void;
  /** Health lost to a hit (visual effects: numbers, flash). */
  hurt?: (dealt: number, killed: boolean) => void;
  /** Health gained (visual effects). */
  healed?: (amount: number) => void;
  /** A living creature's level went up (visual effects). */
  leveled?: (level: number) => void;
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
  level?: number; // creatures with levels
  expireIn?: number; // remains: world seconds until they disappear, -1 = never
}

export interface DamageResult {
  dealt: number;
  killed: boolean;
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
  private level = 0;
  private expireAt = -1;
  readonly originalId: string;
  selected = false;
  events: InteractableEvents = {};
  /** True while nothing may hurt this object (a befriended creature, creatureBond.ts). */
  guard?: () => boolean;
  /** Step 6b: health a hit may not take this below (a possessed creature snaps back instead of dying). */
  floor?: () => number;
  /** Max-health multiplier (a revived friend is weakened for a while); 1 = normal. */
  healthScale?: () => number;
  /** Skill tree: stat points on top of the level stats (health / speed ×; defense: damage taken ÷). */
  statScale?: () => { health: number; defense: number; speed: number } | null;
  /** Step 6c: underground (Burrow) or high in the air (Soar): no hit lands and nothing targets it. */
  untouchable?: () => boolean;
  /** Why the tree may not take resources from it ('' = it may): a fallen friend's body. */
  locked?: () => string;
  /** Step 6: a friendly creature away on an adventure (hidden, cannot be picked or targeted). */
  away = false;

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
    /** Level rolls; [0, 1). */
    private readonly rand: () => number = Math.random,
  ) {
    this.definitionId = definitionId;
    this.originalId = definitionId;
    this.configurePool();
    this.rollNewLevel();
    this.health = this.maxHealth();
  }

  private rollNewLevel(): void {
    const def = this.levelDef();
    this.level = def ? rollLevel(def, this.rand) : 0;
  }

  /** Level data of the creature this object is (also while it lies as remains). */
  levelDef(): CreatureLevelDef | undefined {
    const def = this.data.findObject(this.originalId)?.Level;
    return hasLevels(def) ? def : undefined;
  }

  getLevel(): number {
    return this.level;
  }

  /** True while this is a living creature with a level (not its remains). */
  isCreatureForm(): boolean {
    return this.definitionId === this.originalId && !!this.levelDef();
  }

  /** Stats of the living creature, or null for plants, rocks and remains. */
  stats(): CreatureStats | null {
    const def = this.levelDef();
    if (!def || !this.isCreatureForm()) return null;
    const st = statsFor(def, this.level);
    const k = this.statScale?.();
    if (!k) return st;
    // Defense points divide the damage that gets through: never reaches 100%.
    return { ...st, maxHealth: st.maxHealth * k.health, defense: 1 - (1 - st.defense) / k.defense, speed: st.speed * k.speed };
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
    return !this.consumed && !this.dead && !this.away;
  }
  isConsumed(): boolean {
    return this.consumed;
  }
  /** Hidden for good until something brings it back by hand (an unused area-animal slot): nothing to update. */
  isDormant(): boolean {
    return this.consumed && this.respawnAt < 0;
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
    const st = this.stats();
    return st ? st.maxHealth * (this.healthScale?.() ?? 1) : (this.definition?.MaxHealth ?? 0);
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

  /**
   * fromCreature: a hit by another creature (fights, wild attacks). The friend guard only stops the
   * tree's own attacks: friendly creatures can be hurt and killed by creatures.
   */
  applyDamage(amount: number, fromCreature = false): DamageResult {
    if (!fromCreature && this.guard?.()) return { dealt: 0, killed: false };
    if (this.untouchable?.()) return { dealt: 0, killed: false };
    if (this.dead || amount <= 0 || this.health <= 0) return { dealt: 0, killed: false };
    const floor = Math.min(this.floor?.() ?? 0, this.health);
    const dealt = Math.min(this.health - floor, damageAfterDefense(amount, this.stats()?.defense ?? 0));
    this.health = Math.max(0, this.health - dealt);
    // Float dust (e.g. 4 - 0.68 * 6) must not leave a creature alive on 1e-15 health.
    if (this.health < 1e-6) this.health = 0;
    this.events.damaged?.();
    if (dealt > 0) this.events.hurt?.(dealt, this.health <= 0);
    if (this.health > 0) return { dealt, killed: false };
    this.dead = true;
    const remains = this.definition?.RemainsId;
    this.events.died?.();
    if (remains) {
      // The body stays in the world as a new, interactable object.
      this.dead = false;
      this.changeDefinition(remains);
      this.health = 0;
    }
    return { dealt, killed: true };
  }

  /** Back to full health (Life Essence). */
  heal(): void {
    if (!this.dead && this.isCreatureForm()) this.gain(this.maxHealth() - this.health);
  }

  private gain(amount: number): void {
    if (!(amount > 0)) return;
    this.health += amount;
    this.events.healed?.(amount);
  }

  /** Heals a living creature by `amount` health, up to full (essence pond). */
  healBy(amount: number): void {
    if (!this.dead && this.isCreatureForm() && amount > 0) this.gain(Math.min(this.maxHealth(), this.health + amount) - this.health);
  }

  /** Sets a living creature's level (essence evolution / eating a spirit fruit); health scales with it. */
  setLevel(level: number): void {
    if (!this.isCreatureForm()) return;
    const frac = this.maxHealth() > 0 ? this.health / this.maxHealth() : 1;
    const before = this.level;
    this.level = Math.max(1, Math.round(level));
    this.health = this.maxHealth() * frac;
    if (this.level > before) this.events.leveled?.(this.level);
  }

  protect(seconds: number): void {
    this.protectedUntil = this.clock.worldTime + seconds;
    this.events.protected?.();
  }

  changeDefinition(id: string): void {
    this.definitionId = id;
    this.analyzed = false;
    this.configurePool();
    const timeout = this.definition?.RemainsTimeoutSeconds ?? 0;
    this.expireAt = timeout > 0 ? this.clock.worldTime + timeout : -1;
    this.events.definitionChanged?.();
  }

  /** Keeps remains around for `seconds` from now (a fallen friend's body waits to be revived). */
  holdRemains(seconds: number): void {
    if (this.definitionId !== this.originalId && !this.consumed) this.expireAt = this.clock.worldTime + Math.max(0, seconds);
  }

  /** Brings a dead creature back where it lies (its remains turn back into it) at `level`, full health. */
  revive(level: number): boolean {
    if (this.consumed || this.definitionId === this.originalId || !this.data.findObject(this.originalId)) return false;
    this.changeDefinition(this.originalId);
    this.dead = false;
    this.analyzed = false;
    this.level = Math.max(1, Math.round(level));
    this.health = this.maxHealth();
    this.events.revived?.();
    return true;
  }

  /** Dev tools: back to a fresh, living original at once (from remains, consumed or alive), optional level. */
  devRefresh(level?: number): void {
    this.consumed = false;
    this.respawnAt = -1;
    if (this.definitionId !== this.originalId) this.changeDefinition(this.originalId);
    this.expireAt = -1;
    this.dead = false;
    this.analyzed = false;
    if (level !== undefined && this.levelDef()) this.level = Math.max(1, Math.round(level));
    this.health = this.maxHealth();
    this.pool.refill();
    this.events.respawned?.();
  }

  /** Seconds until remains disappear (-1 = never). */
  expiresIn(): number {
    return this.expireAt > 0 ? Math.max(0, this.expireAt - this.clock.worldTime) : -1;
  }

  private isEmptyRemains(): boolean {
    if (!(this.definition?.RemainsTimeoutSeconds ?? 0)) return false;
    let capacity = 0;
    let held = 0;
    for (const id of RESOURCE_IDS) {
      capacity += this.pool.getCapacity(id);
      held += this.pool.getAmount(id);
    }
    return capacity > 0 && held <= 1e-6;
  }

  /** Remains fully absorbed or timed out: hide, then the creature respawns at home. */
  private vanish(): void {
    const respawn = this.data.findObject(this.originalId)?.RespawnSeconds ?? 0;
    this.consumed = true;
    this.expireAt = -1;
    this.respawnAt = respawn > 0 ? this.clock.worldTime + respawn : -1;
    this.events.consumed?.();
  }

  /** World time. Returns true when the object came back this frame. */
  tick(worldDt: number): void {
    if (this.consumed) {
      if (this.respawnAt > 0 && this.clock.worldTime >= this.respawnAt) {
        this.consumed = false;
        this.respawnAt = -1;
        if (this.definitionId !== this.originalId) {
          // A new monster with a freshly rolled level.
          this.changeDefinition(this.originalId);
          this.dead = false;
          this.analyzed = false;
          this.rollNewLevel();
          this.health = this.maxHealth();
        }
        this.pool.refill();
        this.events.respawned?.();
      }
      return;
    }
    if (this.isEmptyRemains() || (this.expireAt > 0 && this.clock.worldTime >= this.expireAt)) {
      this.vanish();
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
      level: this.level,
      expireIn: this.expiresIn(),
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
    if (this.levelDef() && typeof s.level === 'number' && s.level >= 1) this.level = Math.round(s.level);
    if (typeof s.expireIn === 'number') this.expireAt = s.expireIn >= 0 ? this.clock.worldTime + s.expireIn : -1;
    this.analyzed = !!s.analyzed;
    this.health = typeof s.health === 'number' ? Math.min(s.health, this.maxHealth() || s.health) : this.maxHealth();
    this.dead = !!s.dead;
    if (s.protectedFor > 0) this.protect(s.protectedFor);
    if (s.consumed) {
      this.consumed = true;
      this.respawnAt = s.respawnIn >= 0 ? this.clock.worldTime + s.respawnIn : -1;
      this.events.consumed?.();
    }
  }
}
