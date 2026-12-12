import { describe, expect, it } from 'vitest';
import { HUMAN } from '../../src/data/humanTypes';
import { HumanArrival } from '../../src/game/human/humanArrival';
import { HumanCharacter, humanStats, type HumanApi } from '../../src/game/human/humanState';
import type { Interactable } from '../../src/game/interactable';

const DAY = 600;

function arrival() {
  const clock = { t: 0 };
  const a = new HumanArrival(HUMAN.Arrival, { now: () => clock.t, daySeconds: () => DAY, trunk: () => ({ x: 0, z: 0 }), worldRadius: () => 1000, random: () => 0.25 });
  return { a, clock };
}

function fakeCreature(index: number, hp: number, level = 1) {
  const c = {
    index,
    id: 'hare',
    hp,
    definition: { DisplayName: 'Hare' },
    getLevel: () => level,
    levelDef: () => undefined,
    isAvailable: () => c.hp > 0,
    applyDamage: (d: number) => {
      c.hp -= d;
      return { killed: c.hp <= 0 };
    },
  };
  return c;
}

function human(creatures: ReturnType<typeof fakeCreature>[] = [], pos: Record<number, [number, number]> = {}) {
  const clock = { t: 0 };
  const notes: string[] = [];
  let gathered = 0;
  const api: HumanApi = {
    now: () => clock.t,
    worldRadius: () => 1000,
    byIndex: (i) => creatures.find((c) => c.index === i) as unknown as Interactable,
    creatures: () => creatures.filter((c) => c.hp > 0) as unknown as Interactable[],
    where: (it) => {
      const p = pos[(it as unknown as { index: number }).index];
      return p ? { x: p[0], y: 0, z: p[1] } : null;
    },
    isFoe: () => true,
    strikeAgainst: () => ({ damage: 10, interval: 1 }),
    killXp: (lv) => 15 * lv,
    rewardKill: (p, by) => `${by} killed the ${p.name}`,
    gather: (_x, _z, _r, amount) => {
      gathered += amount;
      return `+${amount}`;
    },
    notify: (t) => notes.push(t),
  };
  const h = new HumanCharacter(HUMAN, api);
  return { h, clock, notes, gathered: () => gathered };
}

describe('human arrival', () => {
  it('comes after FirstDays, walks to a wait point and joins on enough trust', () => {
    const { a, clock } = arrival();
    expect(a.tick()).toBeNull();
    expect(a.dueIn()).toBeCloseTo(HUMAN.Arrival.FirstDays * DAY);
    clock.t = HUMAN.Arrival.FirstDays * DAY;
    expect(a.tick()).toBe('arrive');
    expect(a.phase).toBe('walking');
    const sp = a.spawnPoint();
    expect(Math.hypot(sp.x, sp.z)).toBeCloseTo(1000 * HUMAN.Arrival.SpawnRadiusFraction);
    const w = a.waitPoint(sp.x, sp.z);
    expect(Math.hypot(w.x, w.z)).toBeCloseTo(HUMAN.Arrival.WaitDistance);
    expect(a.giftBlock(500)).toMatch(/Too far/);
    expect(a.giftBlock(HUMAN.Arrival.WaitDistance)).toBe('');
    a.reached();
    let joined = false;
    for (let i = 0; i < 10 && !joined; i++) joined = a.give('fruit');
    expect(joined).toBe(true);
    expect(a.phase).toBe('joined');
    expect(a.trust).toBeGreaterThanOrEqual(HUMAN.Arrival.TrustToJoin);
  });
  it('schedules the next villager NextDays after a death and saves', () => {
    const { a, clock } = arrival();
    clock.t = 5000;
    a.lost();
    expect(a.phase).toBe('away');
    expect(a.dueIn()).toBeCloseTo(HUMAN.Arrival.NextDays * DAY);
    const b = arrival().a;
    b.restore(a.toSave());
    expect(b.dueAt).toBe(a.dueAt);
  });
});

describe('human character', () => {
  it('levels up from kills and keeps unlimited levels', () => {
    const hare = fakeCreature(1, 3, 2);
    const { h } = human([hare], { 1: [1, 0] });
    h.appear('Aren', 0, 0);
    expect(h.useSkill('strike')).toBe('');
    expect(hare.hp).toBeLessThanOrEqual(0);
    expect(h.xp).toBe(30);
    h.addXp(HUMAN.Level.XpPerLevel * 40);
    expect(h.level).toBe(41);
    expect(h.maxHealth()).toBe(humanStats(HUMAN, 41).maxHealth);
  });
  it('respects range and cooldown, and gathers', () => {
    const hare = fakeCreature(1, 1000);
    const { h, clock, gathered } = human([hare], { 1: [5, 0] });
    h.appear('Mira', 0, 0);
    expect(h.useSkill('strike')).toMatch(/No enemy/);
    expect(h.useSkill('throw_stone')).toBe('');
    expect(h.useSkill('throw_stone')).toMatch(/Ready in/);
    clock.t += HUMAN.Skills.find((s) => s.Id === 'throw_stone')!.CooldownSeconds;
    expect(h.useSkill('throw_stone')).toBe('');
    expect(h.useSkill('gather')).toBe('');
    expect(gathered()).toBe(HUMAN.Gather.Amount);
  });
  it('dies for good at 0 health: onDeath fires once', () => {
    const { h } = human();
    h.appear('Tobin', 0, 0);
    let deaths = 0;
    h.onDeath = () => deaths++;
    h.hurt(1e6);
    h.hurt(1e6);
    expect(deaths).toBe(1);
    expect(h.present).toBe(false);
    expect(h.toSave()).toBeUndefined();
  });
  it('walks to a goal at its goal speed without overshooting, and the stick steers it', () => {
    const { h } = human();
    h.appear('Lysa', 0, 0);
    h.goal = { x: 10, z: 0 };
    h.goalSpeed = 2;
    h.tick(1);
    expect(h.x).toBeCloseTo(2);
    for (let i = 0; i < 20; i++) h.tick(1);
    expect(h.goal).toBeNull();
    expect(h.x).toBeCloseTo(10, 0);
    h.controlled = true;
    h.setMove(0, 1);
    h.tick(1);
    expect(h.z).toBeCloseTo(humanStats(HUMAN, 1).speed);
  });
  it('a hit creature strikes back while close', () => {
    const hare = fakeCreature(1, 1000);
    const { h, clock } = human([hare], { 1: [1, 0] });
    h.appear('Corin', 0, 0);
    h.useSkill('strike');
    const hp = h.health;
    clock.t += 0.1;
    h.tick(0.1);
    expect(h.health).toBeLessThan(hp);
  });
});
