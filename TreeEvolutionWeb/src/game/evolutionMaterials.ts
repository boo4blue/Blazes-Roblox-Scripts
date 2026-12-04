// Rare evolution materials (Advanced Tree Evolution): Ancient Seeds, Spirit Cores, Beast Cores,
// Elemental Shards and Abyssal Fragments. A ledger with whole counts, plus partial progress for the
// materials that come from amounts absorbed (e.g. one Spirit Core per 30 Mana from crystals). Drops
// follow gameplay events on the quest bus; the rules are in speciesTuning.json Drops.
import { MATERIAL_IDS, type DropTuning, type MaterialId, type SpeciesCost } from '../data/speciesTypes';
import type { QuestEvent } from './questEvents';
import { monsterTier } from './treeRank';
import type { RankTuning } from '../data/rankTypes';

export interface MaterialsSave {
  amounts: Partial<Record<MaterialId, number>>;
  /** Amounts absorbed toward the next unit, per material. */
  partial: Partial<Record<MaterialId, number>>;
}

/** Buried kinds whose Nutrients count as decay (Abyssal Fragments). */
const DECAY_SOURCES = ['deadroot', 'bone'];
/** Surface crystal props (Elemental Shards). */
const SURFACE_CRYSTAL = 'crystal_azure';
const GLOWMOTH = 'animal_glowmoth';

export type MaterialGain = { id: MaterialId; amount: number };

export class EvolutionMaterials {
  private amounts = new Map<MaterialId, number>();
  private partial = new Map<MaterialId, number>();
  private listeners: ((gains: MaterialGain[]) => void)[] = [];
  /** Extra Beast Cores per Tier 1+ kill (species perk BeastCores). */
  beastBonus: () => number = () => 0;

  constructor(readonly drops: DropTuning, private rank: RankTuning) {
    for (const id of MATERIAL_IDS) {
      this.amounts.set(id, 0);
      this.partial.set(id, 0);
    }
  }

  get(id: MaterialId): number {
    return this.amounts.get(id) ?? 0;
  }

  /** Progress toward the next unit of an amount-based material (0 for event-based ones). */
  progress(id: MaterialId): number {
    return this.partial.get(id) ?? 0;
  }

  add(id: MaterialId, n: number): void {
    if (!(n > 0)) return;
    this.amounts.set(id, this.get(id) + Math.floor(n));
    this.changed([{ id, amount: Math.floor(n) }]);
  }

  has(cost: SpeciesCost['Materials'], scale = 1): boolean {
    return Object.entries(cost).every(([id, n]) => this.get(id as MaterialId) >= Math.ceil((n ?? 0) * scale));
  }

  /** Takes all of a cost or nothing. */
  spend(cost: SpeciesCost['Materials'], scale = 1): boolean {
    if (!this.has(cost, scale)) return false;
    for (const [id, n] of Object.entries(cost)) this.amounts.set(id as MaterialId, this.get(id as MaterialId) - Math.ceil((n ?? 0) * scale));
    this.changed([]);
    return true;
  }

  /** Adds `amount` toward `id`, one unit per `per`; returns the whole units gained. */
  private accrue(id: MaterialId, amount: number, per: number): number {
    if (!(amount > 0)) return 0;
    const total = (this.partial.get(id) ?? 0) + amount;
    const units = Math.floor(total / per + 1e-9);
    this.partial.set(id, total - units * per);
    if (units > 0) this.amounts.set(id, this.get(id) + units);
    return units;
  }

  /** Drops from one gameplay event. Returns what was gained (also sent to listeners). */
  note(e: QuestEvent): MaterialGain[] {
    const d = this.drops;
    const gains: MaterialGain[] = [];
    const gain = (id: MaterialId, n: number) => {
      if (n > 0) gains.push({ id, amount: n });
    };
    if (e.type === 'kill' && e.by === 'tree') {
      if (e.target === GLOWMOTH) {
        this.amounts.set('SpiritCore', this.get('SpiritCore') + d.GlowmothSpiritCores);
        gain('SpiritCore', d.GlowmothSpiritCores);
      }
      const tier = (e.level ?? 0) > 0 ? monsterTier(this.rank, e.level!) : 0;
      if (tier >= 1) {
        const n = tier * d.BeastCoresPerTier + Math.max(0, Math.floor(this.beastBonus()));
        this.amounts.set('BeastCore', this.get('BeastCore') + n);
        gain('BeastCore', n);
      }
    } else if (e.type === 'absorb') {
      if (e.resource === 'Mana' && e.source === 'crystal') gain('SpiritCore', this.accrue('SpiritCore', e.amount, d.CrystalManaPerSpiritCore));
      if (e.resource === 'Mana' && e.source === SURFACE_CRYSTAL) gain('ElementalShard', this.accrue('ElementalShard', e.amount, d.SurfaceCrystalManaPerShard));
      if (e.resource === 'Nutrients' && e.source && DECAY_SOURCES.includes(e.source)) gain('AbyssalFragment', this.accrue('AbyssalFragment', e.amount, d.DecayNutrientsPerFragment));
    } else if (e.type === 'deliver' && e.item === 'seed') {
      this.amounts.set('AncientSeed', this.get('AncientSeed') + d.AncientSeedsPerBuriedSeed);
      gain('AncientSeed', d.AncientSeedsPerBuriedSeed);
    }
    if (gains.length) this.changed(gains);
    return gains;
  }

  /** Units needed for one amount-based material (null for event-based ones). */
  per(id: MaterialId): number | null {
    const d = this.drops;
    if (id === 'ElementalShard') return d.SurfaceCrystalManaPerShard;
    if (id === 'AbyssalFragment') return d.DecayNutrientsPerFragment;
    if (id === 'SpiritCore') return d.CrystalManaPerSpiritCore;
    return null;
  }

  onChange(l: (gains: MaterialGain[]) => void): void {
    this.listeners.push(l);
  }

  private changed(gains: MaterialGain[]): void {
    for (const l of this.listeners) l(gains);
  }

  toSave(): MaterialsSave {
    const s: MaterialsSave = { amounts: {}, partial: {} };
    for (const id of MATERIAL_IDS) {
      if (this.get(id) > 0) s.amounts[id] = this.get(id);
      if (this.progress(id) > 0) s.partial[id] = Math.round(this.progress(id) * 100) / 100;
    }
    return s;
  }

  restore(s: MaterialsSave | undefined): void {
    for (const id of MATERIAL_IDS) {
      const a = s?.amounts?.[id];
      const p = s?.partial?.[id];
      this.amounts.set(id, Number.isFinite(a) ? Math.max(0, Math.floor(a!)) : 0);
      this.partial.set(id, Number.isFinite(p) ? Math.max(0, p!) : 0);
    }
    this.changed([]);
  }
}
