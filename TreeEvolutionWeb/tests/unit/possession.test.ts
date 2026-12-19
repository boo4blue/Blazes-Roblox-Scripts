// Step 6b: Possession / Shared Sight link rules (drain incl. distance, gating, snap-back, actions).
import { describe, expect, it } from 'vitest';
import tuningJson from '../../src/data/tuning.json';
import { DataStore } from '../../src/data/dataStore';
import type { Tuning } from '../../src/data/types';
import { BEAST, type PowerId } from '../../src/data/beastTypes';
import { GameClock } from '../../src/game/clock';
import { Interactable } from '../../src/game/interactable';
import { Possession, linkDrain, type PossessionHost } from '../../src/game/possession';

const data = new DataStore(tuningJson as unknown as Tuning);
const T = BEAST.Possession;

function hare(index = 0) {
  return new Interactable(index, 'animal_hare', data, new GameClock(0.25), () => [3, 0.3, 0], 0.5, () => [3, 0, 0], 0.3, () => 0);
}

function setup(opts: { mana?: number; powers?: PowerId[]; friendly?: boolean; at?: { x: number; z: number } } = {}) {
  const state = {
    mana: opts.mana ?? 100,
    powers: new Set<PowerId>(opts.powers ?? ['possession', 'shared_sight']),
    friendly: opts.friendly ?? true,
    pos: { x: opts.at?.x ?? 0, y: 0, z: opts.at?.z ?? 0 },
    pond: null as null | { essence: number; sipped: number },
    prey: null as Interactable | null,
    strikes: 0,
    now: 0,
  };
  const host: PossessionHost = {
    mana: () => state.mana,
    spendMana: (n) => {
      if (state.mana < n) return false;
      state.mana -= n;
      return true;
    },
    hasPower: (id) => state.powers.has(id),
    isFriendly: () => state.friendly,
    trunk: () => ({ x: 0, z: 0 }),
    where: () => state.pos,
    foodNear: () => null,
    pondNear: () =>
      state.pond && {
        label: 'Pond',
        essence: state.pond.essence,
        sip: (dt) => {
          if (state.pond!.essence <= 0) return false;
          state.pond!.sipped += dt;
          return true;
        },
      },
    preyNear: () => state.prey,
    strike: (_it, _prey, cd) => {
      if (state.now < cd.nextStrike) return false;
      cd.nextStrike = state.now + 1;
      state.strikes++;
      return false;
    },
    attackDamage: () => 1,
    around: () => [
      { label: 'Rock', x: 5, z: 0 },
      { label: 'Mushroom', x: -2, z: 0 },
    ],
    now: () => state.now,
  };
  return { state, link: new Possession(T, host) };
}

describe('Possession / Shared Sight', () => {
  it('drains more for stronger creatures and farther from the trunk', () => {
    expect(linkDrain(T, 'possess', 1, 0)).toBeCloseTo(T.DrainBase + T.DrainPerLevel);
    expect(linkDrain(T, 'possess', 5, 0)).toBeCloseTo(T.DrainBase + T.DrainPerLevel * 5);
    expect(linkDrain(T, 'sight', 2, 0)).toBeCloseTo(T.SightDrainBase + T.SightDrainPerLevel * 2);
    expect(linkDrain(T, 'possess', 1, 10)).toBeCloseTo((T.DrainBase + T.DrainPerLevel) * (1 + T.DrainPerMetre * 10));
    expect(linkDrain(T, 'sight', 1, 0)).toBeLessThan(linkDrain(T, 'possess', 1, 0));
    expect(linkDrain(T, 'possess', 0, 0)).toBeCloseTo(linkDrain(T, 'possess', 1, 0)); // level < 1 counts as 1
  });

  it('needs the power, a friendly living creature, enough Mana, and one link at a time', () => {
    const h = hare();
    expect(setup({ powers: [] }).link.block('possess', h)).toMatch(/Possession power/);
    expect(setup({ powers: ['possession'] }).link.block('sight', h)).toMatch(/Shared Sight power/);
    expect(setup({ friendly: false }).link.block('possess', h)).toMatch(/friendly/);
    expect(setup({ mana: 0 }).link.block('possess', h)).toMatch(/Needs .* Mana/);
    const { link } = setup();
    expect(link.start('sight', h)).toBe('');
    expect(link.block('possess', hare(1))).toMatch(/Return to the tree first/);
    link.end('return');
    expect(link.block('possess', hare(1))).toBe('');
  });

  it('spends Mana every tick and snaps back when it runs out', () => {
    const { state, link } = setup({ mana: 10, at: { x: 10, z: 0 } });
    const h = hare();
    const ends: string[] = [];
    link.onEnd = (r) => ends.push(r);
    link.start('possess', h);
    const rate = link.rate();
    expect(rate).toBeCloseTo(linkDrain(T, 'possess', h.getLevel(), 10));
    link.tick(1);
    expect(state.mana).toBeCloseTo(10 - rate);
    for (let i = 0; i < 100 && link.active; i++) link.tick(1);
    expect(link.active).toBeNull();
    expect(ends).toEqual(['mana']);
  });

  it('lets the possessed creature be hurt, never killed: a hit stops at the snap-back health', () => {
    const { link } = setup();
    const h = hare();
    const ends: string[] = [];
    link.onEnd = (r) => ends.push(r);
    h.guard = () => !link.isHost(h); // friendly guard, off while possessed (as wired in app.ts)
    h.floor = () => link.floor(h);
    expect(h.applyDamage(1).dealt).toBe(0); // friendly and not possessed: guarded
    link.start('possess', h);
    const hit = h.applyDamage(h.maxHealth() * 10);
    expect(hit.killed).toBe(false);
    expect(h.getHealth()).toBeCloseTo(T.SnapHealthFraction * h.maxHealth());
    link.tick(0.016);
    expect(ends).toEqual(['hurt']);
    expect(link.floor(h)).toBe(0); // back to normal
    expect(link.block('possess', h)).toMatch(/Too hurt/);
  });

  it('only drives the possessed creature, not one being watched', () => {
    const { link } = setup();
    const h = hare();
    link.start('sight', h);
    expect(link.drive(h)).toBeNull();
    expect(link.actions()).toEqual([]);
    link.end('return');
    link.start('possess', h);
    link.setMove(0.6, -0.8);
    const d = link.drive(h)!;
    expect([d.x, d.z, d.speed]).toEqual([0.6, -0.8, T.HareSpeed]);
    expect(link.drive(hare(1))).toBeNull();
  });

  it('drinks at a pond until it moves away, and attacks on a cooldown', () => {
    const { state, link } = setup();
    const h = hare();
    link.start('possess', h);
    expect(link.actions().find((a) => a.id === 'drink')!.enabled).toBe(false);
    state.pond = { essence: 5, sipped: 0 };
    expect(link.act('drink')).toBe('');
    link.tick(0.5);
    expect(state.pond.sipped).toBeCloseTo(0.5);
    link.setMove(1, 0);
    expect(link.drinking).toBe(false);
    state.prey = hare(2);
    link.act('attack');
    link.act('attack'); // still cooling down
    expect(state.strikes).toBe(1);
    expect(link.actions().find((a) => a.id === 'attack')!.enabled).toBe(false);
    state.now = 2;
    link.act('attack');
    expect(state.strikes).toBe(2);
  });

  it('names the nearest thing in view and breaks the link when the creature stops being friendly', () => {
    const { state, link } = setup();
    const h = hare();
    const ends: string[] = [];
    link.onEnd = (r) => ends.push(r);
    link.start('sight', h);
    expect(link.seen(0)).toBe('Rock · 5.0 m'); // looking along +x: the mushroom behind is out of view
    expect(link.seen(180)).toBe('Mushroom · 2.0 m');
    state.friendly = false;
    link.tick(0.1);
    expect(ends).toEqual(['lost']);
  });
});
