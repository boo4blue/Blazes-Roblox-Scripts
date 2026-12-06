// Branch specialisations and leaves. Thorn (unlocked by Thorned Roots Lv 1): strike creatures near
// the tip, plant a thorn barrier that hurts hares. Fruit: a fruit ripens at the tip, lures hares
// and moths, and can be picked. Mana: soaks up Mana from motes near the tip and can boost a root's
// growth. Sensory: reports creatures coming within range. Spirit (Tier 1): grows a spirit fruit
// (spiritFruit.ts). Every branch grows leaves that add Nature Energy regeneration. World time.
import { paralysis } from '../paralysis';
import * as THREE from 'three';
import type { IconName } from '../../data/types';
import { executeAction } from '../actionExecutor';
import { formatPoints, killPoints } from '../creatureStats';
import { questBus } from '../questEvents';
import type { Interactable } from '../interactable';
import { FRUIT_RIPE, type BranchType, type Limb } from './limb';
import { isSpirit, type SpiritFruitSystem } from './spiritFruit';
import { ESSENCE } from '../../data/essenceTypes';
import type { LimbActionId, LimbActionResult, LimbActionView, LimbWorld } from './limbActions';

export interface Barrier {
  pos: THREE.Vector3;
  expires: number; // world time
}

export interface BranchWorld extends LimbWorld {
  /** Living surface creatures (hares / moths) and where they are. */
  surfaceCreatures(): { it: Interactable; pos: THREE.Vector3 }[];
  /** Magic motes + available ley motes within r of p. */
  motesNear(p: THREE.Vector3, r: number): number;
  /** Root that receives a Mana-branch boost (the last controlled root). */
  boostTarget(): Limb | null;
  ground(x: number, z: number): number;
}

export interface SensedCreature {
  it: Interactable;
  pos: THREE.Vector3;
  dist: number;
}

export const BRANCH_TYPE_LABEL: Record<BranchType, string> = { none: 'Plain', thorn: 'Thorn', fruit: 'Fruit', mana: 'Mana', sensory: 'Sensory', spirit: 'Spirit' };
export const BRANCH_TYPE_ICON: Record<BranchType, IconName> = { none: 'Plant', thorn: 'Attack', fruit: 'Seed', mana: 'Mana', sensory: 'Inspect', spirit: 'Crystal' };
export const SELECTABLE_TYPES: BranchType[] = ['thorn', 'fruit', 'mana', 'sensory', 'spirit'];

const SENSE_INTERVAL = 0.25;
const RIPE = FRUIT_RIPE;

export function leafCount(limb: Limb, leafSpacing: number): number {
  if (limb.kind !== 'branch' || limb.withered) return 0;
  return Math.floor(limb.length / leafSpacing);
}

/** '' when the type can be chosen, otherwise why not. */
export function typeLockReason(type: BranchType, world: BranchWorld): string {
  if (type === 'spirit') {
    const tier = ESSENCE.SpiritFruit.UnlockTier;
    return (world.tree().tier ?? 0) >= tier ? '' : `Needs Tier ${tier}`;
  }
  if (type !== 'thorn') return '';
  const id = world.growth.BranchTypes.Thorn.UnlockUpgrade;
  if (world.tree().upgrades.level(id) >= 1) return '';
  const def = world.tree().upgrades.defs.find((u) => u.Id === id);
  return `Needs ${def?.DisplayName ?? id} Lv 1`;
}

export function setBranchType(limb: Limb, type: BranchType, world: BranchWorld): LimbActionResult {
  if (limb.kind !== 'branch') return { ok: false, message: 'Only branches specialise' };
  const lock = typeLockReason(type, world);
  if (lock) return { ok: false, message: lock };
  if (limb.type === type) return { ok: true, message: `${limb.name} is already a ${BRANCH_TYPE_LABEL[type]} branch` };
  limb.type = type;
  limb.fruit = 0;
  limb.spirit = false;
  limb.changed();
  return { ok: true, message: `${limb.name} becomes a ${BRANCH_TYPE_LABEL[type]} branch` };
}

export class BranchTypeSystem {
  readonly barriers: Barrier[] = [];
  /** Creatures currently within range of a Sensory branch (for on-screen markers). */
  sensed: SensedCreature[] = [];
  private noticedAt = new Map<number, number>(); // interactable index -> world time of last notice
  private inRange = new Set<number>();
  private senseTimer = 0;
  private barrierDamage = new Map<number, number>();
  /** Spirit fruit (set once Life Essence exists, app.ts). */
  spirit: SpiritFruitSystem | null = null;

  constructor(private world: BranchWorld) {}

  private get bt() {
    return this.world.growth.BranchTypes;
  }

  private nearestCreature(p: THREE.Vector3, range: number): { it: Interactable; pos: THREE.Vector3; dist: number } | null {
    let best: { it: Interactable; pos: THREE.Vector3; dist: number } | null = null;
    for (const c of this.world.surfaceCreatures()) {
      const d = c.pos.distanceTo(p);
      if (d <= range && (!best || d < best.dist)) best = { ...c, dist: d };
    }
    return best;
  }

  actions(limb: Limb): LimbActionView[] {
    const w = this.world;
    const res = w.tree().resources;
    const dead = limb.withered ? 'Withered - pull it back to heal' : '';
    const views: LimbActionView[] = [];
    switch (limb.type) {
      case 'thorn': {
        const atk = w.data.findAction('attack');
        const cost = atk?.Cost?.find((c) => c.Resource === 'NatureEnergy')?.Amount ?? 0;
        const target = this.nearestCreature(limb.tip(), this.bt.Thorn.StrikeRange);
        if (target) {
          const name = target.it.definition?.DisplayName ?? '';
          const lack = res.get('NatureEnergy') < cost ? `Needs ${cost} Nature Energy` : '';
          views.push({ id: 'strike', label: `Strike ${name}`, detail: dead || lack || `Thorns lash it · ${cost} Energy`, icon: 'Attack', enabled: !dead && !lack });
        }
        const lack = res.get('NatureEnergy') < this.bt.Thorn.BarrierEnergy ? `Needs ${this.bt.Thorn.BarrierEnergy} Nature Energy` : '';
        views.push({ id: 'barrier', label: 'Thorn Barrier', detail: dead || lack || `Hurts hares for ${this.bt.Thorn.BarrierSeconds} s · ${this.bt.Thorn.BarrierEnergy} Energy`, icon: 'Protect', enabled: !dead && !lack });
        break;
      }
      case 'spirit':
        views.push(...(this.spirit?.actions(limb) ?? []));
        break;
      case 'fruit': {
        if (isSpirit(limb)) {
          views.push(...(this.spirit?.actions(limb) ?? []));
          break;
        }
        const ripe = limb.fruit >= RIPE;
        views.push({ id: 'pick_fruit', label: 'Pick Fruit', detail: ripe ? `+${this.bt.Fruit.FruitNutrients} Nutrients, +${this.bt.Fruit.FruitEnergy} Energy` : `Ripening ${Math.floor(limb.fruit * 100)}%`, icon: 'Harvest', enabled: ripe && !dead });
        views.push(...(this.spirit?.actions(limb) ?? []));
        break;
      }
      case 'mana': {
        const target = w.boostTarget();
        const cost = this.bt.Mana.TransferManaCost;
        const why = dead || (!target ? 'No root to send it to' : res.get('Mana') < cost ? `Needs ${cost} Mana` : '');
        views.push({ id: 'send_mana', label: 'Send Mana', detail: why || `${target!.name} grows x${this.bt.Mana.TransferSpeedFactor} faster for ${this.bt.Mana.TransferBoostSeconds} s · ${cost} Mana`, icon: 'Mana', enabled: !why });
        break;
      }
      default:
        break;
    }
    return views;
  }

  run(limb: Limb, id: LimbActionId): LimbActionResult {
    if ((id === 'pour_essence' || id === 'eat_spirit') && this.spirit) return this.spirit.run(limb, id);
    const view = this.actions(limb).find((v) => v.id === id);
    if (!view) return { ok: false, message: 'Nothing in reach' };
    if (!view.enabled) return { ok: false, message: view.detail };
    const w = this.world;
    const res = w.tree().resources;
    switch (id) {
      case 'strike': {
        const target = this.nearestCreature(limb.tip(), this.bt.Thorn.StrikeRange)!;
        const out = executeAction(w.data, 'attack', target.it, w.tree());
        const para = out.succeeded ? paralysis.afterHit(target.it, w.network.mods.paralyse, !target.it.isCreatureForm()) : '';
        return { ok: out.succeeded, message: out.message.replace('Your roots lash', 'Your thorns lash') + para };
      }
      case 'barrier': {
        if (!res.spend([{ Resource: 'NatureEnergy', Amount: this.bt.Thorn.BarrierEnergy }])) return { ok: false, message: `Needs ${this.bt.Thorn.BarrierEnergy} Nature Energy` };
        const tip = limb.tip();
        this.barriers.push({ pos: new THREE.Vector3(tip.x, w.ground(tip.x, tip.z), tip.z), expires: w.worldTime() + this.bt.Thorn.BarrierSeconds });
        return { ok: true, message: `A thorn barrier springs up (${this.bt.Thorn.BarrierSeconds} s)` };
      }
      case 'pick_fruit': {
        limb.fruit = 0;
        limb.changed();
        const tip = limb.tip();
        const n = res.add('Nutrients', this.bt.Fruit.FruitNutrients);
        const e = res.add('NatureEnergy', this.bt.Fruit.FruitEnergy);
        if (n > 0) w.wisp(tip, { Resource: 'Nutrients', Amount: n });
        if (e > 0) w.wisp(tip, { Resource: 'NatureEnergy', Amount: e });
        return { ok: true, message: `+${Math.round(n)} Nutrients, +${Math.round(e)} Nature Energy - fruit` };
      }
      case 'send_mana': {
        const target = w.boostTarget()!;
        if (!res.spend([{ Resource: 'Mana', Amount: this.bt.Mana.TransferManaCost }])) return { ok: false, message: `Needs ${this.bt.Mana.TransferManaCost} Mana` };
        target.boostSeconds = this.bt.Mana.TransferBoostSeconds;
        return { ok: true, message: `Mana flows to ${target.name}: x${this.bt.Mana.TransferSpeedFactor} growth for ${this.bt.Mana.TransferBoostSeconds} s` };
      }
      default:
        return { ok: false, message: '' };
    }
  }

  /** Ripe fruit within lure range of (x, z): hares hop toward it, moths circle it. */
  lure(x: number, z: number): THREE.Vector3 | null {
    const spirit = this.spirit?.lure(x, z); // spirit fruit draws creatures first, from much farther
    if (spirit) return spirit;
    let best: THREE.Vector3 | null = null;
    let bestD = this.bt.Fruit.LureRadius;
    for (const l of this.world.network.limbs) {
      if (l.kind !== 'branch' || l.type !== 'fruit' || l.fruit < RIPE || l.sealed) continue;
      const tip = l.tip();
      const d = Math.hypot(tip.x - x, tip.z - z);
      if (d <= bestD) {
        bestD = d;
        best = tip;
      }
    }
    return best;
  }

  /** Total leaves on all branches (each adds Nature Energy regeneration). */
  totalLeaves(): number {
    const spacing = this.world.growth.Branches.LeafSpacing / (1 + this.world.network.mods.leafDensity);
    return this.world.network.limbs.reduce((s, l) => s + leafCount(l, spacing), 0);
  }

  leafRegenPerSecond(): number {
    const up = this.world.tree().upgrades.bonus('EnergyRegen');
    return this.totalLeaves() * this.world.growth.Branches.LeafRegenPerLeaf * (1 + up);
  }

  tick(dt: number): void {
    const w = this.world;
    if (dt <= 0) return;
    const now = w.worldTime();
    w.tree().resources.setExtraRegen('NatureEnergy', this.leafRegenPerSecond());
    let senseNow = false;
    this.senseTimer -= dt;
    if (this.senseTimer <= 0) {
      this.senseTimer = SENSE_INTERVAL;
      senseNow = true;
      this.sensed = [];
    }
    const seen = new Set<number>();
    for (const l of w.network.limbs) {
      if (l.kind !== 'branch' || l.withered) continue;
      const tip = l.tip();
      if (l.type === 'fruit' && !l.sealed && l.fruit < 1) {
        const before = l.fruit;
        l.fruit = Math.min(1, l.fruit + (dt * (1 + (w.tree().perk?.('FruitGrowth') ?? 0))) / this.bt.Fruit.GrowSeconds);
        if (before < RIPE && l.fruit >= RIPE) w.message(l.spirit ? `A spirit fruit ripens on ${l.name} - creatures will come for it` : `A fruit ripens on ${l.name}`);
      }
      if (l.type === 'mana') {
        const motes = w.motesNear(tip, this.bt.Mana.MoteRadius);
        w.tree().resources.trickle('Mana', (this.bt.Mana.BaseManaPerSecond + this.bt.Mana.ManaPerMote * motes) * dt);
      }
      if (l.type === 'sensory' && senseNow) {
        for (const c of w.surfaceCreatures()) {
          const d = c.pos.distanceTo(tip);
          if (d > this.bt.Sensory.Range * (1 + (w.tree().perk?.('SenseRange') ?? 0)) || seen.has(c.it.index)) continue;
          seen.add(c.it.index);
          this.sensed.push({ it: c.it, pos: c.pos, dist: d });
          const last = this.noticedAt.get(c.it.index) ?? -Infinity;
          if (!this.inRange.has(c.it.index) && now - last >= this.bt.Sensory.NoticeCooldownSeconds) {
            this.noticedAt.set(c.it.index, now);
            const lv = c.it.getLevel();
            w.message(`${c.it.definition?.DisplayName ?? 'Creature'}${lv > 0 ? ` Lv ${lv}` : ''} approaching · ${d.toFixed(0)} m from ${l.name}`);
          }
        }
      }
    }
    if (senseNow) this.inRange = seen;
    this.spirit?.tick(dt);
    this.tickBarriers(dt, now);
  }

  private tickBarriers(dt: number, now: number): void {
    const w = this.world;
    for (let i = this.barriers.length - 1; i >= 0; i--) if (this.barriers[i].expires <= now) this.barriers.splice(i, 1);
    if (this.barriers.length === 0) return;
    const th = this.bt.Thorn;
    for (const c of w.surfaceCreatures()) {
      if (c.it.id !== 'animal_hare') continue;
      if (!this.barriers.some((b) => Math.hypot(b.pos.x - c.pos.x, b.pos.z - c.pos.z) <= th.BarrierRadius)) continue;
      // Damage is applied in small steps so defense still matters but the hare reacts at once.
      const acc = (this.barrierDamage.get(c.it.index) ?? 0) + th.BarrierDamagePerSecond * dt;
      if (acc < 0.1) {
        this.barrierDamage.set(c.it.index, acc);
        continue;
      }
      this.barrierDamage.set(c.it.index, 0);
      const level = c.it.getLevel();
      const def = c.it.levelDef();
      const kind = c.it.id;
      const hit = c.it.applyDamage(acc);
      if (hit.killed) {
        questBus.emit({ type: 'kill', target: kind, by: 'tree', level });
        const pts = def ? killPoints(def, level) : 0;
        if (pts > 0) w.tree().evolution.add(pts, 'kill');
        w.message(`The thorn barrier killed a ${c.it.definition?.DisplayName ?? 'creature'}${level > 0 ? ` Lv ${level}` : ''}${pts > 0 ? ` · Evolution +${formatPoints(pts)}` : ''}`);
      }
    }
  }
}
