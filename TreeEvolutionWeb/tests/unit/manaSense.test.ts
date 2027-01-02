import { describe, expect, it } from 'vitest';
import { MANA_SENSE } from '../../src/data/manaSenseTypes';
import { SPIRIT_EYES } from '../../src/data/spiritEyesTypes';
import { ManaSense, nearestLimb, sensePower, type SenseScanInput, type SenseVitals } from '../../src/game/manaSense';
import type { Interactable } from '../../src/game/interactable';

const T = MANA_SENSE;

interface Fake {
  index: number;
  x: number;
  z?: number;
  level?: number;
  creature?: boolean;
  hp?: number;
}
const fake = (f: Fake): Interactable =>
  ({
    index: f.index,
    id: `c${f.index}`,
    definition: { DisplayName: `Beast${f.index}` },
    isAvailable: () => true,
    isCreatureForm: () => f.creature ?? true,
    getLevel: () => f.level ?? 1,
    getHealth: () => f.hp ?? 10,
    origin: () => [f.x, 0, f.z ?? 0],
    horizontalDistanceFrom: (x: number, z: number) => Math.hypot(f.x - x, (f.z ?? 0) - z),
  }) as unknown as Interactable;

const vit: SenseVitals = { hp: 7, maxHp: 10, defense: 0, mp: 3, maxMp: 4, st: 5, maxSt: 6 };

const input = (all: Interactable[], o: Partial<SenseScanInput> = {}): SenseScanInput => ({
  all,
  trunk: { x: 0, z: 0 },
  viewerLevel: 10,
  onScreen: () => true,
  limbs: [],
  vitals: () => vit,
  ...o,
});

const unlocked = (): ManaSense => {
  const s = new ManaSense(T);
  s.noteMana(T.Quest.Count);
  expect(s.learn(5, () => true)).toBe('ok');
  return s;
};

describe('Mana Sense unlock', () => {
  it('is hidden until the Mana quest is done, then costs EvolutionCost', () => {
    const s = new ManaSense(T);
    expect(s.learnCheck(99)).toBe('hidden');
    expect(s.noteMana(T.Quest.Count - 1)).toBe(false);
    expect(s.questDone).toBe(false);
    expect(s.noteMana(5)).toBe(true);
    expect(s.progress).toBe(T.Quest.Count);
    expect(s.noteMana(5)).toBe(false); // already done
    expect(s.learnCheck(T.EvolutionCost - 0.01)).toBe('points');
    let spent = 0;
    expect(s.learn(T.EvolutionCost, (n) => ((spent += n), true))).toBe('ok');
    expect(spent).toBe(T.EvolutionCost);
    expect(T.EvolutionCost).toBe(1);
    expect(s.learnCheck(9)).toBe('known');
    expect(s.active).toBe(true);
    expect(s.level).toBe(1);
  });

  it('range grows per level with no cap; cost grows geometrically', () => {
    const s = unlocked();
    expect(s.range()).toBe(T.BaseRange);
    const c1 = s.upgradeCost();
    expect(c1).toBeCloseTo(T.UpgradeBaseCost);
    for (let i = 0; i < 30; i++) expect(s.upgrade(() => true)).toBe(true);
    expect(s.level).toBe(31);
    expect(s.range()).toBeCloseTo(T.BaseRange + 30 * T.RangePerLevel);
    expect(s.upgradeCost()).toBeCloseTo(T.UpgradeBaseCost * Math.pow(T.UpgradeCostGrowth, 30));
    expect(s.upgrade(() => false)).toBe(false);
  });

  it('toggle is blocked until learned; save round-trips', () => {
    const s = new ManaSense(T);
    expect(s.toggle()).toMatch(/Finish the quest/);
    const u = unlocked();
    u.upgrade(() => true);
    expect(u.toggle()).toBe('Mana Sense off');
    const r = new ManaSense(T);
    r.restore(u.toSave());
    expect(r.toSave()).toEqual(u.toSave());
    r.restore({ progress: 3, learned: true, level: 4, on: true }); // learned without the quest: not trusted
    expect(r.learned).toBe(false);
    expect(r.active).toBe(false);
  });
});

describe('Mana Sense scan', () => {
  it('reads monsters on screen within range, nearest first, with all stats', () => {
    const s = unlocked();
    const near = fake({ index: 1, x: 10, level: 20 });
    const far = fake({ index: 2, x: T.BaseRange + 5 });
    const off = fake({ index: 3, x: 5 });
    const plant = fake({ index: 4, x: 3, creature: false });
    const dead = fake({ index: 5, x: 4, hp: 0 });
    const m = s.scan(input([far, off, near, plant, dead], { onScreen: (it) => it !== off }));
    expect(m.map((x) => x.it.index)).toEqual([1]);
    expect(m[0].title).toBe(`Beast1 Lv 20 · Power ${sensePower(vit, 20, T.Power)} · 10 m`);
    expect(m[0].stats).toBe('HP 7 / 10 · MP 3 / 4 · ST 5 / 6');
    expect(m[0].color).toBe(SPIRIT_EYES.Colors.Stronger);
    expect(m[0].pinned).toBe(false);
  });

  it('feels monsters near any root / branch point even off screen and out of range (pinned)', () => {
    const s = unlocked();
    const byRoot = fake({ index: 1, x: 200, z: 3 });
    const tooFar = fake({ index: 2, x: 200, z: T.LimbRadius + 4 });
    const limb = [
      { x: 0, z: 0 },
      { x: 100, z: 0 },
      { x: 200, z: 0 },
    ];
    const m = s.scan(input([byRoot, tooFar], { onScreen: () => false, limbs: [limb] }));
    expect(m.map((x) => x.it.index)).toEqual([1]);
    expect(m[0].pinned).toBe(true);
    expect(m[0].color).toBe(SPIRIT_EYES.Colors.Weaker);
  });

  it('is empty when off, skips the skipped, and caps the count', () => {
    const s = unlocked();
    const many = Array.from({ length: T.MaxLabels + 5 }, (_, i) => fake({ index: i, x: i + 1 }));
    expect(s.scan(input(many))).toHaveLength(T.MaxLabels);
    expect(s.scan(input(many, { skip: (it) => it.index === 0 }))[0].it.index).toBe(1);
    s.toggle();
    expect(s.scan(input(many))).toEqual([]);
  });

  it('power and limb distance helpers', () => {
    expect(sensePower({ ...vit, defense: 0.5 }, 3, { Health: 1, Mana: 0, Stamina: 0, Level: 0 })).toBe(20);
    expect(sensePower(vit, 2, { Health: 0, Mana: 1, Stamina: 1, Level: 10 })).toBe(30);
    expect(nearestLimb(3, 4, [[{ x: 0, z: 0 }]], 10)).toBe(5);
    expect(nearestLimb(30, 0, [[{ x: 0, z: 0 }]], 10)).toBe(Infinity);
  });
});
