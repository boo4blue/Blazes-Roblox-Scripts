import { describe, expect, it } from 'vitest';
import { SPIRIT_EYES } from '../../src/data/spiritEyesTypes';
import { SPIRIT_PROGRESS } from '../../src/data/spiritProgressTypes';
import { SpiritEyes, eyesRange, toneFor, type SpiritEyesHost } from '../../src/game/spiritEyes';
import type { Interactable } from '../../src/game/interactable';

const T = SPIRIT_EYES;

interface Fake {
  index: number;
  name: string;
  x: number;
  creature: boolean;
  level?: number;
  hp?: number;
  res?: Partial<Record<string, [number, number]>>; // amount, capacity
}
const fake = (f: Fake): Interactable =>
  ({
    index: f.index,
    id: f.name,
    definition: { DisplayName: f.name },
    isAvailable: () => true,
    isCreatureForm: () => f.creature,
    getLevel: () => f.level ?? 1,
    getHealth: () => f.hp ?? 5,
    horizontalDistanceFrom: (x: number) => Math.abs(f.x - x),
    amount: (r: string) => f.res?.[r]?.[0] ?? 0,
    capacity: (r: string) => f.res?.[r]?.[1] ?? 0,
  }) as unknown as Interactable;

const setup = (upgrade: number, things: Interactable[], tags: Record<number, string> = {}, viewer = 10) => {
  const host: SpiritEyesHost = {
    upgradeLevel: () => upgrade,
    viewerLevel: () => viewer,
    where: () => ({ x: 0, z: 0 }),
    all: () => things,
    holding: () => null,
    tag: (x) => tags[x.index] ?? '',
  };
  return new SpiritEyes(host, T);
};

describe('Spirit Eyes', () => {
  it('colours by level difference: red ≥ +StrongerBy, green ≤ −WeakerBy, yellow between', () => {
    expect(toneFor(10 + T.StrongerBy, 10, T)).toBe('stronger');
    expect(toneFor(10 + T.StrongerBy - 1, 10, T)).toBe('even');
    expect(toneFor(10, 10, T)).toBe('even');
    expect(toneFor(10 - T.WeakerBy + 1, 10, T)).toBe('even');
    expect(toneFor(10 - T.WeakerBy, 10, T)).toBe('weaker');
  });

  it('range: locked at 0, BaseRange at level 1, +RangePerLevel above', () => {
    expect(eyesRange(0, T)).toBe(0);
    expect(eyesRange(1, T)).toBe(T.BaseRange);
    expect(eyesRange(3, T)).toBe(T.BaseRange + 2 * T.RangePerLevel);
  });

  it('is an upgrade in her menu', () => {
    const u = SPIRIT_PROGRESS.Upgrades.find((x) => x.Id === 'eyes');
    expect(u?.Label).toBe('Spirit Eyes');
    expect(u!.MaxLevel).toBeUndefined(); // no level cap: range keeps growing
  });

  it('cannot be turned on while locked; toggles once bought; shows nothing while off', () => {
    const things = [fake({ index: 1, name: 'Hare', x: 5, creature: true })];
    const locked = setup(0, things);
    expect(locked.toggle()).toMatch(/Buy Spirit Eyes/);
    expect(locked.active).toBe(false);
    const e = setup(1, things);
    expect(e.scan()).toEqual([]);
    expect(e.toggle()).toMatch(/on: 40 m/);
    expect(e.active).toBe(true);
    expect(e.scan().length).toBe(1);
    expect(e.toggle()).toBe('Spirit Eyes off');
    expect(e.scan()).toEqual([]);
  });

  it('labels monsters (coloured, tagged) and resources (amounts) in range, nearest first', () => {
    const things = [
      fake({ index: 1, name: 'Bog King', x: 30, creature: true, level: 26 }),
      fake({ index: 2, name: 'Hare', x: 10, creature: true, level: 2 }),
      fake({ index: 3, name: 'Toad', x: 20, creature: true, level: 9 }),
      fake({ index: 4, name: 'Far Wolf', x: T.BaseRange + 1, creature: true, level: 9 }),
      fake({ index: 5, name: 'Dead', x: 3, creature: true, hp: 0 }),
      fake({ index: 6, name: 'Berry Bush', x: 8, creature: false, res: { Nutrients: [3, 5] } }),
      fake({ index: 7, name: 'Empty Bush', x: 8, creature: false, res: { Nutrients: [0, 5] } }),
      fake({ index: 8, name: 'Rock', x: 8, creature: false }),
    ];
    const e = setup(1, things, { 3: 'tamed', 1: "Old Jaw's crew" });
    e.toggle();
    const m = e.scan();
    expect(m.map((x) => x.it.index)).toEqual([2, 3, 1, 6]);
    expect(m[0]).toMatchObject({ text: 'Hare Lv 2 · 10 m', color: T.Colors.Weaker });
    expect(m[1]).toMatchObject({ text: 'Toad Lv 9 · tamed · 20 m', color: T.Colors.Even });
    expect(m[2]).toMatchObject({ text: "Bog King Lv 26 · Old Jaw's crew · 30 m", color: T.Colors.Stronger });
    expect(m[3]).toMatchObject({ kind: 'resource', text: 'Berry Bush · Nutrients 3.0 / 5.0 · 8 m', color: T.Colors.Resource });
  });

  it('keeps its toggle through a save', () => {
    const e = setup(1, []);
    e.toggle();
    const f = setup(1, []);
    f.restore(e.toSave());
    expect(f.active).toBe(true);
    f.restore(undefined);
    expect(f.active).toBe(false);
  });
});
