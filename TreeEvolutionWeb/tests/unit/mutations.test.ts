// Advanced Tree Evolution part 3: mutations.
import { describe, expect, it } from 'vitest';
import { MUTATIONS, MUTATION_CATEGORIES, validateMutations, type MutationTuning } from '../../src/data/mutationTypes';
import { RANK } from '../../src/data/rankTypes';
import { SPECIES, type RevealRule } from '../../src/data/speciesTypes';
import { UPGRADES } from '../../src/data/upgradeTypes';
import { Evolution } from '../../src/game/evolution';
import { EvolutionMaterials } from '../../src/game/evolutionMaterials';
import { TreeMutations } from '../../src/game/mutations';
import { PlayRecord } from '../../src/game/playRecord';
import type { QuestEvent } from '../../src/game/questEvents';
import { rebornSave } from '../../src/game/rebirth';
import type { GameSave } from '../../src/game/save';
import { TreeSpecies } from '../../src/game/species';
import { TreeUpgrades } from '../../src/game/upgrades';

function setup(points = 100, tier = 1, picks: string[] = []) {
  const evolution = new Evolution();
  evolution.add(points, 'quest');
  const materials = new EvolutionMaterials(SPECIES.Drops, RANK);
  const record = new PlayRecord(RANK);
  const species = new TreeSpecies(SPECIES, evolution, materials, record);
  species.restore({ picks });
  let t = tier;
  const mutations = new TreeMutations(MUTATIONS, evolution, materials, record, species, () => t);
  return { evolution, materials, record, species, mutations, setTier: (n: number) => (t = n) };
}

/** Feeds the record the events that reach every rule. */
function reach(record: PlayRecord, rules: RevealRule[]): void {
  const ev: Record<string, (n: number) => QuestEvent[]> = {
    RootMetres: (n) => [{ type: 'grow', kind: 'root', metres: n }],
    BranchMetres: (n) => [{ type: 'grow', kind: 'branch', metres: n }],
    ManaAbsorbed: (n) => [{ type: 'absorb', resource: 'Mana', amount: n }],
    CrystalMana: (n) => [{ type: 'absorb', resource: 'Mana', amount: n, source: 'crystal' }],
    WaterAbsorbed: (n) => [{ type: 'absorb', resource: 'Water', amount: n }],
    NutrientsAbsorbed: (n) => [{ type: 'absorb', resource: 'Nutrients', amount: n }],
    DecayAbsorbed: (n) => [{ type: 'absorb', resource: 'Nutrients', amount: n, source: 'deadroot' }],
    TreeKills: (n) => Array.from({ length: n }, () => ({ type: 'kill', target: 'animal_hare', by: 'tree', level: 1 }) as QuestEvent),
    HighTierKills: (n) => Array.from({ length: n }, () => ({ type: 'kill', target: 'animal_hare', by: 'tree', level: RANK.MonsterTierMinLevels[1] }) as QuestEvent),
    Befriended: (n) => Array.from({ length: n }, () => ({ type: 'befriend' }) as QuestEvent),
    Brews: (n) => Array.from({ length: n }, () => ({ type: 'brew' }) as QuestEvent),
    SkillsUsed: (n) => Array.from({ length: n }, () => ({ type: 'skill' }) as QuestEvent),
    Hits: (n) => Array.from({ length: n }, () => ({ type: 'hit' }) as QuestEvent),
  };
  for (const r of rules) for (const e of ev[r.Counter](r.At)) record.note(e);
}

const def = (id: string) => MUTATIONS.Mutations.find((m) => m.Id === id)!;

describe('mutation tuning', () => {
  it('has mutations in all six categories and rejects bad data', () => {
    for (const c of MUTATION_CATEGORIES) expect(MUTATIONS.Mutations.filter((m) => m.Category === c).length).toBeGreaterThanOrEqual(3);
    const bad = (f: (t: MutationTuning) => void) => {
      const t = structuredClone(MUTATIONS);
      f(t);
      return () => validateMutations(t);
    };
    expect(bad((t) => (t.Mutations[0].Effects[0].Effect = 'Nope' as never))).toThrow();
    expect(bad((t) => (t.Mutations[0].Paths = ['nowhere']))).toThrow();
    expect(bad((t) => (def2(t, 'stone_bark').Excludes = []))).toThrow(); // one-way exclusion
    expect(bad((t) => (t.Mutations[0].Reveal = [{ Counter: 'Gold' as never, At: 1 }]))).toThrow();
  });
});
const def2 = (t: MutationTuning, id: string) => t.Mutations.find((m) => m.Id === id)!;

describe('mutations', () => {
  it('stay hidden until discovered, then can be bought; effects stack with upgrades', () => {
    const { mutations, record, evolution } = setup(10, 0);
    const m = def('stone_bark');
    expect(mutations.take(m.Id)).toBe('hidden');
    reach(record, m.Reveal);
    expect(mutations.newlyDiscovered().map((x) => x.Id)).toContain(m.Id);
    expect(mutations.newlyDiscovered()).toEqual([]); // announced once
    const up = new TreeUpgrades(UPGRADES);
    up.addSource((e) => mutations.bonus(e));
    expect(mutations.take(m.Id)).toBe('ok');
    expect(evolution.points).toBeCloseTo(10 - m.Cost.Evolution);
    expect(up.bonus('Ironbark')).toBeCloseTo(0.1);
    expect(up.bonus('BranchGrowSpeed')).toBeCloseTo(-0.1);
    expect(mutations.take(m.Id)).toBe('owned');
  });

  it('blocks a mutation that clashes with one owned', () => {
    const { mutations, record } = setup(10, 0);
    reach(record, def('stone_bark').Reveal);
    reach(record, def('supple_bark').Reveal);
    expect(mutations.take('stone_bark')).toBe('ok');
    const o = mutations.option(def('supple_bark'));
    expect(o.locked).toBe('Cannot combine with Stone Bark');
    expect(mutations.take('supple_bark')).toBe('locked');
  });

  it('checks Tier and path requirements; a hybrid counts both paths', () => {
    const a = setup(100, 0);
    reach(a.record, def('ironroot').Reveal);
    expect(a.mutations.option(def('ironroot')).locked).toBe('Needs Tier 1');
    a.setTier(1);
    expect(a.mutations.option(def('ironroot')).locked).toBeNull();
    reach(a.record, def('maw_roots').Reveal);
    expect(a.mutations.option(def('maw_roots')).locked).toBe('Only for a Predator tree');
    const b = setup(100, 2, ['spiritleaf', 'spiritfang']);
    expect(b.mutations.option(def('maw_roots')).locked).toBeNull();
  });

  it('charges materials and raises the Evolution price per mutation owned', () => {
    const { mutations, record, materials, evolution } = setup(100, 1);
    reach(record, def('ironroot').Reveal);
    reach(record, def('probing_rootlets').Reveal);
    expect(mutations.take('ironroot')).toBe('materials');
    materials.add('AncientSeed', 1);
    expect(mutations.take('ironroot')).toBe('ok');
    expect(materials.get('AncientSeed')).toBe(0);
    const p = def('probing_rootlets').Cost.Evolution * (1 + MUTATIONS.CostGrowthPerOwned);
    expect(mutations.evolutionPrice(def('probing_rootlets'))).toBeCloseTo(p);
    const before = evolution.points;
    expect(mutations.take('probing_rootlets')).toBe('ok');
    expect(evolution.points).toBeCloseTo(before - p);
  });

  it('adds perks to the species perks', () => {
    const { mutations, record, species, materials } = setup(100, 1, ['lifebloom']);
    reach(record, def('hungry_heart').Reveal);
    materials.add('BeastCore', 1);
    expect(mutations.take('hungry_heart')).toBe('ok');
    expect(species.perk('BondTrust') + mutations.perk('BondTrust')).toBe(0); // +1 Lifebloom, -1 Hungry Heart
  });

  it('restores a valid list and does not re-announce old discoveries', () => {
    const { mutations, record } = setup(100, 1);
    reach(record, def('stone_bark').Reveal);
    mutations.restore({ owned: ['stone_bark', 'supple_bark', 'stone_bark', 'bogus'] });
    expect(mutations.toSave().owned).toEqual(['stone_bark']);
    expect(mutations.newlyDiscovered()).toEqual([]);
  });

  it('rebirth clears them', () => {
    const s = {
      version: 1, layout: 'x', savedAt: 0, resources: {}, abilities: [], objects: {}, creatures: {},
      camera: { yaw: 0, pitch: 0, mode: 'orbit' }, rank: { tier: 1, skills: [], choosing: false }, mutations: { owned: ['stone_bark'] },
    } as unknown as GameSave;
    expect(rebornSave(RANK, s, { kind: 'legacy' }).mutations).toBeUndefined();
  });
});
