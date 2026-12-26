import { describe, expect, it } from 'vitest';
import { HUMAN } from '../../src/data/humanTypes';
import { HumanArrival } from '../../src/game/human/humanArrival';
import { HumanGifts } from '../../src/game/human/humanGifts';

const DAY = 600;

function setup(stock = { normal: 2, spirit: 1 }, essence = 5, distance = 12) {
  const clock = { t: 0 };
  const a = new HumanArrival(HUMAN.Arrival, { now: () => clock.t, daySeconds: () => DAY, trunk: () => ({ x: 0, z: 0 }), worldRadius: () => 1000, random: () => 0.25 });
  const s = { stock: { ...stock }, essence, distance };
  const g = new HumanGifts(HUMAN.Arrival, {
    block: () => a.giftBlock(s.distance),
    trust: () => a.trust,
    giftTrust: (x) => a.giftTrust(x),
    give: (x) => a.give(x),
    name: () => 'Aren',
    fruit: () => s.stock,
    takeFruit: (spirit) => {
      const k = spirit ? 'spirit' : 'normal';
      if (s.stock[k] <= 0) return false;
      s.stock[k]--;
      return true;
    },
    essence: () => s.essence,
    spendEssence: (n) => {
      if (s.essence < n) return false;
      s.essence -= n;
      return true;
    },
  });
  const arrive = () => {
    clock.t = HUMAN.Arrival.FirstDays * DAY;
    a.tick();
    a.reached();
  };
  return { a, g, s, arrive };
}

describe('human gifts', () => {
  it('are all blocked while nobody is here', () => {
    const { g } = setup();
    for (const v of g.actions()) {
      expect(v.enabled).toBe(false);
      expect(v.detail).toBe('No villager is here');
    }
  });

  it('pay from the stock and essence and add trust, showing the numbers', () => {
    const { a, g, s, arrive } = setup();
    arrive();
    const fruit = g.actions().find((v) => v.id === 'fruit')!;
    expect(fruit.enabled).toBe(true);
    expect(fruit.label).toBe('Give Fruit (2)');
    expect(fruit.detail).toContain(`/ ${HUMAN.Arrival.TrustToJoin}`);
    g.act('fruit');
    expect(s.stock.normal).toBe(1);
    expect(a.trust).toBe(HUMAN.Arrival.FruitTrust);
    g.act('essence');
    expect(s.essence).toBe(5 - HUMAN.Arrival.EssenceGiftCost);
  });

  it('say what is missing and spend nothing', () => {
    const { a, g, s, arrive } = setup({ normal: 0, spirit: 0 }, 0);
    arrive();
    for (const v of g.actions()) expect(v.enabled).toBe(false);
    expect(g.act('fruit')).toBe('No fruit in the stock');
    expect(g.act('essence')).toContain('Needs');
    expect(a.trust).toBe(0);
    expect(s.essence).toBe(0);
  });

  it('are blocked when the villager is too far from the tree', () => {
    const { a, g, arrive } = setup(undefined, 5, 100);
    arrive();
    expect(g.actions()[0].detail).toContain('Too far');
    g.act('fruit');
    expect(a.trust).toBe(0);
  });

  it('make the villager join at the trust goal', () => {
    const { a, g, arrive } = setup({ normal: 10, spirit: 0 }, 0);
    arrive();
    let last = '';
    for (let i = 0; i < 10 && a.phase !== 'joined'; i++) last = g.act('fruit');
    expect(a.phase).toBe('joined');
    expect(last).toContain('joins the tree');
    expect(g.actions()[0].detail).toBe('They already follow the tree');
  });
});
