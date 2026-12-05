// Creatures eating fruit. A wild creature heads for the nearest fruit it can reach - fruit on the
// ground, or a ripe fruit on a branch whose tip is low enough (hares reach Fruit.HareReachHeight above
// the ground, glowmoths any height) - and eats it: it heals and gains trust (NormalTrust / SpiritTrust;
// enough trust = friendly). A spirit fruit also makes it SpiritFruit.StealLevels levels stronger.
// Friendly creatures leave the tree's fruit alone; they eat what you give them (creature card).
// Hooked into the creature AI as a task (world/creature.ts CreatureWorld.food).
import type { EssenceTuning } from '../../data/essenceTypes';
import type { CreatureBonds } from '../creatureBond';
import type { Interactable } from '../interactable';
import { isSpirit } from '../growth/spiritFruit';
import { FRUIT_RIPE, type Limb } from '../growth/limb';
import type { FruitStore, GroundFruit } from './fruitStore';

export type FruitSource = { kind: 'ground'; fruit: GroundFruit } | { kind: 'branch'; limb: Limb };

export interface FeedingHost {
  bonds: CreatureBonds;
  /** All roots and branches (branch fruit). */
  limbs(): Limb[];
  ground(x: number, z: number): number;
  message(text: string): void;
  /** A creature just became friendly by eating. */
  befriended(it: Interactable): void;
  /** Lure radius for ripe branch fruit (normal / spirit). */
  branchLure: { normal: number; spirit: number };
}

/** A task the creature AI walks to and runs (same shape as world/creature.ts CreatureTask). */
export interface FoodTask {
  x: number;
  z: number;
  reach: number;
  act(dt: number, x: number, z: number): boolean;
}

const name = (it: Interactable) => it.definition?.DisplayName ?? 'creature';
const levelText = (it: Interactable) => (it.getLevel() > 0 ? ` Lv ${it.getLevel()}` : '');

/** Is this ripe branch fruit (normal or spirit) there to eat? */
export function branchFruitRipe(l: Limb): boolean {
  return l.kind === 'branch' && !l.sealed && !l.withered && (l.type === 'fruit' || l.type === 'spirit') && l.fruit >= FRUIT_RIPE;
}

export class FruitFeeding {
  constructor(
    private t: EssenceTuning,
    private store: FruitStore,
    private h: FeedingHost,
  ) {}

  /** Can this creature reach a fruit hanging at height y above (x, z)? */
  canReach(it: Interactable, x: number, y: number, z: number): boolean {
    if (it.id === 'animal_glowmoth') return true;
    return y - this.h.ground(x, z) <= this.t.Fruit.HareReachHeight;
  }

  /** The nearest fruit this wild creature can reach and would come for, or null. */
  target(it: Interactable, x: number, z: number): FruitSource | null {
    if (!it.isCreatureForm() || !it.isAvailable() || this.h.bonds.isFriendly(it)) return null;
    let best: FruitSource | null = null;
    let bestD = Infinity;
    const f = this.t.Fruit;
    for (const g of this.store.ground) {
      if (!g.landed) continue;
      const d = Math.hypot(g.x - x, g.z - z);
      if (d <= f.GroundLureRadius && d < bestD) {
        bestD = d;
        best = { kind: 'ground', fruit: g };
      }
    }
    for (const l of this.h.limbs()) {
      if (!branchFruitRipe(l)) continue;
      const tip = l.tip();
      if (!this.canReach(it, tip.x, tip.y, tip.z)) continue;
      const d = Math.hypot(tip.x - x, tip.z - z);
      const lure = isSpirit(l) ? this.h.branchLure.spirit : this.h.branchLure.normal;
      if (d <= lure && d < bestD) {
        bestD = d;
        best = { kind: 'branch', limb: l };
      }
    }
    return best;
  }

  /** Step 6b: the nearest fruit within `reach` m that this creature (wild or friendly) can reach, or null. */
  nearestFor(it: Interactable, x: number, z: number, reach: number): FruitSource | null {
    let best: FruitSource | null = null;
    let bestD = reach;
    for (const g of this.store.ground) {
      const d = Math.hypot(g.x - x, g.z - z);
      if (g.landed && d <= bestD) {
        bestD = d;
        best = { kind: 'ground', fruit: g };
      }
    }
    for (const l of this.h.limbs()) {
      if (!branchFruitRipe(l)) continue;
      const tip = l.tip();
      const d = Math.hypot(tip.x - x, tip.z - z);
      if (d <= bestD && this.canReach(it, tip.x, tip.y, tip.z)) {
        bestD = d;
        best = { kind: 'branch', limb: l };
      }
    }
    return best;
  }

  /** Creature AI hook: walk to the fruit, then eat it. */
  task(it: Interactable, x: number, z: number): FoodTask | null {
    const src = this.target(it, x, z);
    if (!src) return null;
    const p = src.kind === 'ground' ? { x: src.fruit.x, z: src.fruit.z } : { x: src.limb.tip().x, z: src.limb.tip().z };
    return {
      x: p.x,
      z: p.z,
      reach: this.t.Fruit.EatDistance,
      act: () => {
        if (this.stillThere(src)) this.eat(it, src);
        return false; // one bite, then on to whatever is next
      },
    };
  }

  private stillThere(src: FruitSource): boolean {
    return src.kind === 'ground' ? this.store.ground.includes(src.fruit) : branchFruitRipe(src.limb);
  }

  /** A wild creature eats a fruit from the ground or a branch. */
  eat(it: Interactable, src: FruitSource): void {
    let spirit: boolean;
    let where: string;
    if (src.kind === 'ground') {
      spirit = src.fruit.spirit;
      this.store.remove(src.fruit);
      where = spirit ? 'the spirit fruit on the ground' : 'the fallen fruit';
    } else {
      const l = src.limb;
      spirit = isSpirit(l);
      l.fruit = 0;
      if (l.type === 'fruit') l.spirit = false;
      l.changed();
      where = `the ${spirit ? 'spirit ' : ''}fruit on ${l.name}`;
    }
    const r = this.feed(it, spirit);
    this.h.message(`A ${name(it)}${r.before} ate ${where}${r.text}`);
  }

  /** The tree gives a fruit from its stock (creature card). '' when it worked, otherwise why not. */
  give(it: Interactable, spirit: boolean): string {
    if (!it.isCreatureForm() || !it.isAvailable()) return 'Only living creatures';
    if (!this.store.takeFromStock(spirit)) return spirit ? 'No spirit fruit in the stock' : 'No fruit in the stock';
    const r = this.feed(it, spirit);
    this.h.message(`The ${name(it)}${r.before} eats your ${spirit ? 'spirit ' : ''}fruit${r.text}`);
    return '';
  }

  /** Heal, trust and (spirit) levels; returns text for the message. */
  private feed(it: Interactable, spirit: boolean): { before: string; text: string } {
    const before = levelText(it);
    it.heal();
    const parts: string[] = [];
    if (spirit) {
      const lv = it.getLevel() + this.t.SpiritFruit.StealLevels;
      it.setLevel(lv);
      it.heal();
      parts.push(`Lv ${lv}`);
    }
    const bonds = this.h.bonds;
    if (!bonds.isFriendly(it)) {
      const became = bonds.addTrust(it, spirit ? this.t.Fruit.SpiritTrust : this.t.Fruit.NormalTrust);
      parts.push(became ? 'it trusts you now · Friendly' : bonds.trustBlock(it) || `trust ${bonds.get(it).trust}/${bonds.trustNeeded(it)}`);
      if (became) this.h.befriended(it);
    } else parts.push('healed');
    return { before, text: ` · ${parts.join(' · ')}` };
  }
}
