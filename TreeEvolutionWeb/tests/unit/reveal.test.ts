// Skill reveal: hidden skills show up always / at a Tier / after enough hits, are offered and sold only
// once revealed, stay revealed across a save, and tuning validation catches bad rules.
import { describe, expect, it } from 'vitest';
import { RANK, validateRankTuning } from '../../src/data/rankTypes';
import { Evolution } from '../../src/game/evolution';
import { SkillReveal } from '../../src/game/skillReveal';
import { TreeRank } from '../../src/game/treeRank';

function setup() {
  const rank = new TreeRank(RANK);
  const reveal = new SkillReveal(RANK, () => rank.tier, (id) => rank.has(id));
  rank.isRevealed = (id) => reveal.isRevealed(id);
  const evo = new Evolution();
  return { rank, reveal, evo };
}

const rule = (id: string) => RANK.Skills.find((s) => s.Id === id)!.Reveal;

describe('skill reveal', () => {
  it('the tuning reveals Razor Leaves always, Drowse Spores at Tier 1, Morning Mist after hits', () => {
    expect(rule('razor_leaves').Kind).toBe('always');
    expect(rule('drowse_spores')).toEqual({ Kind: 'tier', Tier: 1 });
    expect(rule('morning_mist')).toMatchObject({ Kind: 'event', Event: 'hit' });
  });

  it('only revealed skills are learnable; the first update lists the always-shown ones (taken quietly)', () => {
    const { rank, reveal } = setup();
    expect(reveal.update()).toEqual(['razor_leaves']);
    expect(reveal.update()).toEqual([]);
    expect(rank.learnable()).toEqual(['razor_leaves']);
  });

  it('a hidden skill appears after enough hits, once', () => {
    const { rank, reveal } = setup();
    reveal.update();
    const r = rule('morning_mist');
    const need = r.Kind === 'event' ? r.Count : 0;
    for (let i = 1; i < need; i++) expect(reveal.note('hit')).toEqual([]);
    expect(rank.isRevealed('morning_mist')).toBe(false);
    expect(reveal.note('hit')).toEqual(['morning_mist']);
    expect(reveal.note('hit')).toEqual([]);
    expect(rank.learnable()).toContain('morning_mist');
  });

  it('the breakthrough offers only revealed skills (Tier 1 reveals Drowse Spores)', () => {
    const { rank, reveal, evo } = setup();
    reveal.update();
    evo.add(100, 'quest');
    expect(rank.breakthrough(evo)).toBe('ok');
    expect(rank.choices()).toEqual(['razor_leaves', 'drowse_spores']);
    expect(reveal.update()).toEqual(['drowse_spores']);
    expect(rank.choose('morning_mist')).toBe(false);
  });

  it('learning with Evolution: hidden refused, cost spent, open choice closes when nothing is left', () => {
    const { rank, reveal, evo } = setup();
    reveal.update();
    expect(rank.learn('morning_mist', evo)).toBe('hidden');
    expect(rank.learn('razor_leaves', evo)).toBe('points');
    const cost = RANK.Skills.find((s) => s.Id === 'razor_leaves')!.EvolutionCost;
    evo.add(cost + RANK.Tiers[0].BreakthroughCost, 'quest');
    expect(rank.learn('razor_leaves', evo)).toBe('ok');
    expect(evo.points).toBeCloseTo(RANK.Tiers[0].BreakthroughCost);
    expect(rank.learn('razor_leaves', evo)).toBe('known');
    expect(rank.breakthrough(evo)).toBe('ok');
    expect(rank.choices()).toEqual(['drowse_spores']);
    evo.add(10, 'quest');
    expect(rank.learn('drowse_spores', evo)).toBe('ok');
    expect(rank.choosing).toBe(false);
  });

  it('save / restore keeps counts and reveals, even when the rule is no longer met (rebirth)', () => {
    const a = setup();
    a.reveal.update();
    a.reveal.note('hit', 2);
    a.evo.add(100, 'quest');
    a.rank.breakthrough(a.evo);
    a.reveal.update();
    const s = JSON.parse(JSON.stringify(a.reveal.toSave()));
    const b = setup(); // Tier 0 again, as after a rebirth
    b.reveal.restore(s);
    expect(b.reveal.count('hit')).toBe(2);
    expect(b.rank.isRevealed('drowse_spores')).toBe(true);
    expect(b.reveal.update()).toEqual([]);
    b.reveal.restore(undefined);
    expect(b.reveal.count('hit')).toBe(0);
  });

  it('validation rejects bad reveal rules', () => {
    const bad = (f: (s: (typeof RANK.Skills)[number]) => void) => {
      const t = structuredClone(RANK);
      f(t.Skills[0]);
      return () => validateRankTuning(t);
    };
    expect(bad((s) => (s.Reveal = { Kind: 'tier', Tier: 99 }))).toThrow();
    expect(bad((s) => (s.Reveal = { Kind: 'event', Event: 'nope' as never, Count: 3 }))).toThrow();
    expect(bad((s) => (s.Reveal = { Kind: 'event', Event: 'hit', Count: 0 }))).toThrow();
    expect(bad((s) => (s.EvolutionCost = -1))).toThrow();
  });
});
