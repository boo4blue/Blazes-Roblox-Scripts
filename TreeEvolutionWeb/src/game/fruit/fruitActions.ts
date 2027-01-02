// What the tree does with fruit: the fruit card (a ripe fruit on a branch: Eat / Take into the stock /
// Drop; a fruit on the ground: Take / Plant; a Spirit Bloom: its state), dropping a stocked fruit
// from any branch tip, and roots drinking a grown Spirit Bloom (Absorb all / Connect for a trickle).
// Taking or planting ground fruit needs it within root reach of the trunk, like feeding creatures.
import * as THREE from 'three';
import type { EssenceTuning } from '../../data/essenceTypes';
import type { GrowthTuning } from '../../data/growthTypes';
import type { IconName, ResourceAmount } from '../../data/types';
import type { LifeEssence } from '../lifeEssence';
import type { TreeResources } from '../treeResources';
import { isSpirit } from '../growth/spiritFruit';
import type { Limb } from '../growth/limb';
import type { LimbActionId, LimbActionResult, LimbActionView } from '../growth/limbActions';
import { branchFruitRipe } from './fruitFeeding';
import type { Bloom, FruitStore, GroundFruit } from './fruitStore';

export type FruitTarget = { kind: 'branch'; limb: Limb } | { kind: 'ground'; fruit: GroundFruit } | { kind: 'bloom'; bloom: Bloom };

export interface FruitCardAction {
  id: string;
  label: string;
  detail: string;
  icon: IconName;
  enabled: boolean;
}

export interface FruitCardView {
  title: string;
  line: string;
  actions: FruitCardAction[];
  empty: string;
}

export interface FruitActionsHost {
  store: FruitStore;
  essence: LifeEssence;
  resources: TreeResources;
  limbs(): Limb[];
  ground(x: number, z: number): number;
  /** Within root reach of the trunk (taking / planting ground fruit). */
  inRootReach(x: number, z: number): boolean;
  wisp(from: THREE.Vector3, gained: ResourceAmount): void;
  /** The tree ate a spirit fruit: returns the gift message. */
  eatSpirit(): string;
  /** Something changed that should be saved. */
  changed(): void;
}

const FRUIT_HANG = 1.6; // fruit radii below the tip (same as the branch decor)
const BLOOM_ROOT_DEPTH = 0.3; // m: a bloom's roots sit this far below its base
const fmt1 = (v: number) => v.toFixed(1);

export class FruitActions {
  /** Roots drinking from a bloom. */
  private links = new Map<Limb, Bloom>();

  constructor(
    private t: EssenceTuning,
    private g: GrowthTuning,
    private h: FruitActionsHost,
  ) {}

  /** Still there to show a card for. */
  alive(t: FruitTarget): boolean {
    if (t.kind === 'branch') return branchFruitRipe(t.limb) && this.h.limbs().includes(t.limb);
    if (t.kind === 'ground') return this.h.store.ground.includes(t.fruit);
    return this.h.store.blooms.includes(t.bloom);
  }

  /** Where the target is drawn (tap picking, card anchor). */
  position(t: FruitTarget): THREE.Vector3 {
    if (t.kind === 'ground') return new THREE.Vector3(t.fruit.x, t.fruit.y, t.fruit.z);
    if (t.kind === 'bloom') return new THREE.Vector3(t.bloom.x, this.h.ground(t.bloom.x, t.bloom.z) + 0.3, t.bloom.z);
    const tip = t.limb.tip();
    const r = this.h.store.radiusOf(isSpirit(t.limb));
    return new THREE.Vector3(tip.x, tip.y - r * FRUIT_HANG, tip.z);
  }

  card(t: FruitTarget): FruitCardView {
    const store = this.h.store;
    if (t.kind === 'branch') {
      const spirit = isSpirit(t.limb);
      const fr = this.g.BranchTypes.Fruit;
      const eat = spirit ? 'A stat gift + years of life' : `+${fr.FruitNutrients} Nutrients, +${fr.FruitEnergy} Energy`;
      return {
        title: spirit ? 'Spirit Fruit' : 'Fruit',
        line: `Ripe on ${t.limb.name} · ${fmt1(this.heightAboveGround(t))} m up`,
        actions: [
          { id: 'eat', label: 'Eat', detail: eat, icon: 'Harvest', enabled: true },
          { id: 'take', label: 'Take', detail: `Into the fruit stock (${this.stockText()})`, icon: 'Seed', enabled: true },
          { id: 'drop', label: 'Drop', detail: spirit ? 'Falls below - plant it there' : 'Falls below - creatures come for it', icon: 'Plant', enabled: true },
        ],
        empty: '',
      };
    }
    if (t.kind === 'ground') {
      const f = t.fruit;
      const far = this.h.inRootReach(f.x, f.z) ? '' : 'Out of root reach';
      const rot = f.spirit ? 'Never rots' : `Rots in ${fmt1(store.rotDaysLeft(f))} days`;
      const actions: FruitCardAction[] = [{ id: 'take', label: 'Take', detail: far || `Into the fruit stock (${this.stockText()})`, icon: 'Seed', enabled: !far }];
      if (f.spirit) {
        const why = far || store.plantBlock(f);
        actions.push({ id: 'plant', label: 'Plant', detail: why || `A Spirit Bloom in ${this.t.Fruit.BloomGrowDays} days`, icon: 'Plant', enabled: !why });
      }
      return { title: f.spirit ? 'Spirit Fruit' : 'Fallen Fruit', line: `On the ground · ${rot}`, actions, empty: '' };
    }
    const b = t.bloom;
    const line = store.isGrown(b)
      ? `Life Essence ${fmt1(b.essence)} / ${this.t.Fruit.BloomCapacity} · +${this.t.Fruit.BloomEssencePerDay} per day`
      : `Growing · opens in ${fmt1(store.daysLeft(b))} days`;
    return { title: 'Spirit Bloom', line, actions: [], empty: store.isGrown(b) ? 'Grow a root to it to drink its essence' : 'Planted from a spirit fruit' };
  }

  /** Runs a card choice; returns the message. */
  run(t: FruitTarget, id: string): LimbActionResult {
    if (!this.alive(t)) return { ok: false, message: 'It is gone' };
    const view = this.card(t).actions.find((a) => a.id === id);
    if (!view) return { ok: false, message: '' };
    if (!view.enabled) return { ok: false, message: view.detail };
    const store = this.h.store;
    if (t.kind === 'branch') {
      const l = t.limb;
      const spirit = isSpirit(l);
      const at = this.position(t);
      l.fruit = 0;
      if (l.type === 'fruit') l.spirit = false;
      l.changed();
      this.h.changed();
      if (id === 'take') {
        store.add(spirit, 1);
        return { ok: true, message: `${spirit ? 'Spirit fruit' : 'Fruit'} stored · ${this.stockText()}` };
      }
      if (id === 'drop') {
        store.drop(at.x, at.y, at.z, spirit);
        return { ok: true, message: `The ${spirit ? 'spirit ' : ''}fruit falls from ${l.name}` };
      }
      if (spirit) return { ok: true, message: this.h.eatSpirit() };
      return { ok: true, message: this.eatNormal(at) };
    }
    if (t.kind === 'ground') {
      if (id === 'take') store.take(t.fruit);
      else store.plant(t.fruit);
      this.h.changed();
      return { ok: true, message: id === 'take' ? `Taken · ${this.stockText()}` : `Planted · a Spirit Bloom opens in ${this.t.Fruit.BloomGrowDays} days` };
    }
    return { ok: false, message: '' };
  }

  private eatNormal(at: THREE.Vector3): string {
    const fr = this.g.BranchTypes.Fruit;
    const res = this.h.resources;
    const n = res.add('Nutrients', fr.FruitNutrients);
    const e = res.add('NatureEnergy', fr.FruitEnergy);
    if (n > 0) this.h.wisp(at, { Resource: 'Nutrients', Amount: n });
    if (e > 0) this.h.wisp(at, { Resource: 'NatureEnergy', Amount: e });
    return `+${Math.round(n)} Nutrients, +${Math.round(e)} Nature Energy - fruit`;
  }

  private heightAboveGround(t: FruitTarget): number {
    const p = this.position(t);
    return p.y - this.h.ground(p.x, p.z);
  }

  stockText(): string {
    const s = this.h.store.stock;
    return `${s.normal} fruit · ${s.spirit} spirit`;
  }

  // ---------------------------------------------------------------- limb actions (control HUD)
  /** A grown bloom whose roots this root's tip reaches, or null. */
  bloomAt(limb: Limb): Bloom | null {
    if (limb.kind !== 'root' || limb.sealed) return null;
    const tip = limb.tip();
    let best: Bloom | null = null;
    let bestD = this.t.Fruit.BloomRootReach;
    for (const b of this.h.store.blooms) {
      if (!this.h.store.isGrown(b)) continue;
      const d = tip.distanceTo(new THREE.Vector3(b.x, this.h.ground(b.x, b.z) - BLOOM_ROOT_DEPTH, b.z));
      if (d <= bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  actions(limb: Limb): LimbActionView[] {
    const dead = limb.withered ? 'Withered - pull it back to heal' : '';
    const s = this.h.store.stock;
    if (limb.kind === 'branch') {
      if (limb.sealed) return [];
      const out: LimbActionView[] = [];
      if (s.normal > 0) out.push({ id: 'drop_fruit', label: 'Drop Fruit', detail: dead || `From the stock (${s.normal} left)`, icon: 'Plant', enabled: !dead });
      if (s.spirit > 0) out.push({ id: 'drop_spirit', label: 'Drop Spirit Fruit', detail: dead || `From the stock (${s.spirit} left)`, icon: 'Plant', enabled: !dead });
      return out;
    }
    const linked = this.links.get(limb);
    if (linked) return [{ id: 'disconnect_bloom', label: 'Disconnect', detail: `Drinking the Spirit Bloom · ${fmt1(linked.essence)} left`, icon: 'Close', enabled: true }];
    const b = this.bloomAt(limb);
    if (!b) return [];
    const full = this.h.essence.amount >= this.h.essence.capacity - 1e-6 ? 'Life Essence is full' : '';
    const empty = b.essence < 0.05 ? 'The bloom is empty - it refills' : '';
    const busy = limb.connection !== null ? 'Already connected - disconnect first' : '';
    return [
      { id: 'absorb_bloom', label: 'Absorb Bloom', detail: dead || full || empty || `Take its ${fmt1(b.essence)} Life Essence`, icon: 'Absorb', enabled: !dead && !full && !empty },
      { id: 'connect_bloom', label: 'Connect Bloom', detail: dead || busy || `Drink its essence steadily`, icon: 'ConnectRoot', enabled: !dead && !busy },
    ];
  }

  runLimb(limb: Limb, id: LimbActionId): LimbActionResult {
    const view = this.actions(limb).find((v) => v.id === id);
    if (!view) return { ok: false, message: 'Nothing to do here' };
    if (!view.enabled) return { ok: false, message: view.detail };
    const store = this.h.store;
    if (id === 'drop_fruit' || id === 'drop_spirit') {
      const spirit = id === 'drop_spirit';
      store.takeFromStock(spirit);
      const tip = limb.tip();
      store.drop(tip.x, tip.y - store.radiusOf(spirit) * FRUIT_HANG, tip.z, spirit);
      this.h.changed();
      return { ok: true, message: `${limb.name} lets a ${spirit ? 'spirit ' : ''}fruit fall · ${this.stockText()}` };
    }
    if (id === 'disconnect_bloom') {
      this.links.delete(limb);
      return { ok: true, message: `${limb.name} lets go of the Spirit Bloom` };
    }
    const b = this.bloomAt(limb)!;
    if (id === 'connect_bloom') {
      this.links.set(limb, b);
      return { ok: true, message: `${limb.name} drinks from the Spirit Bloom` };
    }
    // Only what fits is taken; the rest stays in the bloom.
    const room = this.h.essence.capacity - this.h.essence.amount;
    const got = this.h.essence.add(store.drain(b, room));
    this.h.changed();
    return { ok: true, message: `+${fmt1(got)} Life Essence - Spirit Bloom` };
  }

  /** World time: connected roots drink. */
  tick(dt: number): void {
    if (dt <= 0 || this.links.size === 0) return;
    const limbs = this.h.limbs();
    for (const [l, b] of [...this.links]) {
      if (!limbs.includes(l) || l.withered || !this.h.store.blooms.includes(b) || this.bloomAt(l) !== b) {
        this.links.delete(l);
        continue;
      }
      const room = this.h.essence.capacity - this.h.essence.amount;
      if (room <= 1e-6 || b.essence <= 1e-6) continue;
      this.h.essence.add(this.h.store.drain(b, Math.min(room, this.t.Fruit.BloomConnectPerSecond * dt)));
    }
  }

  /** Is this root drinking from a bloom (HUD / tests)? */
  linkedBloom(limb: Limb): Bloom | null {
    return this.links.get(limb) ?? null;
  }
}
