// The human character's body and basic play: level, XP, health, moving (on its own to a goal, or by the player's
// stick), its basic skills (Strike, Throw Stone, Gather) and creatures it hit striking back. Pure game logic:
// when and how a villager comes is humanArrival.ts; the 3D body world/humanBody.ts; the card ui/humanCard.ts.
// Permadeath: at 0 health `onDeath` fires once and the body is gone (the legacy choice is a later phase).
// World time throughout.
import type { HumanSkillDef, HumanSkillId, HumanTuning } from '../../data/humanTypes';
import type { CreatureLevelDef } from '../../data/types';
import type { Interactable } from '../interactable';
import { addLevels } from '../spiritXp';

export interface HumanStats {
  maxHealth: number;
  attack: number;
  defense: number; // fraction of damage ignored
  speed: number; // m per world second
}

export function humanStats(t: HumanTuning, level: number): HumanStats {
  const L = t.Level;
  const steps = Math.max(0, level - 1);
  return {
    maxHealth: L.HealthBase + L.HealthPerLevel * steps,
    attack: L.AttackBase + L.AttackPerLevel * steps,
    defense: Math.min(Math.max(L.DefenseBase + L.DefensePerLevel * steps, 0), L.MaxDefense),
    speed: L.SpeedBase + L.SpeedPerLevel * steps,
  };
}

export interface HumanApi {
  now(): number;
  /** m around the origin the human stays within; 0 = no limit (the world map clamps on its own). */
  worldRadius(): number;
  /** × walking speed (the world map makes the player's human fast); missing = 1. */
  speedScale?(): number;
  byIndex(i: number): Interactable | undefined;
  /** Living creatures that can be targeted. */
  creatures(): Interactable[];
  where(it: Interactable): { x: number; y: number; z: number } | null;
  /** A creature that would fight it (not a friend of the tree, not at peace). */
  isFoe(it: Interactable): boolean;
  /** Damage a creature deals the human per strike, and its strike interval (world s). */
  strikeAgainst(it: Interactable): { damage: number; interval: number };
  /** XP per kill of a creature of `level` (before multipliers). */
  killXp(level: number): number;
  /** Rewards the tree for the kill (Evolution, quests); returns the toast text. */
  rewardKill(prey: { name: string; kind: string; level: number; def: CreatureLevelDef | undefined }, by: string): string;
  /** Gathers up to `amount` from the nearest gatherable within `reach` of (x, z) into the tree; '' = nothing there. */
  gather(x: number, z: number, reach: number, amount: number): string;
  notify(text: string): void;
  fx?(kind: 'strike' | 'throw' | 'gather' | 'hurt' | 'death', x: number, z: number, to?: { x: number; z: number }): void;
}

export interface HumanSave {
  name: string;
  level: number;
  xp: number;
  health: number;
  x: number;
  z: number;
  heading: number;
}

interface Angry {
  until: number;
  nextStrike: number;
}

export class HumanCharacter {
  /** A villager body exists in the world (walking in, waiting or following). */
  present = false;
  name = '';
  level: number;
  xp = 0;
  health: number;
  x = 0;
  z = 0;
  heading = 0; // radians, direction (cos, sin) in x / z
  /** True while the player steers it. */
  controlled = false;
  /** Where it walks on its own (null = stay). */
  goal: { x: number; z: number } | null = null;
  /** Speed on its own, m/s (null = its stat speed). The arrival walk is slower. */
  goalSpeed: number | null = null;
  private moveX = 0;
  private moveZ = 0;
  private lastHurt = -Infinity;
  private ready = new Map<HumanSkillId, number>();
  private angry = new Map<number, Angry>();
  /** Fires once at 0 health (permadeath). */
  onDeath: () => void = () => {};
  /** Level ups and other save-worthy changes. */
  onChange: () => void = () => {};

  constructor(
    readonly t: HumanTuning,
    private api: HumanApi,
  ) {
    this.level = t.Level.Start;
    this.health = this.maxHealth();
  }

  stats(): HumanStats {
    return humanStats(this.t, this.level);
  }

  maxHealth(): number {
    return this.stats().maxHealth;
  }

  /** A new villager at (x, z), level Start, full health. */
  appear(name: string, x: number, z: number): void {
    this.present = true;
    this.name = name;
    this.level = this.t.Level.Start;
    this.xp = 0;
    this.health = this.maxHealth();
    this.x = x;
    this.z = z;
    this.heading = Math.atan2(-z, -x);
    this.goal = null;
    this.goalSpeed = null;
    this.controlled = false;
    this.ready.clear();
    this.angry.clear();
    this.lastHurt = -Infinity;
  }

  position(): { x: number; z: number } | null {
    return this.present ? { x: this.x, z: this.z } : null;
  }

  setMove(x: number, z: number): void {
    this.moveX = Number.isFinite(x) ? x : 0;
    this.moveZ = Number.isFinite(z) ? z : 0;
  }

  addXp(amount: number): void {
    if (!(amount > 0)) return;
    const r = addLevels(this.t.Level.XpPerLevel, this.level, this.xp, amount);
    const before = this.maxHealth();
    this.level = r.level;
    this.xp = r.xp;
    if (r.gained > 0) {
      this.health += this.maxHealth() - before;
      this.api.notify(`${this.name} reached Lv ${this.level}`);
      this.onChange();
    }
  }

  // ---------- skills

  skill(id: HumanSkillId): HumanSkillDef {
    return this.t.Skills.find((s) => s.Id === id)!;
  }

  /** World s until a skill is ready (0 = ready). */
  cooldown(id: HumanSkillId): number {
    return Math.max(0, (this.ready.get(id) ?? 0) - this.api.now());
  }

  damageOf(id: HumanSkillId): number {
    return this.stats().attack * this.skill(id).DamageScale;
  }

  /** The nearest foe within `range` m (null = none). */
  nearestFoe(range: number): Interactable | null {
    let best: Interactable | null = null;
    let bestD = range;
    for (const c of this.api.creatures()) {
      if (!this.api.isFoe(c)) continue;
      const p = this.api.where(c);
      if (!p) continue;
      const d = Math.hypot(p.x - this.x, p.z - this.z);
      if (d <= bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  /** Why a skill cannot be used now ('' = it can). */
  skillBlock(id: HumanSkillId, target: Interactable | null = null): string {
    if (!this.present) return 'No villager';
    const cd = this.cooldown(id);
    if (cd > 0) return `Ready in ${cd.toFixed(1)} s`;
    const s = this.skill(id);
    if (id === 'gather') return '';
    const tg = target ?? this.nearestFoe(s.Range);
    if (!tg) return `No enemy within ${s.Range} m`;
    const p = this.api.where(tg);
    if (!p || Math.hypot(p.x - this.x, p.z - this.z) > s.Range) return `Out of range (${s.Range} m)`;
    return '';
  }

  /** One line for the skill button. */
  skillDetail(id: HumanSkillId): string {
    const s = this.skill(id);
    if (id === 'gather') return `+${this.t.Gather.Amount} within ${s.Range} m · ${s.CooldownSeconds} s`;
    return `${this.damageOf(id).toFixed(1)} damage · ${s.Range} m · ${s.CooldownSeconds} s`;
  }

  /** Uses a skill; returns '' on success or why not. */
  useSkill(id: HumanSkillId, target: Interactable | null = null): string {
    const block = this.skillBlock(id, target);
    if (block) return block;
    const s = this.skill(id);
    this.ready.set(id, this.api.now() + s.CooldownSeconds);
    if (id === 'gather') {
      const text = this.api.gather(this.x, this.z, s.Range, this.t.Gather.Amount);
      if (!text) {
        this.ready.delete(id);
        return `Nothing to gather within ${s.Range} m`;
      }
      this.api.fx?.('gather', this.x, this.z);
      this.addXp(this.t.Gather.Xp);
      this.api.notify(text);
      return '';
    }
    const tg = target ?? this.nearestFoe(s.Range)!;
    const p = this.api.where(tg)!;
    this.heading = Math.atan2(p.z - this.z, p.x - this.x);
    this.api.fx?.(id === 'strike' ? 'strike' : 'throw', this.x, this.z, { x: p.x, z: p.z });
    this.hit(tg, this.damageOf(id));
    return '';
  }

  private hit(tg: Interactable, dmg: number): void {
    const prey = { name: tg.definition?.DisplayName ?? tg.id, kind: tg.id, level: tg.getLevel(), def: tg.levelDef() };
    const a = this.angry.get(tg.index);
    this.angry.set(tg.index, { until: this.api.now() + this.t.Retaliate.Seconds, nextStrike: a?.nextStrike ?? 0 });
    const r = tg.applyDamage(dmg, true);
    if (!r.killed) return;
    this.angry.delete(tg.index);
    const text = this.api.rewardKill(prey, this.name);
    this.addXp(this.api.killXp(prey.level) * this.t.Xp.KillMultiplier);
    this.api.notify(text);
  }

  /** Creatures angry at it. */
  attackers(): Interactable[] {
    return [...this.angry.keys()].map((i) => this.api.byIndex(i)).filter((c): c is Interactable => !!c);
  }

  hurt(amount: number): void {
    if (!this.present || !(amount > 0)) return;
    this.health -= amount * (1 - this.stats().defense);
    this.lastHurt = this.api.now();
    this.api.fx?.('hurt', this.x, this.z);
    if (this.health <= 0) {
      this.health = 0;
      this.present = false;
      this.controlled = false;
      this.goal = null;
      this.angry.clear();
      this.api.fx?.('death', this.x, this.z);
      this.onDeath();
    }
  }

  // ---------- world time

  tick(dt: number): void {
    if (!this.present || !(dt > 0)) return;
    this.move(dt);
    const now = this.api.now();
    this.retaliate(now);
    if (!this.present) return;
    if (now - this.lastHurt > this.t.Body.RegenDelaySeconds) this.health = Math.min(this.maxHealth(), this.health + this.t.Body.RegenFractionPerSecond * this.maxHealth() * dt);
  }

  private move(dt: number): void {
    let dx = 0;
    let dz = 0;
    let speed = this.stats().speed * (this.api.speedScale?.() ?? 1);
    if (this.controlled) {
      dx = this.moveX;
      dz = this.moveZ;
    } else if (this.goal) {
      const gx = this.goal.x - this.x;
      const gz = this.goal.z - this.z;
      const d = Math.hypot(gx, gz);
      if (d < this.t.Body.ArriveReach) {
        this.goal = null;
        return;
      }
      dx = gx / d;
      dz = gz / d;
      if (this.goalSpeed !== null) speed = this.goalSpeed;
      speed = Math.min(speed, d / dt); // no overshoot
    }
    const len = Math.hypot(dx, dz);
    if (len < 1e-3) return;
    const step = speed * Math.min(1, len) * dt;
    let nx = this.x + (dx / len) * step;
    let nz = this.z + (dz / len) * step;
    const r = this.api.worldRadius();
    const rr = Math.hypot(nx, nz);
    if (r > 0 && rr > r) {
      nx *= r / rr;
      nz *= r / rr;
    }
    this.x = nx;
    this.z = nz;
    let diff = Math.atan2(dz, dx) - this.heading;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    const maxTurn = ((this.t.Body.TurnRateDeg * Math.PI) / 180) * dt;
    this.heading += Math.max(-maxTurn, Math.min(maxTurn, diff));
  }

  private retaliate(now: number): void {
    for (const [i, a] of this.angry) {
      const c = this.api.byIndex(i);
      if (!c || now > a.until || !this.api.isFoe(c) || !c.isAvailable()) {
        this.angry.delete(i);
        continue;
      }
      const p = this.api.where(c);
      if (!p || Math.hypot(p.x - this.x, p.z - this.z) > this.t.Retaliate.Range || now < a.nextStrike) continue;
      const s = this.api.strikeAgainst(c);
      a.nextStrike = now + s.interval;
      this.hurt(s.damage);
      if (!this.present) return;
    }
  }

  // ---------- save

  toSave(): HumanSave | undefined {
    if (!this.present) return undefined;
    return { name: this.name, level: this.level, xp: this.xp, health: this.health, x: this.x, z: this.z, heading: this.heading };
  }

  restore(s: HumanSave | undefined): void {
    if (!s) return;
    this.present = true;
    this.name = s.name || this.t.Names[0];
    this.level = Math.max(1, Math.floor(s.level) || 1);
    this.xp = Math.max(0, s.xp || 0);
    this.health = Math.min(this.maxHealth(), Math.max(1, s.health || this.maxHealth()));
    this.x = Number.isFinite(s.x) ? s.x : 0;
    this.z = Number.isFinite(s.z) ? s.z : 0;
    this.heading = Number.isFinite(s.heading) ? s.heading : 0;
  }
}
