// Seed Nurture (upgrade effect SeedNurture = its level). From level 1 a buried seed that a root brings
// to the trunk goes into the seed stock instead of giving Evolution. A branch can plant one from its
// tip: the seed falls (world time) and, where it lands, grows into a helper tree over GrowDays in-game
// days. Each grown helper adds RegenPerTreePerLevel x level to Mana and Nature Energy regen. Helper
// trees are part of the world: they stay through rebirth (the stock does not). Numbers:
// upgradeTuning.json SeedNurture.
import type { SeedNurtureTuning } from '../data/upgradeTypes';

export interface FallingSeed {
  x: number;
  y: number;
  z: number;
  vy: number;
}

export interface HelperTree {
  id: number;
  x: number;
  z: number;
  /** World seconds since it landed. */
  growth: number;
}

export interface SeedSave {
  stock: number;
  trees: { x: number; z: number; growth: number }[];
}

export interface SeedNurtureHost {
  level(): number;
  ground(x: number, z: number): number;
  trunk(): { x: number; z: number };
  /** World seconds in one in-game day. */
  daySeconds(): number;
  message(text: string): void;
  /** A helper finished growing (regen changed). */
  grown(): void;
}

export class SeedNurture {
  stock = 0;
  falling: FallingSeed[] = [];
  trees: HelperTree[] = [];
  /** Bumped when trees are added / removed / finish growing (visuals rebuild). */
  version = 0;
  private nextId = 1;

  constructor(
    readonly t: SeedNurtureTuning,
    private host: SeedNurtureHost,
  ) {}

  get level(): number {
    return Math.max(0, Math.floor(this.host.level()));
  }

  /** limbActions: a buried seed reached the trunk. True = it went into the stock. */
  keepSeed(): boolean {
    if (this.level <= 0) return false;
    this.stock++;
    return true;
  }

  growSeconds(): number {
    return this.t.GrowDays * this.host.daySeconds();
  }

  isGrown(h: HelperTree): boolean {
    return h.growth >= this.growSeconds();
  }

  /** 0..1 */
  progress(h: HelperTree): number {
    return Math.min(1, h.growth / this.growSeconds());
  }

  grownCount(): number {
    return this.trees.filter((h) => this.isGrown(h)).length;
  }

  /** Extra Mana / Nature Energy regen fraction. */
  regenBonus(): number {
    return this.t.RegenPerTreePerLevel * this.level * this.grownCount();
  }

  /** '' when a seed can be planted from (x, z), otherwise why not. */
  plantBlock(x: number, z: number): string {
    if (this.level <= 0) return 'Needs Seed Nurture';
    if (this.stock <= 0) return 'No seeds - bring buried seeds to the trunk';
    if (this.trees.length + this.falling.length >= this.t.MaxTrees) return `At most ${this.t.MaxTrees} helper trees`;
    const c = this.host.trunk();
    const near = (px: number, pz: number) => Math.hypot(x - px, z - pz) < this.t.MinSpacing;
    if (near(c.x, c.z)) return 'Too close to the trunk';
    if (this.trees.some((h) => near(h.x, h.z)) || this.falling.some((f) => near(f.x, f.z))) return 'Too close to another helper tree';
    return '';
  }

  /** Drops a seed from (x, y, z); false (and nothing spent) when it cannot be planted there. */
  plant(x: number, y: number, z: number): boolean {
    if (this.plantBlock(x, z)) return false;
    this.stock--;
    this.falling.push({ x, y, z, vy: 0 });
    return true;
  }

  tick(dt: number): void {
    if (dt <= 0) return;
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      f.vy -= this.t.FallGravity * dt;
      f.y += f.vy * dt;
      const g = this.host.ground(f.x, f.z);
      if (f.y > g) continue;
      this.falling.splice(i, 1);
      this.trees.push({ id: this.nextId++, x: f.x, z: f.z, growth: 0 });
      this.version++;
      this.host.message(`The seed takes root - a helper tree in ${this.t.GrowDays} days`);
    }
    const grow = this.growSeconds();
    for (const h of this.trees) {
      const was = h.growth >= grow;
      h.growth += dt;
      if (!was && h.growth >= grow) {
        this.version++;
        this.host.message('A helper tree is grown - your regen rises');
        this.host.grown();
      }
    }
  }

  stockText(): string {
    const growing = this.trees.length - this.grownCount();
    return `${this.stock} seed${this.stock === 1 ? '' : 's'} · ${this.grownCount()} helper tree${this.grownCount() === 1 ? '' : 's'}${growing ? ` (+${growing} growing)` : ''}`;
  }

  toSave(): SeedSave {
    // A seed still falling is saved as a tree where it will land.
    const trees = [...this.trees.map((h) => ({ x: h.x, z: h.z, growth: h.growth })), ...this.falling.map((f) => ({ x: f.x, z: f.z, growth: 0 }))];
    return { stock: this.stock, trees };
  }

  restore(s: SeedSave | undefined): void {
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
    this.stock = Math.max(0, Math.floor(num(s?.stock)));
    this.falling = [];
    this.trees = [];
    for (const h of s?.trees ?? []) if (h) this.trees.push({ id: this.nextId++, x: num(h.x), z: num(h.z), growth: Math.max(0, num(h.growth)) });
    this.version++;
  }
}
