// What this life has done (Advanced Tree Evolution): Mana absorbed, kills, friends made, metres
// of root grown, ... counted from the quest bus. Evolution paths reveal themselves when their
// counters are reached (speciesTuning.json Paths[].Reveal), so how you play decides what you see.
import { COUNTER_IDS, type CounterId, type RevealRule } from '../data/speciesTypes';
import type { QuestEvent } from './questEvents';
import { monsterTier } from './treeRank';
import type { RankTuning } from '../data/rankTypes';

export type RecordSave = Partial<Record<CounterId, number>>;

/** Buried kinds that count as decay; buried mana crystals and surface crystals count as crystal Mana. */
const DECAY_SOURCES = ['deadroot', 'bone'];
const CRYSTAL_SOURCES = ['crystal', 'crystal_azure'];

export class PlayRecord {
  private counts = new Map<CounterId, number>();

  constructor(private rank: RankTuning) {
    for (const id of COUNTER_IDS) this.counts.set(id, 0);
  }

  get(id: CounterId): number {
    return this.counts.get(id) ?? 0;
  }

  private bump(id: CounterId, n: number): void {
    if (n > 0) this.counts.set(id, this.get(id) + n);
  }

  note(e: QuestEvent): void {
    switch (e.type) {
      case 'absorb':
        if (e.resource === 'Mana') this.bump('ManaAbsorbed', e.amount);
        if (e.resource === 'Water') this.bump('WaterAbsorbed', e.amount);
        if (e.resource === 'Nutrients') this.bump('NutrientsAbsorbed', e.amount);
        if (e.resource === 'Mana' && e.source && CRYSTAL_SOURCES.includes(e.source)) this.bump('CrystalMana', e.amount);
        if (e.resource === 'Nutrients' && e.source && DECAY_SOURCES.includes(e.source)) this.bump('DecayAbsorbed', e.amount);
        break;
      case 'kill':
        if (e.by !== 'tree') break;
        this.bump('TreeKills', 1);
        if ((e.level ?? 0) > 0 && monsterTier(this.rank, e.level!) >= 1) this.bump('HighTierKills', 1);
        break;
      case 'befriend':
        this.bump('Befriended', 1);
        break;
      case 'grow':
        this.bump(e.kind === 'root' ? 'RootMetres' : 'BranchMetres', e.metres);
        break;
      case 'brew':
        this.bump('Brews', 1);
        break;
      case 'skill':
        this.bump('SkillsUsed', 1);
        break;
      case 'hit':
        this.bump('Hits', 1);
        break;
    }
  }

  /** True when every rule is reached. */
  meets(rules: RevealRule[]): boolean {
    return rules.every((r) => this.get(r.Counter) + 1e-9 >= r.At);
  }

  toSave(): RecordSave {
    const s: RecordSave = {};
    for (const id of COUNTER_IDS) if (this.get(id) > 0) s[id] = Math.round(this.get(id) * 100) / 100;
    return s;
  }

  restore(s: RecordSave | undefined): void {
    for (const id of COUNTER_IDS) {
      const v = s?.[id];
      this.counts.set(id, Number.isFinite(v) ? Math.max(0, v!) : 0);
    }
  }
}
