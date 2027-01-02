import { describe, expect, it } from 'vitest';
import { HUMAN } from '../../src/data/humanTypes';
import { PLAYER } from '../../src/data/playerTypes';
import { RoleState } from '../../src/game/role';
import { PlayerLink } from '../../src/game/player/playerLink';
import { HumanCharacter, type HumanApi } from '../../src/game/human/humanState';
import type { Interactable } from '../../src/game/interactable';

function me() {
  const clock = { t: 0 };
  const foe = { index: 1, id: 'hare', hp: 1000, definition: { DisplayName: 'Hare' }, getLevel: () => 1, levelDef: () => undefined, isAvailable: () => true, applyDamage: (d: number) => ((foe.hp -= d), { killed: foe.hp <= 0 }) };
  const api: HumanApi = {
    now: () => clock.t,
    worldRadius: () => 1000,
    byIndex: () => foe as unknown as Interactable,
    creatures: () => [foe as unknown as Interactable],
    where: () => ({ x: 1, y: 0, z: 0 }),
    isFoe: () => true,
    strikeAgainst: () => ({ damage: 1, interval: 1 }),
    killXp: () => 10,
    rewardKill: () => '',
    gather: () => '',
    notify: () => {},
  };
  const h = new HumanCharacter(HUMAN, api);
  return { h, clock, foe, link: new PlayerLink(HUMAN, PLAYER, h) };
}

describe('role', () => {
  it('starts as the tree and needs a gender the first time you become a human', () => {
    const r = new RoleState();
    expect(r.role).toBe('tree');
    expect(r.choose('human')).not.toBe('');
    expect(r.role).toBe('tree');
    const seen: string[] = [];
    r.onChange = (x) => seen.push(x);
    expect(r.choose('human', 'female')).toBe('');
    expect(r.role).toBe('human');
    r.choose('tree');
    expect(r.choose('human')).toBe(''); // gender kept
    expect(r.gender).toBe('female');
    expect(seen).toEqual(['human', 'tree', 'human']);
  });

  it('saves and restores; a human role without a gender falls back to the tree', () => {
    const r = new RoleState();
    r.choose('human', 'male');
    const back = new RoleState();
    back.restore(r.toSave());
    expect(back.toSave()).toEqual({ role: 'human', gender: 'male' });
    const bad = new RoleState();
    bad.restore({ role: 'human', gender: null });
    expect(bad.role).toBe('tree');
  });
});

describe('player link', () => {
  it('cannot start without a body; steering moves the human', () => {
    const { h, link } = me();
    expect(link.begin()).not.toBe('');
    h.appear('You', 0, 0);
    expect(link.begin()).toBe('');
    expect(h.controlled).toBe(true);
    link.steer(1, 0);
    h.tick(1);
    expect(h.x).toBeGreaterThan(0);
    link.end();
    expect(h.controlled).toBe(false);
  });

  it('offers Strike and Throw Stone and uses them on the nearest foe', () => {
    const { h, link, foe } = me();
    h.appear('You', 0, 0);
    link.begin();
    const acts = link.actions();
    expect(acts.map((a) => a.label)).toEqual(['Strike', 'Throw Stone']);
    expect(acts.every((a) => a.enabled)).toBe(true);
    const before = foe.hp;
    expect(link.act('skill:strike')).toBe('');
    expect(foe.hp).toBeLessThan(before);
    expect(link.actions()[0].enabled).toBe(false); // cooling down
    expect(link.status().title).toBe('You');
  });
});
