// Step 4: quests (main chain, dailies, events, rewards, save) and rebirth (options, reborn save,
// Legacy bonus, death after the grace years).
import { describe, expect, it } from 'vitest';
import { QUESTS, validateQuestTuning, type QuestDef, type QuestTuning } from '../../src/data/questTypes';
import { RANK } from '../../src/data/rankTypes';
import { QuestLog, applyEvent, formatProgress, type QuestNoticeKind } from '../../src/game/quests';
import { Rebirths, rebornSave } from '../../src/game/rebirth';
import { lifeState } from '../../src/game/lifespan';
import type { GameSave } from '../../src/game/save';

function makeLog(opts: { skill?: boolean; tier?: number; rand?: () => number } = {}) {
  const rewards: string[] = [];
  const notices: string[] = [];
  const state = { skill: opts.skill ?? false, tier: opts.tier ?? 0 };
  const log = new QuestLog(
    QUESTS,
    {
      reward: (d: QuestDef) => rewards.push(d.Id),
      notice: (k: QuestNoticeKind, q) => notices.push(`${k}:${q.def.Id}`),
      hasSkill: () => state.skill,
      tier: () => state.tier,
    },
    opts.rand ?? (() => 0),
  );
  return { log, rewards, notices, state };
}

const def = (id: string) => [...QUESTS.Main, ...QUESTS.Daily].find((d) => d.Id === id)!;

describe('quest events', () => {
  it('only matching events move progress', () => {
    const water = def('m_water');
    expect(applyEvent(water, 0, { type: 'absorb', resource: 'Water', amount: 5 })).toBe(5);
    expect(applyEvent(water, 0, { type: 'absorb', resource: 'Mana', amount: 5 })).toBe(0);
    expect(applyEvent(water, 0, { type: 'kill', target: 'animal_hare' })).toBe(0);
    const hunt = def('m_hunt');
    expect(applyEvent(hunt, 0, { type: 'kill', target: 'animal_hare' })).toBe(1);
    expect(applyEvent(hunt, 0, { type: 'kill', target: 'soil_grub' })).toBe(0);
    expect(applyEvent(def('m_dig'), 2, { type: 'grow', kind: 'root', metres: 0.5 })).toBe(2.5);
    expect(applyEvent(def('m_dig'), 2, { type: 'grow', kind: 'branch', metres: 0.5 })).toBe(2);
    expect(applyEvent(def('m_breakthrough'), 0, { type: 'tier', tier: 1 })).toBe(1);
  });

  it('formats progress as whole numbers capped at the goal', () => {
    expect(formatProgress({ def: def('m_water'), kind: 'main', progress: 7.8, count: 20, accepted: true, done: false })).toBe('7 / 20');
    expect(formatProgress({ def: def('m_water'), kind: 'main', progress: 25, count: 20, accepted: true, done: false })).toBe('20 / 20');
  });
});

describe('main quest chain', () => {
  it('starts on the first quest, advances on completion and pays automatically', () => {
    const { log, rewards, notices } = makeLog();
    log.begin();
    expect(log.main()!.def.Id).toBe('m_water');
    expect(notices).toContain('new:m_water');
    log.handle({ type: 'absorb', resource: 'Water', amount: 12 });
    expect(notices).toContain('progress:m_water');
    log.handle({ type: 'absorb', resource: 'Water', amount: 10 });
    expect(rewards).toEqual(['m_water']);
    expect(notices).toContain('complete:m_water');
    expect(log.main()!.def.Id).toBe('m_hunt');
    expect(log.main()!.progress).toBe(0);
    expect(notices).toContain('new:m_hunt');
  });

  it('a "reach Tier N" quest already met completes the moment it appears', () => {
    const { log, rewards, state } = makeLog();
    const idx = QUESTS.Main.findIndex((d) => d.Id === 'm_breakthrough');
    log.restore({ mainIndex: idx - 1, mainId: QUESTS.Main[idx - 1].Id, mainProgress: 0, dailies: [] });
    state.tier = 1;
    const prev = QUESTS.Main[idx - 1];
    expect(prev.Objective.Type).toBe('dawn'); // the quest before the breakthrough one: survive nights
    for (let i = 0; i < prev.Objective.Count; i++) log.handle({ type: 'dawn' });
    expect(rewards).toContain('m_breakthrough');
    expect(log.main()!.def.Id).toBe(QUESTS.Main[idx + 1].Id);
  });

  it('saves the current quest by id', () => {
    const { log } = makeLog();
    log.restore({ mainIndex: 3, mainId: 'm_befriend', mainProgress: 0, dailies: [] });
    expect(log.main()!.def.Id).toBe('m_befriend');
    expect(log.toSave().mainId).toBe('m_befriend');
  });

  it('maps an old index-only save through the old chain order (quests added since keep their place)', () => {
    const legacy = QUESTS.LegacyMainOrder;
    const { log } = makeLog();
    const old = legacy.indexOf('m_nights');
    log.restore({ mainIndex: old, mainProgress: 1, dailies: [] });
    expect(log.main()!.def.Id).toBe('m_nights');
    expect(QUESTS.Main.findIndex((d) => d.Id === 'm_nights')).toBe(old + 1); // m_befriend was inserted before it
    const done = makeLog().log;
    done.restore({ mainIndex: legacy.length, mainProgress: 0, dailies: [] });
    expect(done.mainDone).toBe(true);
  });

  it('ends after the last quest', () => {
    const { log } = makeLog();
    log.restore({ mainIndex: QUESTS.Main.length, mainProgress: 0, dailies: [] });
    expect(log.main()).toBeNull();
    expect(log.mainDone).toBe(true);
  });
});

describe('daily quests', () => {
  it('need Accept before they count, then pay once', () => {
    const { log, rewards } = makeLog();
    log.rollDailies();
    const d = log.dailyViews()[0];
    const o = d.def.Objective;
    const ev = (): never =>
      (o.Type === 'kill'
        ? { type: 'kill', target: o.Target }
        : o.Type === 'absorb'
          ? { type: 'absorb', resource: o.Target, amount: o.Count }
          : o.Type === 'grow'
            ? { type: 'grow', kind: o.Target, metres: o.Count }
            : { type: o.Type }) as never;
    log.handle(ev());
    expect(log.dailyViews()[0].progress).toBe(0);
    expect(log.accept(d.def.Id)).toBe(true);
    expect(log.accept(d.def.Id)).toBe(false);
    for (let i = 0; i < o.Count; i++) log.handle(ev());
    expect(log.dailyViews()[0].done).toBe(true);
    expect(rewards.filter((r) => r === d.def.Id)).toHaveLength(1);
  });

  it('rolls DailyCount distinct quests and skips skill quests without a skill', () => {
    for (const skill of [false, true]) {
      for (let k = 0; k < 20; k++) {
        const seq = [0.9, 0.1, 0.5, 0.3].map((x) => (x + k * 0.137) % 1);
        let i = 0;
        const { log } = makeLog({ skill, rand: () => seq[i++ % seq.length] });
        log.rollDailies();
        const ids = log.dailyViews().map((v) => v.def.Id);
        expect(ids).toHaveLength(QUESTS.DailyCount);
        expect(new Set(ids).size).toBe(ids.length);
        if (!skill) for (const id of ids) expect(def(id).NeedsSkill).toBeFalsy();
      }
    }
  });

  it('save / restore keeps progress and drops unknown dailies', () => {
    const { log } = makeLog();
    log.begin();
    log.handle({ type: 'absorb', resource: 'Water', amount: 4 });
    const s = log.toSave();
    s.dailies.push({ id: 'nope', accepted: true, progress: 1, done: false });
    const b = makeLog().log;
    expect(b.restore(s)).toBe(true);
    expect(b.main()!.progress).toBe(4);
    expect(b.dailyViews().map((v) => v.def.Id)).toEqual(log.dailyViews().map((v) => v.def.Id));
    expect(b.restore(undefined)).toBe(false);
  });

  it('validation rejects bad tuning', () => {
    const bad = (f: (q: QuestTuning) => void) => {
      const q = structuredClone(QUESTS);
      f(q);
      return () => validateQuestTuning(q);
    };
    expect(bad((q) => (q.Main[0].Objective.Count = 0))).toThrow();
    expect(bad((q) => (q.Daily[0].Id = q.Main[0].Id))).toThrow();
    expect(bad((q) => (q.Main[0].Objective.Target = 'Gold'))).toThrow();
    expect(bad((q) => (q.DailyCount = q.Daily.length + 1))).toThrow();
  });
});

describe('rebirth', () => {
  const save = (): GameSave => ({
    version: 1,
    layout: 'x',
    savedAt: 0,
    resources: { Water: 50 },
    abilities: [],
    objects: {},
    creatures: {},
    camera: { yaw: 0, pitch: 0, mode: 'orbit' as never },
    evolution: 8,
    daySeconds: 9000,
    upgrades: { heartwood: 2 },
    rank: { tier: 2, skills: ['razor_leaves', 'morning_mist'], choosing: false },
    quests: { mainIndex: 3, mainProgress: 0, dailies: [] },
    rebirth: { count: 1, legacy: 1, birthSeconds: 1200 },
  });

  it('resets the life and keeps only the chosen thing', () => {
    const leg = rebornSave(RANK, save(), { kind: 'legacy' });
    expect(leg.rank).toEqual({ tier: 0, skills: [], choosing: false });
    expect(leg.evolution).toBe(0);
    expect(leg.resources).toEqual({});
    expect(leg.upgrades).toEqual({});
    expect(leg.growth).toBeUndefined();
    expect(leg.rebirth).toEqual({ count: 2, legacy: 2, birthSeconds: 9000, pending: true });
    expect(leg.quests!.mainIndex).toBe(3);
    expect(leg.daySeconds).toBe(9000);

    const ev = rebornSave(RANK, save(), { kind: 'evolution' });
    expect(ev.evolution).toBeCloseTo(8 * RANK.Rebirth.KeepEvolutionFraction);
    expect(ev.rebirth!.legacy).toBe(1);

    const sk = rebornSave(RANK, save(), { kind: 'skill', skill: 'morning_mist' });
    expect(sk.rank!.skills).toEqual(['morning_mist']);
    expect(rebornSave(RANK, save(), { kind: 'skill', skill: 'drowse_spores' }).rank!.skills).toEqual([]);
  });

  it('Legacy bonuses stack; options list one per learned skill', () => {
    const r = new Rebirths(RANK);
    expect(r.bonus('EnergyRegen')).toBe(0);
    r.restore({ count: 3, legacy: 2, birthSeconds: 0 });
    expect(r.bonus('EnergyRegen')).toBeCloseTo(RANK.Rebirth.LegacyEnergyRegen * 2);
    expect(r.bonus('Capacity')).toBeCloseTo(RANK.Rebirth.LegacyCapacity * 2);
    expect(r.bonus('RootReach')).toBe(0);
    const opts = r.options(4, ['razor_leaves'], () => 'Razor');
    expect(opts.map((o) => o.choice.kind)).toEqual(['legacy', 'evolution', 'skill']);
    expect(r.canChoose(RANK.Rebirth.MinTier - 1)).toBe(false);
    expect(r.canChoose(RANK.Rebirth.MinTier)).toBe(true);
  });

  it('the tree dies DeathGraceYears after its lifespan', () => {
    const cap = RANK.Tiers[0].LifespanYears;
    const g = RANK.Rebirth.DeathGraceYears;
    expect(lifeState(RANK, 0, cap - 0.1).withered).toBe(false);
    const w = lifeState(RANK, 0, cap + 1);
    expect(w.withered && !w.dead).toBe(true);
    expect(w.graceLeft).toBeCloseTo(g - 1);
    expect(lifeState(RANK, 0, cap + g).dead).toBe(true);
  });
});
