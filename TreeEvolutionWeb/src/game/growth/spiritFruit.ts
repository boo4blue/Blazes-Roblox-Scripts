// Spirit fruit. Pouring Life Essence into a Fruit branch turns the fruit growing there into a spirit
// fruit; a Spirit branch (unlocked at SpiritFruit.UnlockTier) grows one by itself, slowly. Eating a
// ripe one gives a permanent (this life) stat gift plus years of life (lifeEssence.ts). Ripe spirit
// fruit lures creatures from much farther than plain fruit, and a creature that reaches it first eats
// it and jumps StealLevels levels. Befriended creatures leave it alone. World time.
import * as THREE from 'three';
import type { EssenceTuning } from '../../data/essenceTypes';
import type { CreatureBonds } from '../creatureBond';
import type { LifeEssence } from '../lifeEssence';
import { FRUIT_RIPE, type Limb } from './limb';
import type { BranchWorld } from './branchTypes';
import type { LimbActionId, LimbActionResult, LimbActionView } from './limbActions';

export interface SpiritHost {
  essence: LifeEssence;
  bonds: CreatureBonds;
  /** Called after the tree eats a spirit fruit (save, effects). */
  eaten?(): void;
}

/** Does this branch's fruit (growing or ripe) count as a spirit fruit? */
export function isSpirit(l: Limb): boolean {
  return l.kind === 'branch' && (l.type === 'spirit' || (l.type === 'fruit' && l.spirit));
}

export function spiritRipe(l: Limb): boolean {
  return isSpirit(l) && !l.sealed && !l.withered && l.fruit >= FRUIT_RIPE;
}

export class SpiritFruitSystem {
  constructor(
    private world: BranchWorld,
    private t: EssenceTuning,
    private host: SpiritHost,
  ) {}

  private get s() {
    return this.t.SpiritFruit;
  }

  actions(limb: Limb): LimbActionView[] {
    if (limb.kind !== 'branch') return [];
    const dead = limb.withered ? 'Withered - pull it back to heal' : '';
    if (isSpirit(limb)) {
      const ripe = limb.fruit >= FRUIT_RIPE;
      const detail = dead || (ripe ? 'A stat gift + life · eat it before a creature does' : `Spirit fruit ripening ${Math.floor(limb.fruit * 100)}%`);
      return [{ id: 'eat_spirit', label: 'Eat Spirit Fruit', detail, icon: 'Harvest', enabled: ripe && !dead }];
    }
    if (limb.type !== 'fruit') return [];
    const cost = this.s.PourCost;
    const why = dead || (limb.fruit >= FRUIT_RIPE ? 'Pick the ripe fruit first' : !this.host.essence.has(cost) ? `Needs ${cost} Life Essence` : '');
    return [{ id: 'pour_essence', label: 'Pour Essence', detail: why || `This fruit grows into a spirit fruit · ${cost} Essence`, icon: 'Influence', enabled: !why }];
  }

  run(limb: Limb, id: LimbActionId): LimbActionResult {
    const view = this.actions(limb).find((v) => v.id === id);
    if (!view) return { ok: false, message: 'Nothing to do here' };
    if (!view.enabled) return { ok: false, message: view.detail };
    if (id === 'pour_essence') {
      this.host.essence.spend(this.s.PourCost);
      limb.spirit = true;
      limb.changed();
      return { ok: true, message: `Essence soaks into ${limb.name} · its fruit will be a spirit fruit` };
    }
    // eat_spirit
    limb.fruit = 0;
    if (limb.type === 'fruit') limb.spirit = false;
    limb.changed();
    const r = this.host.essence.eatSpiritFruit();
    this.host.eaten?.();
    return { ok: true, message: r.message };
  }

  /** Nearest ripe spirit fruit within the (wide) spirit lure radius, or null. */
  lure(x: number, z: number): THREE.Vector3 | null {
    let best: THREE.Vector3 | null = null;
    let bestD = this.s.LureRadius;
    for (const l of this.world.network.limbs) {
      if (!spiritRipe(l)) continue;
      const tip = l.tip();
      const d = Math.hypot(tip.x - x, tip.z - z);
      if (d <= bestD) {
        bestD = d;
        best = tip;
      }
    }
    return best;
  }

  tick(dt: number): void {
    if (dt <= 0) return;
    const w = this.world;
    for (const l of w.network.limbs) {
      if (l.kind !== 'branch' || l.sealed || l.withered) continue;
      if (l.type === 'spirit' && l.fruit < 1) {
        const before = l.fruit;
        l.fruit = Math.min(1, l.fruit + dt / this.s.SpiritBranchGrowSeconds);
        if (before < FRUIT_RIPE && l.fruit >= FRUIT_RIPE) w.message(`A spirit fruit ripens on ${l.name} - creatures will come for it`);
      }
      if (spiritRipe(l)) this.checkThieves(l);
    }
  }

  /** A creature standing under a ripe spirit fruit eats it and grows stronger. */
  private checkThieves(l: Limb): void {
    const tip = l.tip();
    for (const c of this.world.surfaceCreatures()) {
      const it = c.it;
      if (!it.isCreatureForm() || this.host.bonds.isFriendly(it)) continue;
      if (Math.hypot(c.pos.x - tip.x, c.pos.z - tip.z) > this.s.StealDistance) continue;
      l.fruit = 0;
      if (l.type === 'fruit') l.spirit = false;
      l.changed();
      const before = it.getLevel();
      const lv = Math.min(before + this.s.StealLevels, Math.max(before, this.t.Bond.MaxLevel));
      it.setLevel(lv);
      it.heal();
      this.world.message(`A ${it.definition?.DisplayName ?? 'creature'} ate the spirit fruit on ${l.name}! Lv ${before} → ${lv}`);
      return;
    }
  }
}
