// The tree caring for the Spirit Servant from her card (game/spiritCare.ts).
import { describe, expect, it } from 'vitest';
import { SPIRIT } from '../../src/data/spiritTypes';
import { SpiritCare, type SpiritCareHost } from '../../src/game/spiritCare';

const C = SPIRIT.Care;

function make() {
  const st = { present: true, health: 10, max: 40, xp: 0, essence: 5, normal: 1, spirit: 1, called: 0 };
  const h: SpiritCareHost = {
    present: () => st.present,
    health: () => st.health,
    maxHealth: () => st.max,
    heal: (n) => (st.health = Math.min(st.max, st.health + n)),
    addXp: (n) => (st.xp += n),
    xpPerLevel: () => 100,
    essence: () => st.essence,
    spendEssence: (n) => (st.essence >= n ? ((st.essence -= n), true) : false),
    fruit: () => ({ normal: st.normal, spirit: st.spirit }),
    takeFruit: (spirit) => (spirit ? st.spirit-- > 0 : st.normal-- > 0),
    treeDistance: () => 12,
    callBack: () => st.called++,
  };
  return { st, care: new SpiritCare(C, h) };
}

describe('spirit care', () => {
  it('Heal spends EssenceCost Life Essence for EssenceHealFraction of her max HP; blocked at full health or too little essence', () => {
    const { st, care } = make();
    expect(care.act('heal')).toMatch(/heals \+20\.0 HP/);
    expect(st.essence).toBeCloseTo(5 - C.EssenceCost, 6);
    expect(st.health).toBeCloseTo(10 + C.EssenceHealFraction * 40, 6);
    st.health = 40;
    expect(care.actions().find((a) => a.id === 'heal')!.enabled).toBe(false);
    expect(care.act('heal')).toBe('Her health is full');
    st.health = 1;
    st.essence = 0.5;
    expect(care.act('heal')).toMatch(/Needs 1\.0 Life Essence \(have 0\.5\)/);
    expect(st.health).toBe(1);
  });

  it('fruit heals and gives XP; spirit fruit gives a level of XP; each takes one from the stock', () => {
    const { st, care } = make();
    care.act('fruit');
    expect(st.normal).toBe(0);
    expect(st.health).toBeCloseTo(10 + C.FruitHealFraction * 40, 6);
    expect(st.xp).toBe(C.FruitXp);
    expect(care.actions().find((a) => a.id === 'fruit')!.detail).toBe('No fruit in the stock');
    care.act('spiritFruit');
    expect(st.spirit).toBe(0);
    expect(st.xp).toBe(C.FruitXp + C.SpiritFruitLevels * 100);
  });

  it('call back runs the host; nothing works while she is not here', () => {
    const { st, care } = make();
    expect(care.act('callBack')).toMatch(/heads back/);
    expect(st.called).toBe(1);
    st.present = false;
    expect(care.actions().every((a) => !a.enabled)).toBe(true);
    expect(care.act('callBack')).toBe('She is not here');
    expect(st.called).toBe(1);
  });
});
