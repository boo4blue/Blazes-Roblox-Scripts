// Advanced Tree Evolution part 2: species skills and species-only perks.
import { describe, expect, it } from 'vitest';
import tuningJson from '../../src/data/tuning.json';
import { DataStore } from '../../src/data/dataStore';
import type { Tuning } from '../../src/data/types';
import { RANK } from '../../src/data/rankTypes';
import { ESSENCE } from '../../src/data/essenceTypes';
import { SPECIES, validateSpecies, type SpeciesTuning } from '../../src/data/speciesTypes';
import { SPIRIT_FIELD } from '../../src/data/upgradeTypes';
import type { TreeContext } from '../../src/game/actionEvaluator';
import { GameClock } from '../../src/game/clock';
import { CreatureBonds } from '../../src/game/creatureBond';
import { Evolution } from '../../src/game/evolution';
import { EvolutionMaterials } from '../../src/game/evolutionMaterials';
import { Interactable } from '../../src/game/interactable';
import { paralysis } from '../../src/game/paralysis';
import { PlayRecord } from '../../src/game/playRecord';
import { TreeProgress } from '../../src/game/progress';
import { TreeSpecies } from '../../src/game/species';
import { SpeciesSkills, type HealableLimb } from '../../src/game/speciesSkills';
import { SpiritField } from '../../src/game/spiritField';
import { TreeResources } from '../../src/game/treeResources';
import { TreeUpgrades } from '../../src/game/upgrades';

const tuning = tuningJson as unknown as Tuning;
const data = new DataStore(tuning);

function world(picks: string[]) {
  const evolution = new Evolution();
  const materials = new EvolutionMaterials(SPECIES.Drops, RANK);
  const species = new TreeSpecies(SPECIES, evolution, materials, new PlayRecord(RANK));
  species.restore({ picks });
  const resources = new TreeResources();
  resources.configure(tuning.Resources);
  resources.add('Mana', 1000);
  resources.add('NatureEnergy', 1000);
  const tree: TreeContext = { resources, progress: new TreeProgress(), evolution, upgrades: new TreeUpgrades([]), trunk: [0, 0, 0], tier: 1, perk: (id) => species.perk(id) };
  const clock = new GameClock(0.25);
  const all: Interactable[] = [];
  const friends = new Set<number>();
  const limbs: HealableLimb[] = [];
  const add = (index: number, x: number, z: number, level: number, friendly = false) => {
    const p: [number, number, number] = [x, 0, z];
    const it = new Interactable(index, 'animal_hare', data, clock, () => p, 0.5, () => p, 0.3, () => 0);
    it.setLevel(level);
    it.heal();
    if (friendly) {
      friends.add(index);
      it.guard = () => true;
    }
    all.push(it);
    return it;
  };
  const skills = new SpeciesSkills(SPECIES, species, { creatures: () => all, isFriendly: (it) => friends.has(it.index), limbs: () => limbs, tree: () => tree });
  skills.tick(0);
  return { species, skills, tree, add, limbs, evolution, materials };
}

function limb(max: number, health: number): HealableLimb {
  return {
    health,
    maxHealth: max,
    withered: false,
    heal(amount: number) {
      this.health = Math.min(this.maxHealth, this.health + amount);
    },
  };
}

describe('species skill tuning', () => {
  it('grants one skill per enabled stage 1 species and rejects bad data', () => {
    for (const id of ['spiritleaf', 'thornfang', 'worldroot', 'lifebloom']) expect(SPECIES.Species.find((s) => s.Id === id)!.Skills).toHaveLength(1);
    const bad = (f: (t: SpeciesTuning) => void) => {
      const t = structuredClone(SPECIES);
      f(t);
      return () => validateSpecies(t);
    };
    expect(bad((t) => (t.Species[0].Skills = [{ Id: 'nope' as never, Power: 1 }]))).toThrow();
    expect(bad((t) => (t.Species[0].Perks = { Gold: 1 } as never))).toThrow();
    expect(bad((t) => (t.Skills[0].CooldownSeconds = 0))).toThrow();
    expect(bad((t) => t.Skills.pop())).toThrow();
  });
});

describe('species skills', () => {
  it('only the chosen species has its skill, and the advanced form strengthens it', () => {
    const w = world(['thornfang']);
    expect(w.skills.granted).toEqual(['thorn_barrage']);
    expect(w.skills.blocked('rootquake')).toBe('Not your species');
    const adv = world(['thornfang', 'tyrant']);
    expect(adv.skills.power('thorn_barrage')).toBe(1.5);
    const hybrid = world(['spiritleaf', 'spiritfang']);
    expect(hybrid.skills.granted).toEqual(['spirit_pulse', 'thorn_barrage']);
  });

  it('Thorn Barrage hits the nearest wild creatures in range, never friends, then cools down', () => {
    const w = world(['thornfang']);
    const d = w.skills.def('thorn_barrage');
    expect(w.skills.blocked('thorn_barrage')).toMatch(/No prey in 8 m/);
    const near = w.add(1, 2, 0, 5);
    const far = w.add(2, d.RadiusMetres + 1, 0, 5);
    const friend = w.add(3, 1, 0, 5, true);
    const before = [near.getHealth(), far.getHealth(), friend.getHealth()];
    const energy = w.tree.resources.get('NatureEnergy');
    const r = w.skills.use('thorn_barrage');
    expect(r.ok).toBe(true);
    expect(r.hit).toEqual([near]);
    expect(near.getHealth()).toBeLessThan(before[0]);
    expect(far.getHealth()).toBe(before[1]);
    expect(friend.getHealth()).toBe(before[2]);
    expect(w.tree.resources.get('NatureEnergy')).toBeCloseTo(energy - d.Cost);
    expect(w.skills.blocked('thorn_barrage')).toMatch(/Ready in/);
    w.skills.tick(d.CooldownSeconds + 0.1);
    expect(w.skills.blocked('thorn_barrage')).toBe('');
  });

  it('measures range from the controlled tip when given', () => {
    const w = world(['thornfang']);
    w.add(1, 30, 0, 5);
    expect(w.skills.blocked('thorn_barrage')).toMatch(/No prey/);
    expect(w.skills.blocked('thorn_barrage', [29, 0])).toBe('');
  });

  it('Rootquake stuns what it does not kill', () => {
    const w = world(['worldroot']);
    const it = w.add(1, 1, 0, 9);
    paralysis.now = () => 0;
    expect(w.skills.use('rootquake').ok).toBe(true);
    expect(paralysis.isStunned(it)).toBe(true);
    paralysis.clear();
  });

  it('Spirit Pulse heals hurt friends only; Life Blossom also heals the limbs', () => {
    const w = world(['spiritleaf']);
    const friend = w.add(1, 2, 0, 5, true);
    expect(w.skills.blocked('spirit_pulse')).toMatch(/Nobody hurt/);
    friend.applyDamage(friend.maxHealth() * 0.6, true);
    const hp = friend.getHealth();
    expect(w.skills.use('spirit_pulse').ok).toBe(true);
    expect(friend.getHealth()).toBeCloseTo(Math.min(friend.maxHealth(), hp + w.skills.def('spirit_pulse').FriendHealFraction * friend.maxHealth()));

    const b = world(['lifebloom', 'sanctum']);
    const l = limb(10, 2);
    b.limbs.push(l);
    expect(b.skills.use('life_blossom').ok).toBe(true);
    expect(l.health).toBeCloseTo(2 + 10 * b.skills.def('life_blossom').LimbHealFraction * 1.5);
    b.skills.tick(1000);
    l.health = l.maxHealth;
    expect(b.skills.blocked('life_blossom')).toBe('Nothing is hurt');
  });
});

describe('species perks', () => {
  it('Predator trees get extra Beast Cores', () => {
    const w = world(['thornfang']);
    w.materials.beastBonus = () => w.species.perk('BeastCores');
    w.materials.note({ type: 'kill', target: 'animal_hare', by: 'tree', level: RANK.MonsterTierMinLevels[1] });
    expect(w.materials.get('BeastCore')).toBe(SPECIES.Drops.BeastCoresPerTier + 1);
    w.materials.note({ type: 'kill', target: 'animal_hare', by: 'tree', level: 1 });
    expect(w.materials.get('BeastCore')).toBe(SPECIES.Drops.BeastCoresPerTier + 1); // Tier 0: nothing
  });

  it('Sacred trees build trust faster and their aura heals friends faster', () => {
    const w = world(['lifebloom']);
    const bonds = new CreatureBonds(ESSENCE);
    bonds.extraTrust = () => w.species.perk('BondTrust');
    const hare = w.add(1, 2, 0, 1);
    bonds.addTrust(hare, 1);
    expect(bonds.get(hare).trust).toBe(Math.min(2, ESSENCE.Bond.TrustToBefriend));
    const field = new SpiritField(SPIRIT_FIELD, { level: () => 1, trunk: () => ({ x: 0, z: 0 }), isFriendly: () => true, healBonus: () => w.species.perk('FriendHeal') });
    expect(field.healPerSecond()).toBeCloseTo(SPIRIT_FIELD.HealFractionPerSecond * 1.5);
    expect(w.tree.perk!('FruitGrowth')).toBeCloseTo(0.25);
    expect(world([]).species.perk('BondTrust')).toBe(0);
  });
});
