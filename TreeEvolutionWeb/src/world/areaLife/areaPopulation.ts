// The bodies of the areas' animals (web only, step C part 4). Every area has a fixed set of creature
// slots with stable save keys (AreaLife SlotBase + area order × SlotsPerArea + slot): its bosses, then the
// wild animals, then room for followers. A slot that is not in use is a hidden,
// consumed creature (slots 0..BossSlots-1 are bosses); game/areaBosses.ts brings slots to life where it wants them (place) and decides
// who follows whom. Hopping kinds use the hare's AI with their own gait, flyers the glowmoth's.
import * as THREE from 'three';
import { animalId, bossId, type AreaKindTuning, type AreaLifeTuning } from '../../data/areaLifeTypes';
import type { CreatureTuning } from '../../data/types';
import type { Interactable } from '../../game/interactable';
import type { Placement, PropMeshes } from '../../wasm/coreBridge';
import type { Area } from '../terrain/areas';
import { buildAreaCreature } from './areaCreatureModels';
import { Creature, type CreatureWorld } from '../creature';

export type SlotRole = 'boss' | 'wild' | 'follower';

export interface AreaSlot {
  index: number; // save key (the interactable's index)
  role: SlotRole;
  kind: AreaKindTuning;
  area: Area;
  creature: Creature;
  definitionId: string;
  /** Set by the forest once the creature has its interactable. */
  it?: Interactable;
}

export interface AreaGroup {
  kind: AreaKindTuning;
  area: Area;
  bosses: AreaSlot[];
  wild: AreaSlot[];
  followers: AreaSlot[];
}

/** The kind's gait as the CreatureTuning the hare / glowmoth AI reads (cm, like tuning.json). */
export function gaitTuning(base: CreatureTuning, k: AreaKindTuning): CreatureTuning {
  const m = k.Move;
  return {
    ...base,
    HareWanderRadius: m.WanderRadius ?? base.HareWanderRadius,
    HareHopDistance: m.HopDistance ?? base.HareHopDistance,
    HareHopSeconds: m.HopSeconds ?? base.HareHopSeconds,
    HareHopHeight: m.HopHeight ?? base.HareHopHeight,
    HareRestMin: m.RestMin ?? base.HareRestMin,
    HareRestMax: m.RestMax ?? base.HareRestMax,
    HareFleeHops: m.FleeHops ?? base.HareFleeHops,
    MothOrbitRadius: m.OrbitRadius ?? base.MothOrbitRadius,
    MothOrbitSpeed: m.OrbitSpeed ?? base.MothOrbitSpeed,
    MothBobHeight: m.BobHeight ?? base.MothBobHeight,
    MothWingFlapHz: m.FlapHz ?? base.MothWingFlapHz,
    MothWingFlapDegrees: m.FlapDegrees ?? base.MothWingFlapDegrees,
  };
}

export class AreaPopulation {
  readonly groups: AreaGroup[] = [];
  readonly slots: AreaSlot[] = [];
  private byIndex = new Map<number, AreaSlot>();

  constructor(
    t: AreaLifeTuning,
    areas: Area[],
    private ground: (x: number, z: number) => number,
    world: CreatureWorld,
    base: CreatureTuning,
    cullDistance: number,
  ) {
    t.Kinds.forEach((k, order) => {
      const area = areas.find((a) => a.t.Id === k.Area);
      if (!area) return; // an area missing from worldTuning.json has no animals
      const gait = gaitTuning(base, k);
      const meshes = { animal: buildAreaCreature(k, false), boss: buildAreaCreature(k, true) };
      const first = t.SlotBase + order * t.SlotsPerArea;
      const make = (n: number, role: SlotRole): AreaSlot => {
        const index = first + n;
        const boss = role === 'boss';
        const size = boss ? k.BossSize : k.Size;
        const placement: Placement = {
          index,
          kind: k.Gait === 'fly' ? 'Glowmoth' : 'Hare',
          position: [area.cx, this.homeY(k, area.cx, area.cz), area.cz],
          rotationY: 0,
          radius: size * 0.4,
          seed: (index * 2654435761) >>> 0,
        };
        const m: PropMeshes = boss ? meshes.boss : meshes.animal;
        const creature = new Creature(placement, m, gait, world, cullDistance);
        const slot: AreaSlot = { index, role, kind: k, area, creature, definitionId: boss ? bossId(k) : animalId(k) };
        this.slots.push(slot);
        this.byIndex.set(index, slot);
        return slot;
      };
      const bosses = Array.from({ length: t.BossSlots }, (_, i) => make(i, 'boss'));
      const wild = Array.from({ length: t.Wild.Count }, (_, i) => make(t.BossSlots + i, 'wild'));
      const followers = Array.from({ length: t.FollowerSlots }, (_, i) => make(t.BossSlots + t.Wild.Count + i, 'follower'));
      this.groups.push({ kind: k, area, bosses, wild, followers });
    });
  }

  slot(index: number): AreaSlot | undefined {
    return this.byIndex.get(index);
  }

  /** Height its home sits at: on the ground, or a flyer's cruising height above it. */
  homeY(k: AreaKindTuning, x: number, z: number): number {
    return this.ground(x, z) + (k.Gait === 'fly' ? (k.Move.FlyHeight ?? 0) : 0);
  }

  /** Brings the slot to life at (x, z), fresh, at `level` (its home is there from now on). */
  place(s: AreaSlot, x: number, z: number, level: number): void {
    s.creature.moveHome(x, this.homeY(s.kind, x, z), z);
    s.it?.devRefresh(level);
  }

  /** Puts the slot's home at (x, z) without moving it (restoring a save). */
  setHome(s: AreaSlot, x: number, z: number): void {
    s.creature.setHome(x, this.homeY(s.kind, x, z), z);
  }

  home(s: AreaSlot): THREE.Vector3 {
    return s.creature.homeSpot();
  }
}
