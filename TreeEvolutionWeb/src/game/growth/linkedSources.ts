// Underground sources tied to surface things (user 2026-12-06), for root tips:
//  - the aquifer under a pond: Absorb / Connect for unlimited Water. Under an essence pond (one holding Life Essence)
//    it gives no water: Connect draws one Life Essence every EssenceSecondsPerUnit, taken from the pond's essence;
//  - the roots of a map tree: Connect for an unlimited slow share of Water, Nutrients and Nature Energy (a dead tree's
//    roots give Nutrients only, at the sum of the rates);
//  - the roots of a plant or mushroom: Absorb / Connect for what that plant gives, from the plant's own stock.
// The objects are built by limbControl (UndergroundField.addLinked); connections use limb.connection like other buried
// sources, but tick here. Numbers: growthTuning.json LinkedSources.
import type * as THREE from 'three';
import type { ResourceId } from '../../core/resourceLedger';
import type { BuriedObject } from '../../world/underground/undergroundField';
import type { EssencePonds } from '../essencePond';
import type { Interactable } from '../interactable';
import type { LifeEssence } from '../lifeEssence';
import { questBus } from '../questEvents';
import type { Limb } from './limb';
import { absorbEfficiency } from './growthCosts';
import { reachOf, type LimbActionResult, type LimbActionView, type LimbWorld } from './limbActions';
import { connectResources } from './rootSurfaceActions';

export type LinkedSourceActionId = 'source_absorb' | 'source_connect';

/** Late-bound parts of the world (ponds and Life Essence exist after the limbs). */
export interface LinkedSourceWorld {
  ponds: EssencePonds | null;
  essence: LifeEssence | null;
}
export const linkedWorld: LinkedSourceWorld = { ponds: null, essence: null };

const NAME: Record<ResourceId, string> = { NatureEnergy: 'Energy', Mana: 'Mana', Water: 'Water', Nutrients: 'Nutrients' };
const essenceDue = new Map<number, number>(); // limb id -> essence accrued toward the next whole unit

export function isLinkedSourceAction(id: string): id is LinkedSourceActionId {
  return id === 'source_absorb' || id === 'source_connect';
}

function plantOf(world: LimbWorld, o: BuriedObject): Interactable | null {
  if (o.link?.type !== 'plant') return null;
  const item = o.link.item;
  return world.surfaceItems.find((s) => s.interactable.index === item)?.interactable ?? null;
}

/** The essence pond above an aquifer, when it holds essence. */
function essencePond(o: BuriedObject) {
  if (o.link?.type !== 'pond') return null;
  const p = linkedWorld.ponds?.ponds[o.link.pond];
  return p && p.essence > 0 ? p : null;
}

/** What a source gives per second through Connect (empty: nothing now). */
export function sourceRates(world: LimbWorld, o: BuriedObject, limb: Limb): { id: ResourceId; perSecond: number }[] {
  const t = world.growth.LinkedSources;
  const eff = absorbEfficiency(limb);
  const link = o.link;
  if (!link) return [];
  if (link.type === 'pond') return essencePond(o) ? [] : [{ id: 'Water', perSecond: t.AquiferConnectPerSecond * eff }];
  if (link.type === 'tree') {
    if (link.dead) return [{ id: 'Nutrients', perSecond: (t.TreeWaterPerSecond + t.TreeNutrientsPerSecond + t.TreeEnergyPerSecond) * eff }];
    return [
      { id: 'Water', perSecond: t.TreeWaterPerSecond * eff },
      { id: 'Nutrients', perSecond: t.TreeNutrientsPerSecond * eff },
      { id: 'NatureEnergy', perSecond: t.TreeEnergyPerSecond * eff },
    ];
  }
  const it = plantOf(world, o);
  if (!it || !it.isAvailable()) return [];
  return connectResources(world, it).map((id) => ({ id, perSecond: t.PlantConnectPerSecond * eff }));
}

/** Nearest linked source in reach of the tip that still has something to give. */
function sourceInReach(limb: Limb, world: LimbWorld): BuriedObject | null {
  return world.field.nearest(limb.tip(), reachOf(limb), (o) => !!o.link && live(world, o))?.obj ?? null;
}

function live(world: LimbWorld, o: BuriedObject): boolean {
  if (o.link?.type !== 'plant') return true;
  const it = plantOf(world, o);
  return !!it && it.isAvailable() && connectResources(world, it).length > 0;
}

/** "Tapped into …" status for the Disconnect button. */
export function sourceStatus(world: LimbWorld, o: BuriedObject): string {
  if (o.link?.type === 'pond') {
    const p = essencePond(o);
    return p ? `Tapped into the ${o.label} · ${Math.floor(p.essence)} essence in the pond` : `Tapped into the ${o.label} · unlimited water`;
  }
  if (o.link?.type === 'tree') return `Sharing with the ${o.label}`;
  const it = plantOf(world, o);
  const left = it ? connectResources(world, it).map((id) => `${Math.floor(it.amount(id))} ${NAME[id]}`).join(' · ') : '';
  return `Tapped into the ${o.label}${left ? ' · ' + left + ' left' : ''}`;
}

const rateText = (rates: { id: ResourceId; perSecond: number }[]) => rates.map((r) => `+${r.perSecond.toFixed(2)} ${NAME[r.id]}/s`).join(' ');

export function linkedSourceViews(limb: Limb, world: LimbWorld): LimbActionView[] {
  if (limb.kind !== 'root') return [];
  const o = sourceInReach(limb, world);
  if (!o) return [];
  const views: LimbActionView[] = [];
  const dead = limb.withered ? 'Withered - pull it back to heal' : '';
  const res = world.tree().resources;
  const t = world.growth.LinkedSources;
  const label = o.label.charAt(0).toUpperCase() + o.label.slice(1);
  const pond = essencePond(o);
  // Absorb: aquifers (water) and plant roots; tree roots only share through Connect.
  if (o.link?.type === 'pond' && !pond) {
    const full = res.room('Water') <= 0.01 ? 'Water storage full' : '';
    views.push({ id: 'source_absorb', label: 'Absorb Water', detail: dead || full || `${label} · unlimited`, icon: 'Absorb', enabled: !dead && !full });
  } else if (o.link?.type === 'plant') {
    const it = plantOf(world, o)!;
    const ids = connectResources(world, it);
    const full = ids.every((id) => res.room(id) <= 0.01) ? 'Storage full' : '';
    views.push({ id: 'source_absorb', label: `Absorb ${ids.map((id) => NAME[id]).join(' + ')}`, detail: dead || full || `${label} · ${ids.map((id) => `${Math.floor(it.amount(id))} ${NAME[id]}`).join(' · ')} left`, icon: 'Absorb', enabled: !dead && !full });
  }
  if (limb.connection === null) {
    if (pond) {
      const full = linkedWorld.essence && linkedWorld.essence.amount >= linkedWorld.essence.capacity - 1e-6 ? 'Life Essence full' : '';
      views.push({ id: 'source_connect', label: 'Connect · Life Essence', detail: dead || full || `1 essence every ${t.EssenceSecondsPerUnit} s · ${Math.floor(pond.essence)} in the pond`, icon: 'ConnectRoot', enabled: !dead && !full });
    } else views.push({ id: 'source_connect', label: o.link?.type === 'tree' ? 'Connect · Share' : 'Connect', detail: dead || `${label}: ${rateText(sourceRates(world, o, limb))}`, icon: 'ConnectRoot', enabled: !dead });
  }
  return views;
}

export function runLinkedSourceAction(limb: Limb, id: LinkedSourceActionId, world: LimbWorld, wisp: (from: THREE.Vector3, r: ResourceId, n: number) => void): LimbActionResult {
  const view = linkedSourceViews(limb, world).find((v) => v.id === id);
  if (!view) return { ok: false, message: 'Nothing in reach' };
  if (!view.enabled) return { ok: false, message: view.detail };
  const o = sourceInReach(limb, world)!;
  const res = world.tree().resources;
  if (id === 'source_connect') {
    limb.connection = o.id;
    limb.autoRetract = false;
    essenceDue.delete(limb.id);
    world.network.updateActivity(limb);
    return { ok: true, message: `${limb.name} taps the ${o.label}` };
  }
  const chunk = world.growth.LinkedSources.AquiferAbsorbChunk * absorbEfficiency(limb);
  const parts: string[] = [];
  if (o.link?.type === 'pond') {
    const got = res.add('Water', Math.min(chunk, res.room('Water')));
    if (got > 0) {
      wisp(o.pos, 'Water', got);
      questBus.emit({ type: 'absorb', resource: 'Water', amount: got, source: 'aquifer' });
      parts.push(`+${Math.round(got)} Water`);
    }
  } else {
    const it = plantOf(world, o)!;
    for (const r of connectResources(world, it)) {
      const got = res.add(r, it.take(r, Math.min(chunk, res.room(r))));
      if (got <= 0) continue;
      it.notifyCollected(got);
      wisp(o.pos, r, got);
      questBus.emit({ type: 'absorb', resource: r, amount: got, source: it.id });
      parts.push(`+${Math.round(got)} ${NAME[r]}`);
    }
  }
  return { ok: parts.length > 0, message: parts.length ? `${parts.join(' ')} - ${o.label}` : 'Nothing to take' };
}

/** Per frame (world time): connections to linked sources trickle; essence comes in whole units. */
export function tickLinkedSources(world: LimbWorld, dt: number): void {
  if (dt <= 0) return;
  const res = world.tree().resources;
  const t = world.growth.LinkedSources;
  for (const limb of world.network.limbs) {
    if (limb.connection === null) continue;
    const o = world.field.byId(limb.connection);
    if (!o?.link) continue;
    if (limb.withered || !live(world, o)) {
      limb.connection = null;
      world.message(`The ${o.label} has nothing left to give`);
      world.network.updateActivity(limb);
      continue;
    }
    const pond = essencePond(o);
    if (o.link.type === 'pond' && pond) {
      const ess = linkedWorld.essence;
      if (!ess) continue;
      const due = (essenceDue.get(limb.id) ?? 0) + dt / t.EssenceSecondsPerUnit;
      if (due >= 1) {
        const n = Math.min(Math.floor(due), Math.floor(pond.essence + 1e-9));
        const got = n > 0 ? ess.add(n) : 0;
        pond.essence = Math.max(0, pond.essence - got);
        if (got > 0) world.message(`+${got} Life Essence from the ${o.label}`);
        essenceDue.set(limb.id, due - Math.floor(due));
      } else essenceDue.set(limb.id, due);
      continue;
    }
    for (const r of sourceRates(world, o, limb)) {
      const want = Math.min(r.perSecond * dt, res.room(r.id));
      if (want <= 0) continue;
      let got = want;
      if (o.link.type === 'plant') {
        const it = plantOf(world, o)!;
        got = it.take(r.id, want);
        if (got > 0) it.notifyCollected(got);
      }
      const stored = res.trickle(r.id, got);
      if (stored > 0) questBus.emit({ type: 'absorb', resource: r.id, amount: stored, source: o.kind });
    }
  }
}

/** Seconds until the next whole essence for a limb tapped into an essence aquifer (UI / tests). */
export function essenceProgress(limb: Limb): number {
  return essenceDue.get(limb.id) ?? 0;
}
