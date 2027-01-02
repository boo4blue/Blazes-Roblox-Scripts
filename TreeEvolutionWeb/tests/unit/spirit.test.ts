// Spirit Servant: possession rules, XP split, servant time, fading, saves, the power purchase.
import { describe, expect, it } from 'vitest';
import tuningJson from '../../src/data/tuning.json';
import { DataStore } from '../../src/data/dataStore';
import type { Tuning } from '../../src/data/types';
import { BEAST } from '../../src/data/beastTypes';
import { ESSENCE } from '../../src/data/essenceTypes';
import { SPIRIT } from '../../src/data/spiritTypes';
import { GameClock } from '../../src/game/clock';
import { Interactable } from '../../src/game/interactable';
import { Evolution } from '../../src/game/evolution';
import { BeastPowers } from '../../src/game/beastPowers';
import { CreatureBonds } from '../../src/game/creatureBond';
import { SpiritServant, type SpiritApi } from '../../src/game/spiritServant';
import { SpiritFlight } from '../../src/game/spiritFlight';
import { DROP_OFF_VERB, PASSIVE_TEXT, SpiritLink, flightPitch } from '../../src/game/spiritControl';
import { SpiritBrain } from '../../src/game/spiritBrain';
import { SpiritAutoMove, type AutoJob } from '../../src/game/spiritAutoMove';
import { possessBlock, hostScale, servantSeconds, type BodyFacts } from '../../src/game/spiritHost';
import { addLevels, clampShare, shareText, spiritStats, splitHostXp } from '../../src/game/spiritXp';

const data = new DataStore(tuningJson as unknown as Tuning);
const P = SPIRIT.Possess;
const X = SPIRIT.Xp;
const DAY = 1200;

const facts = (o: Partial<BodyFacts>): BodyFacts => ({ living: true, untouchable: false, fallen: false, heldByOther: false, level: 5, health: 10, maxHealth: 10, tamed: false, distance: 1, ...o });

describe('spirit possession rules', () => {
  it('takes weakened, lower-level or tamed bodies only, within reach', () => {
    expect(possessBlock(P, 3, facts({}))).toMatch(/Too strong/);
    expect(possessBlock(P, 3, facts({ health: P.WeakFraction * 10 }))).toBe('');
    expect(possessBlock(P, 6, facts({}))).toBe('');
    expect(possessBlock(P, 3, facts({ tamed: true }))).toBe('');
    expect(possessBlock(P, 6, facts({ distance: P.Reach + 1 }))).not.toBe('');
    expect(possessBlock(P, 6, facts({ distance: P.Reach + 1 }), true)).toBe('');
    expect(possessBlock(P, 6, facts({ fallen: true }))).not.toBe('');
    expect(possessBlock(P, 6, facts({ heldByOther: true }))).not.toBe('');
  });

  it('adds HostShare of her stats to the body', () => {
    const sp = spiritStats(SPIRIT.Level, 5);
    const k = hostScale(P, sp, { maxHealth: 20, defense: 0, speed: 2, attack: 2 });
    expect(k.health).toBeCloseTo(1 + (P.HostShare * sp.maxHealth) / 20, 6);
    expect(k.attack).toBeCloseTo(1 + (P.HostShare * sp.attack) / 2, 6);
    expect(k.speed).toBeCloseTo(1 + P.HostShare * P.HostSpeedBonus, 6);
    expect(k.defense).toBeGreaterThan(1);
    expect(servantSeconds(P, DAY)).toBe(P.ServantDays * DAY);
  });
});

describe('spirit XP', () => {
  it('a body earns ×HostMultiplier, split by her share', () => {
    const s = splitHostXp(X, 10, 0.49);
    expect(s.total).toBeCloseTo(10 * X.HostMultiplier, 6);
    expect(s.spirit).toBeCloseTo(s.total * 0.49, 6);
    expect(s.host).toBeCloseTo(s.total * 0.51, 6);
    expect(clampShare(X, 0)).toBe(X.MinShare);
    expect(clampShare(X, 2)).toBe(X.MaxShare);
    expect(shareText(0.49)).toBe('Spirit 49% · Monster 51%');
    expect(addLevels(100, 3, 90, 215)).toEqual({ level: 6, xp: 5, gained: 3 });
  });
});

/** A small world: creatures at fixed spots, a tree at the origin, a SpiritServant with a fake host. */
function world() {
  const clock = new GameClock(0.25);
  let now = 0;
  const pos = new Map<number, [number, number, number]>();
  const all: Interactable[] = [];
  const bonds = new CreatureBonds(ESSENCE);
  const bodyXp = new Map<number, number>();
  const notes: string[] = [];
  const cleared: number[] = [];
  const add = (index: number, x: number, z: number, level = 1) => {
    pos.set(index, [x, 0, z]);
    const it = new Interactable(index, 'animal_hare', data, clock, () => pos.get(index)!, 0.5, () => pos.get(index)!, 0.3, () => 0);
    it.setLevel(level);
    all.push(it);
    bonds.attach(it);
    return it;
  };
  let spirit: SpiritServant;
  const api: SpiritApi = {
    now: () => now,
    daySeconds: () => DAY,
    trunk: () => ({ x: 0, z: 0 }),
    worldRadius: () => 0,
    byIndex: (i) => all.find((c) => c.index === i),
    creatures: () => all.filter((c) => c.isCreatureForm() && c.isAvailable()),
    where: (c) => {
      const p = pos.get(c.index);
      return p ? { x: p[0], y: p[1], z: p[2] } : null;
    },
    isBonded: (c) => bonds.isBonded(c),
    isFallen: () => false,
    treeHolds: () => false,
    befriend: (c) => bonds.addTrust(c, ESSENCE.Bond.TrustToBefriend),
    attackOf: () => 1,
    baseStats: (c) => ({ maxHealth: c.maxHealth(), defense: 0, speed: 1 }),
    strikeAgainstHer: () => ({ damage: 1000, interval: 1 }),
    killXp: (lv) => BEAST.Orders.KillXpPerLevel * Math.max(lv, 1),
    rewardKill: (p) => `killed ${p.name}`,
    grantBodyXp: (c, xp) => {
      const keep = spirit.bodyXp(c, xp);
      bodyXp.set(c.index, (bodyXp.get(c.index) ?? 0) + keep);
    },
    clearOrders: (c) => cleared.push(c.index),
    driveFor: (_c, x, z) => ({ x, z, speed: 1, hover: 0, hopHz: 1 }),
    notify: (t) => notes.push(t),
  };
  spirit = new SpiritServant(SPIRIT, api);
  bonds.extraFriend = (c) => spirit.holds(c);
  return { spirit, add, all, bonds, bodyXp, notes, cleared, advance: (s: number) => (now += s), pos };
}

describe('spirit servant', () => {
  it('possesses a lower-level body, which counts as friendly while she is in it', () => {
    const w = world();
    w.spirit.summon();
    const hare = w.add(1, w.spirit.x + 1, 0, 1);
    expect(w.bonds.isFriendly(hare)).toBe(false);
    expect(w.spirit.possess(hare)).toBe('');
    expect(w.spirit.holds(hare)).toBe(true);
    expect(w.bonds.isFriendly(hare)).toBe(true);
    expect(w.bonds.isBonded(hare)).toBe(false);
    w.spirit.release();
    expect(w.bonds.isFriendly(hare)).toBe(false); // back to wild
    expect(w.cleared).toEqual([1]);
  });

  it('refuses a stronger healthy body', () => {
    const w = world();
    w.spirit.summon();
    const big = w.add(1, w.spirit.x + 1, 0, SPIRIT.Level.Start + 2);
    expect(w.spirit.possess(big)).toMatch(/Too strong/);
  });

  it('splits body XP by the slider and makes the body her servant after ServantDays', () => {
    const w = world();
    w.spirit.summon();
    w.spirit.setShare(0.49);
    const hare = w.add(1, w.spirit.x + 1, 0, 1);
    w.spirit.possess(hare);
    const before = w.spirit.xp;
    const keep = w.spirit.bodyXp(hare, 10);
    expect(keep).toBeCloseTo(10 * X.HostMultiplier * 0.51, 6);
    expect(w.spirit.xp - before).toBeCloseTo(10 * X.HostMultiplier * 0.49, 6);
    const need = servantSeconds(P, DAY);
    for (let t = 0; t < need + 1; t += 10) {
      w.advance(10);
      w.spirit.tick(10);
    }
    expect(w.spirit.servants.has(1)).toBe(true);
    expect(w.bonds.isBonded(hare)).toBe(true);
    expect((w.bodyXp.get(1) ?? 0) > 0).toBe(true); // the passive trickle
    w.spirit.release();
    expect(w.bonds.isFriendly(hare)).toBe(true); // stays a friend
  });

  it('pops out unhurt when the body dies', () => {
    const w = world();
    w.spirit.summon();
    const hare = w.add(1, w.spirit.x + 1, 0, 1);
    w.spirit.possess(hare);
    const hp = w.spirit.health;
    hare.applyDamage(1e6, true);
    w.advance(0.1);
    w.spirit.tick(0.1);
    expect(w.spirit.host).toBe(-1);
    expect(w.spirit.health).toBe(hp);
  });

  it('fades at 0 health and re-forms at the tree after ReformSeconds', () => {
    const w = world();
    w.spirit.summon();
    w.spirit.hurt(1e6);
    expect(w.spirit.faded).toBe(true);
    w.advance(SPIRIT.Body.ReformSeconds + 0.1);
    w.spirit.tick(0.1);
    expect(w.spirit.faded).toBe(false);
    expect(w.spirit.health).toBeCloseTo(w.spirit.maxHealth(), 6);
  });

  it('saves and restores level, share, mode, body and servants', () => {
    const w = world();
    w.spirit.summon();
    w.spirit.addXp(SPIRIT.Level.XpPerLevel * 2 + 7);
    w.spirit.setShare(0.8);
    w.spirit.setMode('gather');
    const hare = w.add(1, w.spirit.x + 1, 0, 1);
    w.spirit.possess(hare);
    const save = w.spirit.toSave()!;
    expect(JSON.parse(JSON.stringify(save))).toEqual(save);
    w.spirit.restore(undefined);
    expect(w.spirit.summoned).toBe(false);
    w.spirit.restore(save);
    expect(w.spirit.level).toBe(SPIRIT.Level.Start + 2);
    expect(w.spirit.share).toBeCloseTo(0.8, 6);
    expect(w.spirit.mode).toBe('gather');
    expect(w.spirit.holds(hare)).toBe(true);
    expect(stats(w.spirit.level).maxHealth).toBeCloseTo(w.spirit.maxHealth(), 6);
  });
});

function stats(level: number) {
  return spiritStats(SPIRIT.Level, level);
}

describe('spirit servant power', () => {
  it('can be bought before any friendly creature, for 5 Evolution', () => {
    const b = new BeastPowers(BEAST);
    const ev = new Evolution();
    ev.restore(10);
    expect(b.def('spirit_servant').EvolutionCost).toBe(5);
    expect(b.learn('possession', ev)).toBe('locked');
    expect(b.learn('spirit_servant', ev)).toBe('ok');
    expect(ev.points).toBeCloseTo(5, 6);
    expect(b.unlearned()).toEqual([]); // still not a breakthrough pick before the first friend
  });
});

describe('spirit flight', () => {
  const F = SPIRIT.Fly;
  it('crouches, climbs to cruise height, flies faster, then sinks and settles', () => {
    const f = new SpiritFlight(F);
    f.set(true);
    expect(f.phase).toBe('takeoff');
    f.tick(F.TakeoffSeconds / 2);
    expect(f.height).toBe(0);
    expect(f.crouch()).toBeGreaterThan(0);
    for (let i = 0; i < 200; i++) f.tick(0.05);
    expect(f.phase).toBe('air');
    expect(f.height).toBeCloseTo(F.CruiseHeight, 6);
    expect(f.speedScale()).toBeCloseTo(F.SpeedMultiplier, 6);
    f.set(false);
    expect(f.phase).toBe('landing');
    for (let i = 0; i < 200 && f.phase !== 'ground'; i++) f.tick(0.05);
    expect(f.phase).toBe('ground');
    expect(f.height).toBe(0);
    expect(f.speedScale()).toBe(1);
  });

  it('climbs and dives anywhere between LowHeight and MaxHeight, holds the height, and lands after diving at the bottom', () => {
    const f = new SpiritFlight(F);
    f.climbBy(5); // on the ground: nothing
    expect(f.height).toBe(0);
    f.set(true);
    for (let i = 0; i < 200 && f.phase !== 'air'; i++) f.tick(0.05);
    f.climbBy(1000);
    expect(f.height).toBe(F.MaxHeight);
    for (let i = 0; i < 20; i++) f.tick(0.05);
    expect(f.height).toBe(F.MaxHeight); // holds it
    f.climbBy(-1000);
    expect(f.height).toBe(F.LowHeight);
    expect(f.lift()).toBe(1); // skimming still flies
    expect(f.speedScale()).toBeCloseTo(F.SpeedMultiplier, 6);
    f.dive(true, F.DiveLandSeconds / 2);
    f.dive(false, 0.1); // let go: the count starts again
    f.dive(true, F.DiveLandSeconds / 2);
    expect(f.phase).toBe('air');
    f.dive(true, F.DiveLandSeconds / 2 + 0.01);
    expect(f.phase).toBe('landing');
    for (let i = 0; i < 100 && f.phase !== 'ground'; i++) f.tick(0.05);
    expect(f.phase).toBe('ground');
    f.set(true); // a new takeoff from the ground goes to CruiseHeight again
    for (let i = 0; i < 200 && f.phase !== 'air'; i++) f.tick(0.05);
    expect(f.height).toBeCloseTo(F.CruiseHeight, 6);
  });

  it('flightPitch: level inside the deadzone, the rest of the angle outside it', () => {
    expect(flightPitch(F.LevelDeadzoneDeg - 0.1, F.LevelDeadzoneDeg)).toBe(0);
    expect(flightPitch(-F.LevelDeadzoneDeg, F.LevelDeadzoneDeg)).toBe(0);
    expect(flightPitch(F.LevelDeadzoneDeg + 30, F.LevelDeadzoneDeg)).toBeCloseTo(Math.PI / 6, 9);
    expect(flightPitch(-(F.LevelDeadzoneDeg + 30), F.LevelDeadzoneDeg)).toBeCloseTo(-Math.PI / 6, 9);
    expect(flightPitch(NaN, F.LevelDeadzoneDeg)).toBe(0);
  });

  it('flies on her own to far goals and in the auto modes only', () => {
    expect(SpiritFlight.autoWant(F, 'smart', null)).toBe(false);
    expect(SpiritFlight.autoWant(F, 'smart', F.AutoFlyDistance / 2)).toBe(false);
    expect(SpiritFlight.autoWant(F, 'smart', F.AutoFlyDistance + 1)).toBe(true);
    for (const m of F.AutoFlyModes) expect(SpiritFlight.autoWant(F, m, 1)).toBe(true);
  });

  it('moves faster in the air, drops out of the air when possessing, and saves her height', () => {
    const w = world();
    w.spirit.summon();
    expect(w.spirit.fly(true)).toBe('');
    for (let i = 0; i < 100; i++) {
      w.advance(0.05);
      w.spirit.tick(0.05);
    }
    expect(w.spirit.flight.phase).toBe('air');
    const save = w.spirit.toSave()!;
    expect(save.fly?.air).toBe(true);
    w.spirit.restore(save);
    expect(w.spirit.flight.height).toBeCloseTo(F.CruiseHeight, 6);
    const x0 = w.spirit.x;
    w.spirit.controlled = true;
    w.spirit.setMove(1, 0);
    w.spirit.tick(1);
    expect(w.spirit.x - x0).toBeCloseTo(w.spirit.stats().speed * F.SpeedMultiplier, 6);
    w.spirit.setMove(0, 0);
    const hare = w.add(1, w.spirit.x + 1, 0, 1);
    expect(w.spirit.possess(hare)).toBe('');
    expect(w.spirit.liftHeight()).toBe(0);
    expect(w.spirit.fly(true)).toMatch(/own body/);
  });

  it('Drop off appears while she carries something and starts the trip to the trunk', () => {
    const w = world();
    w.spirit.summon();
    const auto = new SpiritAutoMove(SPIRIT.Tap);
    let deposited = 0;
    const job = (): AutoJob => ({ verb: DROP_OFF_VERB, label: 'the trunk', where: () => ({ x: 0, z: 0, r: 0 }), reach: SPIRIT.Tap.DepositReach, run: () => { deposited++; w.spirit.store.clear(); return ''; } });
    const link = new SpiritLink(w.spirit, { bodyActions: () => [], bodyAct: () => '', energyText: () => '', dropOffJob: () => (w.spirit.store.total > 0 ? job() : null), treeDistance: () => Math.hypot(w.spirit.x, w.spirit.z) }, auto);
    expect(link.begin()).toBe('');
    w.spirit.x = 12;
    w.spirit.z = 0;
    expect(link.actions().some((a) => a.id === 'spirit:dropoff')).toBe(false);
    w.spirit.store.add('Water', 5);
    const btn = link.actions().find((a) => a.id === 'spirit:dropoff')!;
    expect(btn.enabled).toBe(true);
    expect(btn.detail).toMatch(/5\.0 carried · 12\u00a0m to the tree/);
    expect(link.act('spirit:dropoff')).toBe('');
    expect(auto.active).toBe(true);
    const going = link.actions().find((a) => a.id === 'spirit:dropoff')!;
    expect(going.enabled).toBe(false);
    expect(going.detail).toMatch(/on the way/);
    for (let i = 0; i < 400 && auto.active; i++) {
      link.steer(0, 0, 0.05, 0);
      w.spirit.tick(0.05);
    }
    expect(deposited).toBe(1);
    expect(link.actions().some((a) => a.id === 'spirit:dropoff')).toBe(false);
  });

  it('the player flies her where the camera looks: up climbs, down dives, level keeps her height', () => {
    const w = world();
    w.spirit.summon();
    w.spirit.fly(true);
    for (let i = 0; i < 100; i++) w.spirit.tick(0.05);
    const link = new SpiritLink(w.spirit, { bodyActions: () => [], bodyAct: () => '', energyText: () => '' });
    expect(link.begin()).toBe('');
    const v = w.spirit.stats().speed * F.SpeedMultiplier;
    const h0 = w.spirit.flight.height;
    const x0 = w.spirit.x;
    const up = 30 + F.LevelDeadzoneDeg; // 30° climb after the deadzone
    link.steer(1, 0, 1, 1, up, 1);
    w.spirit.tick(1);
    expect(w.spirit.flight.height - h0).toBeCloseTo(v * Math.sin(Math.PI / 6), 6);
    expect(w.spirit.x - x0).toBeCloseTo(v * Math.cos(Math.PI / 6), 6);
    const h1 = w.spirit.flight.height;
    link.steer(1, 0, 1, 1, F.LevelDeadzoneDeg / 2, 1); // nearly level: holds her height
    w.spirit.tick(1);
    expect(w.spirit.flight.height).toBeCloseTo(h1, 6);
    link.steer(-1, 0, 1, 1, up, -1); // backwards while looking up: back and down
    w.spirit.tick(1);
    expect(w.spirit.flight.height).toBeLessThan(h1);
    link.steer(1, 0, 1, 1, -(60), 1); // dive all the way down, then she lands
    for (let i = 0; i < 200 && w.spirit.flight.phase === 'air'; i++) w.spirit.tick(0.1);
    expect(w.spirit.flight.phase).toBe('landing');
    for (let i = 0; i < 50; i++) w.spirit.tick(0.1);
    expect(w.spirit.flight.phase).toBe('ground');
    const hx = w.spirit.x;
    link.steer(1, 0, 1, 1, up, 1); // on the ground the camera pitch does not slow her
    w.spirit.tick(1);
    expect(w.spirit.x - hx).toBeCloseTo(w.spirit.stats().speed, 6);
  });

  it('her storage is saved with her and clamped to the caps', () => {
    const w = world();
    w.spirit.summon();
    w.spirit.store.add('Water', 7);
    w.spirit.store.add('Mana', 1000);
    expect(w.spirit.store.amount('Mana')).toBe(SPIRIT.Storage.Caps.Mana);
    const save = w.spirit.toSave()!;
    w.spirit.store.clear();
    w.spirit.restore(save);
    expect(w.spirit.store.amount('Water')).toBe(7);
    expect(w.spirit.store.amount('Mana')).toBe(SPIRIT.Storage.Caps.Mana);
    w.spirit.restore({ ...save, store: { Water: 9999, Nutrients: -3, Bogus: 5 } as never });
    expect(w.spirit.store.amount('Water')).toBe(SPIRIT.Storage.Caps.Water);
    expect(w.spirit.store.amount('Nutrients')).toBe(0);
    w.spirit.restore(undefined);
    expect(w.spirit.store.total).toBe(0);
  });
});

describe('spirit dash', () => {
  const D = SPIRIT.Dash;
  it('moves her SpeedMultiplier times as far for Seconds, then needs CooldownSeconds', () => {
    const w = world();
    w.spirit.summon();
    w.spirit.controlled = true;
    w.spirit.setMove(1, 0);
    let x = w.spirit.x;
    w.spirit.tick(0.1);
    const walk = w.spirit.x - x;
    expect(walk).toBeGreaterThan(0);
    expect(w.spirit.dashNow()).toBe('');
    x = w.spirit.x;
    w.spirit.tick(0.1);
    expect(w.spirit.x - x).toBeCloseTo(walk * D.SpeedMultiplier, 6);
    expect(w.spirit.dashNow()).toMatch(/Ready in/);
    w.advance(D.Seconds);
    x = w.spirit.x;
    w.spirit.tick(0.1);
    expect(w.spirit.x - x).toBeCloseTo(walk, 6); // over
    w.advance(D.CooldownSeconds);
    expect(w.spirit.dashBlock()).toBe('');
  });

  it('with the stick centred she dashes straight ahead; not in a body, not when not controlled', () => {
    const w = world();
    w.spirit.summon();
    expect(w.spirit.dashBlock()).toMatch(/control/);
    w.spirit.controlled = true;
    w.spirit.heading = Math.PI / 2; // +z
    w.spirit.setMove(0, 0);
    const z = w.spirit.z;
    expect(w.spirit.dashNow()).toBe('');
    w.spirit.tick(0.1);
    expect(w.spirit.z - z).toBeGreaterThan(0);
    const hare = w.add(1, w.spirit.x + 0.5, w.spirit.z, 1);
    expect(w.spirit.possess(hare)).toBe('');
    expect(w.spirit.dashBlock()).toMatch(/own body/);
  });
});

describe('spirit progression in play', () => {
  it('her kills pay Spirit Essence; flying counts for her fly quest; dash cooldown upgrade shortens it', () => {
    const w = world();
    w.spirit.summon();
    const hare = w.add(1, w.spirit.x + 1, 0, 1);
    hare.applyDamage(hare.getHealth() - 0.01, true);
    expect(w.spirit.useSkill('spirit_bolt', hare)).toBe('');
    expect(w.spirit.progress.essence.amount).toBeGreaterThan(0);
    expect(w.notes.at(-1)).toMatch(/Spirit Essence/);
    expect(w.spirit.progress.quests.view('kill').progress).toBe(1);
    w.spirit.controlled = true;
    w.spirit.fly(true);
    for (let i = 0; i < 40; i++) {
      w.advance(0.1);
      w.spirit.setMove(1, 0);
      w.spirit.tick(0.1);
    }
    expect(w.spirit.progress.quests.view('fly').progress).toBeGreaterThan(0);
    w.spirit.progress.essence.add(1000);
    expect(w.spirit.progress.buyUpgrade('dashCooldown')).toBe('');
    const D = SPIRIT.Dash;
    expect(w.spirit.dashNumbers().cooldown).toBeCloseTo(D.CooldownSeconds * w.spirit.progress.upgradeScale('dashCooldown'), 6);
    expect(w.spirit.dashNow()).toBe('');
    w.advance(D.Seconds + w.spirit.dashNumbers().cooldown + 1e-3);
    expect(w.spirit.dashBlock()).toBe('');
  });

  it('the Storage upgrade raises her caps; progression is saved with her', () => {
    const w = world();
    w.spirit.summon();
    const cap = w.spirit.store.capacity('Water');
    w.spirit.progress.essence.add(1000);
    expect(w.spirit.progress.buyUpgrade('storage')).toBe('');
    expect(w.spirit.store.capacity('Water')).toBeCloseTo(cap * w.spirit.progress.upgradeScale('storage'), 6);
    w.spirit.store.add('Water', 1e9);
    const save = w.spirit.toSave()!;
    w.spirit.restore(undefined);
    expect(w.spirit.store.capacity('Water')).toBeCloseTo(cap, 6);
    w.spirit.restore(save);
    expect(w.spirit.progress.upgrades.level('storage')).toBe(1);
    expect(w.spirit.store.amount('Water')).toBeCloseTo(cap * w.spirit.progress.upgradeScale('storage'), 6);
  });
});

describe('spirit passive', () => {
  const brainFor = (w: ReturnType<typeof world>, attacking: Set<number>) =>
    new SpiritBrain(w.spirit, {
      now: () => 0,
      trunk: () => ({ x: 0, z: 0 }),
      where: (c) => {
        const p = w.pos.get(c.index);
        return p ? { x: p[0], y: p[1], z: p[2] } : null;
      },
      creatures: () => w.all.filter((c) => c.isAvailable()),
      isBonded: (c) => w.bonds.isBonded(c),
      isFallen: () => false,
      orderOf: () => null,
      giveHunt: () => {},
      giveGuard: () => {},
      giveGather: () => false,
      attacksUs: (c) => attacking.has(c.index),
    });

  it('off: she bolts a wild monster on her own; on: she leaves it alone', () => {
    for (const passive of [false, true]) {
      const w = world();
      w.spirit.summon();
      w.spirit.setPassive(passive);
      const big = w.add(1, w.spirit.x + 1, w.spirit.z, SPIRIT.Level.Start + 5); // too strong to take
      const hp = big.getHealth();
      brainFor(w, new Set()).tick(1);
      if (passive) expect(big.getHealth()).toBe(hp);
      else expect(big.getHealth()).toBeLessThan(hp);
    }
  });

  it('on: she fights back at a monster attacking the tree side', () => {
    const w = world();
    w.spirit.summon();
    w.spirit.setPassive(true);
    const big = w.add(1, w.spirit.x + 1, w.spirit.z, SPIRIT.Level.Start + 5);
    const hp = big.getHealth();
    const brain = brainFor(w, new Set([1]));
    expect(brain.defendFrom().map((c) => c.index)).toEqual([1]);
    brain.tick(1);
    expect(big.getHealth()).toBeLessThan(hp);
  });

  it('is saved, and the control HUD button flips it', () => {
    const w = world();
    w.spirit.summon();
    const link = new SpiritLink(w.spirit, { bodyActions: () => [], bodyAct: () => '', energyText: () => '' });
    const btn = () => link.actions().find((a) => a.id === 'spirit:passive')!;
    expect(btn().label).toBe(PASSIVE_TEXT.off);
    link.act('spirit:passive');
    expect(w.spirit.passive).toBe(true);
    expect(btn().label).toBe(PASSIVE_TEXT.on);
    const save = w.spirit.toSave()!;
    w.spirit.restore(undefined);
    expect(w.spirit.passive).toBe(false);
    w.spirit.restore(save);
    expect(w.spirit.passive).toBe(true);
    w.spirit.restore({ ...save, passive: undefined }); // old saves
    expect(w.spirit.passive).toBe(false);
  });
});
