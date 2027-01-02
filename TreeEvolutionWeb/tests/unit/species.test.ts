import { describe, expect, it } from 'vitest';
import { RANK } from '../../src/data/rankTypes';
import { SPECIES, validateSpecies, type SpeciesTuning } from '../../src/data/speciesTypes';
import { Evolution } from '../../src/game/evolution';
import { EvolutionMaterials } from '../../src/game/evolutionMaterials';
import { PlayRecord } from '../../src/game/playRecord';
import { rebornSave } from '../../src/game/rebirth';
import type { GameSave } from '../../src/game/save';
import { TreeSpecies } from '../../src/game/species';
import { TreeRank } from '../../src/game/treeRank';
import { TreeUpgrades } from '../../src/game/upgrades';
import { UPGRADES } from '../../src/data/upgradeTypes';

function setup(points = 100) {
  const evolution = new Evolution();
  evolution.add(points, 'quest');
  const materials = new EvolutionMaterials(SPECIES.Drops, RANK);
  const record = new PlayRecord(RANK);
  const species = new TreeSpecies(SPECIES, evolution, materials, record);
  return { evolution, materials, record, species };
}

const reveal = (record: PlayRecord, pathId: string) => {
  const p = SPECIES.Paths.find((x) => x.Id === pathId)!;
  for (const r of p.Reveal) {
    if (r.Counter === 'ManaAbsorbed') record.note({ type: 'absorb', resource: 'Mana', amount: r.At });
    if (r.Counter === 'TreeKills') for (let i = 0; i < r.At; i++) record.note({ type: 'kill', target: 'animal_hare', by: 'tree', level: 1 });
    if (r.Counter === 'RootMetres') record.note({ type: 'grow', kind: 'root', metres: r.At });
    if (r.Counter === 'Befriended') for (let i = 0; i < r.At; i++) record.note({ type: 'befriend' });
  }
};

describe('species tuning', () => {
  it('loads and has six paths, four of them enabled', () => {
    expect(SPECIES.Paths).toHaveLength(6);
    expect(SPECIES.Paths.filter((p) => p.Enabled).map((p) => p.Id)).toEqual(['spirit', 'predator', 'worldroot', 'sacred']);
  });

  it('rejects an unknown effect, path or material', () => {
    const bad = (f: (t: SpeciesTuning) => void) => {
      const t = structuredClone(SPECIES);
      f(t);
      return () => validateSpecies(t);
    };
    expect(bad((t) => (t.Species[0].Effects[0].Effect = 'Nope' as never))).toThrow();
    expect(bad((t) => (t.Species[0].Path = 'nowhere'))).toThrow();
    expect(bad((t) => (t.Species[0].Cost.Materials = { Gold: 1 } as never))).toThrow();
  });
});

describe('materials', () => {
  it('drops from the right events', () => {
    const m = new EvolutionMaterials(SPECIES.Drops, RANK);
    m.note({ type: 'kill', target: 'animal_glowmoth', by: 'tree', level: 2 });
    expect(m.get('SpiritCore')).toBe(SPECIES.Drops.GlowmothSpiritCores);
    expect(m.get('BeastCore')).toBe(0); // Tier 0 creature
    m.note({ type: 'kill', target: 'animal_hare', by: 'tree', level: RANK.MonsterTierMinLevels[2] });
    expect(m.get('BeastCore')).toBe(2 * SPECIES.Drops.BeastCoresPerTier);
    m.note({ type: 'kill', target: 'animal_hare', by: 'friend', level: RANK.MonsterTierMinLevels[2] });
    expect(m.get('BeastCore')).toBe(2 * SPECIES.Drops.BeastCoresPerTier); // a friend's kill gives nothing
    m.note({ type: 'deliver', item: 'seed' });
    m.note({ type: 'deliver', item: 'bone' });
    expect(m.get('AncientSeed')).toBe(SPECIES.Drops.AncientSeedsPerBuriedSeed);
  });

  it('accrues amount-based materials with partial progress', () => {
    const m = new EvolutionMaterials(SPECIES.Drops, RANK);
    const per = SPECIES.Drops.CrystalManaPerSpiritCore;
    m.note({ type: 'absorb', resource: 'Mana', amount: per * 0.6, source: 'crystal' });
    expect(m.get('SpiritCore')).toBe(0);
    m.note({ type: 'absorb', resource: 'Mana', amount: per * 0.6, source: 'crystal' });
    expect(m.get('SpiritCore')).toBe(1);
    expect(m.progress('SpiritCore')).toBeCloseTo(per * 0.2);
    m.note({ type: 'absorb', resource: 'Mana', amount: 1000, source: 'resource_leymote' });
    expect(m.get('SpiritCore')).toBe(1); // other Mana does not count
    m.note({ type: 'absorb', resource: 'Nutrients', amount: SPECIES.Drops.DecayNutrientsPerFragment, source: 'deadroot' });
    expect(m.get('AbyssalFragment')).toBe(1);
    m.note({ type: 'absorb', resource: 'Mana', amount: SPECIES.Drops.SurfaceCrystalManaPerShard, source: 'crystal_azure' });
    expect(m.get('ElementalShard')).toBe(1);
  });

  it('spends all or nothing and round-trips its save', () => {
    const m = new EvolutionMaterials(SPECIES.Drops, RANK);
    m.add('SpiritCore', 3);
    expect(m.spend({ SpiritCore: 2, BeastCore: 1 })).toBe(false);
    expect(m.get('SpiritCore')).toBe(3);
    expect(m.spend({ SpiritCore: 2 })).toBe(true);
    m.note({ type: 'absorb', resource: 'Mana', amount: 7, source: 'crystal' });
    const copy = new EvolutionMaterials(SPECIES.Drops, RANK);
    copy.restore(JSON.parse(JSON.stringify(m.toSave())));
    expect(copy.get('SpiritCore')).toBe(1);
    expect(copy.progress('SpiritCore')).toBeCloseTo(7);
  });
});

describe('play record', () => {
  it('counts only what the tree did', () => {
    const r = new PlayRecord(RANK);
    r.note({ type: 'kill', target: 'animal_hare', by: 'friend', level: 1 });
    r.note({ type: 'kill', target: 'animal_hare', level: 1 });
    expect(r.get('TreeKills')).toBe(0);
    r.note({ type: 'kill', target: 'animal_hare', by: 'tree', level: RANK.MonsterTierMinLevels[1] });
    expect(r.get('TreeKills')).toBe(1);
    expect(r.get('HighTierKills')).toBe(1);
    r.note({ type: 'grow', kind: 'root', metres: 2.5 });
    expect(r.get('RootMetres')).toBe(2.5);
  });
});

describe('species', () => {
  it('opens one pick per tier up to two and blocks the next breakthrough', () => {
    const { species, evolution } = setup();
    const rank = new TreeRank(RANK);
    rank.extraBlock = () => species.pending(rank.tier);
    expect(species.pending(0)).toBe(false);
    expect(rank.breakthrough(evolution)).toBe('ok');
    expect(species.pending(1)).toBe(true);
    rank.choosing = false; // the skill pick is a separate system
    expect(rank.check(evolution)).toBe('species');
  });

  it('charges the normal price for a revealed path and more for a hidden one', () => {
    const { species, record } = setup();
    reveal(record, 'spirit');
    const opts = species.options();
    const spirit = opts.find((o) => o.def.Id === 'spiritleaf')!;
    const thorn = opts.find((o) => o.def.Id === 'thornfang')!;
    expect(spirit.revealed).toBe(true);
    expect(spirit.evolution).toBe(spirit.def.Cost.Evolution);
    expect(thorn.revealed).toBe(false);
    expect(thorn.evolution).toBe(thorn.def.Cost.Evolution * SPECIES.UnrevealedCostScale);
    expect(thorn.materials.BeastCore).toBe(thorn.def.Cost.Materials.BeastCore! * SPECIES.UnrevealedCostScale);
    expect(opts.find((o) => o.def.Path === 'abyssal')!.locked).toBe('Coming later');
  });

  it('spends the cost, adds the effects and refuses a second stage 1 pick', () => {
    const { species, materials, evolution, record } = setup(10);
    reveal(record, 'spirit');
    expect(species.choose('spiritleaf', 1)).toBe('materials');
    materials.add('SpiritCore', 2);
    expect(species.choose('spiritleaf', 1)).toBe('ok');
    expect(materials.get('SpiritCore')).toBe(0);
    expect(evolution.points).toBeCloseTo(9);
    expect(species.bonus('ManaRegen')).toBeCloseTo(0.6);
    expect(species.bonus('AttackDamage')).toBeCloseTo(-0.25);
    expect(species.pending(1)).toBe(false);
    expect(species.choose('thornfang', 1)).toBe('closed');
  });

  it('feeds the upgrade bonuses so existing upgrades stack with it', () => {
    const { species, materials, record } = setup();
    reveal(record, 'worldroot');
    materials.add('AncientSeed', 1);
    const up = new TreeUpgrades(UPGRADES);
    up.addSource((e) => species.bonus(e));
    const ev = new Evolution();
    ev.add(100, 'quest');
    up.buy('heartwood', ev);
    const heart = UPGRADES.find((u) => u.Id === 'heartwood')!.Effects![0].PerLevel;
    expect(species.choose('worldroot', 1)).toBe('ok');
    expect(up.bonus('Capacity')).toBeCloseTo(heart + 30);
  });

  it('offers the advanced form of your own path and the hybrid once the other path is revealed', () => {
    const { species, materials, record } = setup();
    reveal(record, 'spirit');
    materials.add('SpiritCore', 20);
    materials.add('AncientSeed', 5);
    materials.add('BeastCore', 10);
    species.choose('spiritleaf', 1);
    let opts = species.options();
    expect(opts.find((o) => o.def.Id === 'moonveil')!.locked).toBeNull();
    expect(opts.find((o) => o.def.Id === 'tyrant')!.locked).not.toBeNull();
    expect(opts.find((o) => o.def.Id === 'spiritfang')!.locked).toMatch(/Predator/);
    reveal(record, 'predator');
    opts = species.options();
    expect(opts.find((o) => o.def.Id === 'spiritfang')!.locked).toBeNull();
    expect(species.choose('spiritfang', 1)).toBe('closed'); // Tier 1 allows one pick only
    expect(species.choose('spiritfang', 2)).toBe('ok');
    expect(species.bonus('ManaRegen')).toBeCloseTo(0.6 + 0.4);
    expect(species.options()).toEqual([]);
  });

  it('restores only a valid chain', () => {
    const { species } = setup();
    species.restore({ picks: ['thornfang', 'tyrant'] });
    expect(species.toSave().picks).toEqual(['thornfang', 'tyrant']);
    species.restore({ picks: ['thornfang', 'moonveil'] });
    expect(species.toSave().picks).toEqual(['thornfang']);
    species.restore({ picks: ['tyrant'] });
    expect(species.toSave().picks).toEqual([]);
    species.restore({ picks: ['hollowheart'] }); // its path is not enabled yet
    expect(species.toSave().picks).toEqual([]);
  });

  it('rebirth clears the species, materials and record', () => {
    const s = {
      version: 1, layout: 'x', savedAt: 0, resources: {}, abilities: [], objects: {}, creatures: {},
      camera: { yaw: 0, pitch: 0, mode: 'orbit' }, rank: { tier: 1, skills: [], choosing: false },
      species: { picks: ['spiritleaf'] }, materials: { amounts: { SpiritCore: 4 }, partial: {} }, record: { ManaAbsorbed: 80 },
    } as unknown as GameSave;
    const next = rebornSave(RANK, s, { kind: 'legacy' });
    expect(next.species).toBeUndefined();
    expect(next.materials).toBeUndefined();
    expect(next.record).toBeUndefined();
  });
});
