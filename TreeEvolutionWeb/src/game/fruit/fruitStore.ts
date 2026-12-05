// Fruit off the branch: the tree's fruit stock (taken fruit), fruit lying on the ground and Spirit
// Blooms. Dropped fruit falls (world time) and lands on the ground; a normal fruit rots after
// Fruit.RotDays in-game days there, a spirit fruit never does. A spirit fruit on the ground can be
// planted: after Fruit.BloomGrowDays it is a Spirit Bloom that slowly fills with Life Essence (roots
// drink it: fruitActions.ts). Who eats fruit is fruitFeeding.ts.
import type { EssenceTuning } from '../../data/essenceTypes';

export interface GroundFruit {
  id: number;
  x: number;
  y: number; // centre height (falls until it rests on the ground)
  z: number;
  vy: number;
  spirit: boolean;
  landed: boolean;
  /** World seconds on the ground (rotting). */
  age: number;
}

export interface Bloom {
  id: number;
  x: number;
  z: number;
  /** World seconds since planted. */
  growth: number;
  essence: number;
}

export interface FruitStock {
  normal: number;
  spirit: number;
}

export interface FruitSave {
  stock: FruitStock;
  ground: { x: number; y: number; z: number; spirit: boolean; landed: boolean; age: number }[];
  blooms: { x: number; z: number; growth: number; essence: number }[];
}

export interface FruitStoreHost {
  ground(x: number, z: number): number;
  /** World seconds in one in-game day (day + night). */
  daySeconds(): number;
  message(text: string): void;
}

export class FruitStore {
  readonly stock: FruitStock = { normal: 0, spirit: 0 };
  ground: GroundFruit[] = [];
  blooms: Bloom[] = [];
  /** Bumped whenever fruit / blooms are added or removed (visuals rebuild). */
  version = 0;
  private nextId = 1;

  constructor(
    private t: EssenceTuning,
    /** Drawn radius of a normal / spirit fruit (m): it rests on the ground with its centre this high. */
    readonly radius: { normal: number; spirit: number },
    private host: FruitStoreHost,
  ) {}

  private get f() {
    return this.t.Fruit;
  }

  radiusOf(spirit: boolean): number {
    return spirit ? this.radius.spirit : this.radius.normal;
  }

  /** A fruit let go at (x, y, z): it falls to the ground. */
  drop(x: number, y: number, z: number, spirit: boolean): GroundFruit {
    const g: GroundFruit = { id: this.nextId++, x, y, z, vy: 0, spirit, landed: false, age: 0 };
    this.ground.push(g);
    this.version++;
    return g;
  }

  remove(g: GroundFruit): void {
    const i = this.ground.indexOf(g);
    if (i < 0) return;
    this.ground.splice(i, 1);
    this.version++;
  }

  /** Ground fruit into the stock. */
  take(g: GroundFruit): void {
    if (!this.ground.includes(g)) return;
    this.remove(g);
    this.add(g.spirit, 1);
  }

  add(spirit: boolean, n: number): void {
    if (spirit) this.stock.spirit += n;
    else this.stock.normal += n;
  }

  /** Takes one from the stock; false when there is none. */
  takeFromStock(spirit: boolean): boolean {
    const k = spirit ? 'spirit' : 'normal';
    if (this.stock[k] <= 0) return false;
    this.stock[k]--;
    return true;
  }

  /** '' when this ground fruit can be planted, otherwise why not. */
  plantBlock(g: GroundFruit): string {
    if (!g.spirit) return 'Only a spirit fruit can be planted';
    if (!g.landed) return 'Let it land first';
    return '';
  }

  plant(g: GroundFruit): Bloom | null {
    if (this.plantBlock(g) || !this.ground.includes(g)) return null;
    this.remove(g);
    const b: Bloom = { id: this.nextId++, x: g.x, z: g.z, growth: 0, essence: 0 };
    this.blooms.push(b);
    this.version++;
    return b;
  }

  growSeconds(): number {
    return this.f.BloomGrowDays * this.host.daySeconds();
  }

  isGrown(b: Bloom): boolean {
    return b.growth >= this.growSeconds();
  }

  /** In-game days until a planted bloom is grown (0 when grown). */
  daysLeft(b: Bloom): number {
    return Math.max(0, this.growSeconds() - b.growth) / this.host.daySeconds();
  }

  /** In-game days until a normal ground fruit rots (Infinity for spirit fruit). */
  rotDaysLeft(g: GroundFruit): number {
    if (g.spirit) return Infinity;
    return Math.max(0, this.f.RotDays * this.host.daySeconds() - g.age) / this.host.daySeconds();
  }

  /** Takes up to n essence out of a bloom; returns what was taken. */
  drain(b: Bloom, n: number): number {
    const got = Math.min(b.essence, Math.max(0, n));
    b.essence -= got;
    return got;
  }

  tick(dt: number): void {
    if (dt <= 0) return;
    const f = this.f;
    const day = this.host.daySeconds();
    for (let i = this.ground.length - 1; i >= 0; i--) {
      const g = this.ground[i];
      const rest = this.host.ground(g.x, g.z) + this.radiusOf(g.spirit);
      if (!g.landed) {
        g.vy -= f.FallGravity * dt;
        g.y += g.vy * dt;
        if (g.y <= rest) {
          g.y = rest;
          g.vy = 0;
          g.landed = true;
        }
        continue;
      }
      g.y = rest;
      g.age += dt;
      if (!g.spirit && g.age >= f.RotDays * day) {
        this.ground.splice(i, 1);
        this.version++;
        this.host.message('A fallen fruit rotted away');
      }
    }
    const grow = this.growSeconds();
    for (const b of this.blooms) {
      const was = b.growth >= grow;
      b.growth += dt;
      if (!was && b.growth >= grow) {
        this.version++;
        this.host.message('A Spirit Bloom opens - grow a root to it to drink its Life Essence');
      }
      // Only the time since it opened fills it.
      const open = Math.min(dt, b.growth - grow);
      if (open > 0) b.essence = Math.min(f.BloomCapacity, b.essence + (f.BloomEssencePerDay * open) / day);
    }
  }

  toSave(): FruitSave {
    return {
      stock: { ...this.stock },
      ground: this.ground.map((g) => ({ x: g.x, y: g.y, z: g.z, spirit: g.spirit, landed: g.landed, age: g.age })),
      blooms: this.blooms.map((b) => ({ x: b.x, z: b.z, growth: b.growth, essence: b.essence })),
    };
  }

  restore(s: FruitSave | undefined): void {
    const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
    this.stock.normal = Math.max(0, Math.floor(num(s?.stock?.normal)));
    this.stock.spirit = Math.max(0, Math.floor(num(s?.stock?.spirit)));
    this.ground = [];
    this.blooms = [];
    for (const g of s?.ground ?? []) {
      if (!g) continue;
      this.ground.push({ id: this.nextId++, x: num(g.x), y: num(g.y), z: num(g.z), vy: 0, spirit: !!g.spirit, landed: !!g.landed, age: Math.max(0, num(g.age)) });
    }
    for (const b of s?.blooms ?? []) {
      if (!b) continue;
      this.blooms.push({ id: this.nextId++, x: num(b.x), z: num(b.z), growth: Math.max(0, num(b.growth)), essence: Math.min(this.f.BloomCapacity, Math.max(0, num(b.essence))) });
    }
    this.version++;
  }
}
