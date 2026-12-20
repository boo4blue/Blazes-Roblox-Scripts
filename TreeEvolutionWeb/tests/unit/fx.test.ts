// Visual effects without a browser: the tuning check, the particle pool (spawn, fades, death, capacity,
// aim), creature body motions, the creature director (merged numbers, heals, kills, state words, coming
// out of the ground, trails), the tree's effects (skills, tip actions, areas, root pulses, wrap vines),
// card actions and moments (level-up, befriend, revive pillar, brew, skill points) against recording hosts.
import { describe, expect, it } from 'vitest';
import tuningJson from '../../src/data/tuning.json';
import { DataStore } from '../../src/data/dataStore';
import type { Tuning } from '../../src/data/types';
import { BEAST, type AbilityDef, type AbilityId } from '../../src/data/beastTypes';
import { FX, validateFxTuning, type FxTuning, type ParticleRecipe } from '../../src/data/fxTypes';
import { GameClock } from '../../src/game/clock';
import { Interactable } from '../../src/game/interactable';
import { ParticlePool } from '../../src/world/fx/particlePool';
import { CreatureMotion } from '../../src/world/fx/creatureMotion';
import { FxDirector, fmtAmount, type FxBody, type FxHost } from '../../src/world/fx/fxDirector';
import { TreeFx, alongFromTip, type FxZone, type Point3 } from '../../src/world/fx/treeFx';
import { MomentFx } from '../../src/world/fx/momentFx';
import { pillarShape } from '../../src/world/fx/lightPillar';

const clone = (): FxTuning => JSON.parse(JSON.stringify(FX)) as FxTuning;
const def = (id: AbilityId): AbilityDef => BEAST.Abilities.List.find((a) => a.Id === id)!;

const recipe = (o: Partial<ParticleRecipe> = {}): ParticleRecipe => ({
  Sprite: 'soft',
  Additive: true,
  Count: 4,
  Shape: 'sphere',
  Radius: 0,
  Speed: [0, 0],
  Life: [1, 1],
  Size: [0.2, 0.4],
  ColorStart: [1, 0.5, 0],
  ColorEnd: [0, 0.5, 1],
  Intensity: 1,
  Gravity: 0,
  Drag: 0,
  Spin: 0,
  Orbit: 0,
  Up: 0,
  Upright: false,
  Spread: 0,
  ...o,
});

describe('fx tuning', () => {
  it('bloom only catches glows, not sunlit surfaces (2026-12-20: lit sapling leaves by the eye camera hazed the screen)', () => {
    expect(FX.Bloom.Threshold).toBeGreaterThan(1);
  });
  it('the shipped file is valid and every ability with an effect is a real ability', () => {
    expect(() => validateFxTuning(clone())).not.toThrow();
    const ids = BEAST.Abilities.List.map((a) => a.Id as string);
    for (const id of Object.keys(FX.Abilities)) expect(ids).toContain(id);
  });

  it('rejects unknown sprites, unknown recipes, colours over 1 and bad fades', () => {
    const a = clone();
    a.Recipes.kick_sparks.Sprite = 'nope' as ParticleRecipe['Sprite'];
    expect(() => validateFxTuning(a)).toThrow(/unknown sprite/);
    const b = clone();
    b.Abilities.kick.Burst.push('missing');
    expect(() => validateFxTuning(b)).toThrow(/unknown recipe missing/);
    const c = clone();
    c.Recipes.kick_sparks.ColorStart = [1.5, 1, 1];
    expect(() => validateFxTuning(c)).toThrow(/colours/);
    const d = clone();
    d.Particles.FadeOutFrom = 0;
    expect(() => validateFxTuning(d)).toThrow(/fades/);
  });
});

describe('particle pool', () => {
  it('spawns Count × scale particles and drops the rest when full', () => {
    const p = new ParticlePool(10, 0, 0.5, () => 0.5);
    expect(p.emit(recipe({ Count: 4 }), 0, 0, 0)).toBe(4);
    expect(p.emit(recipe({ Count: 4 }), 0, 0, 0, { countScale: 0.5 })).toBe(2);
    expect(p.emit(recipe({ Count: 8 }), 0, 0, 0)).toBe(4); // only 4 places left
    expect(p.count).toBe(10);
    expect(p.emit(recipe(), 0, 0, 0)).toBe(0);
  });

  it('fades in, holds, fades out; colour and size go from start to end', () => {
    const p = new ParticlePool(4, 0.1, 0.5, () => 0.5);
    p.emit(recipe({ Count: 1, Life: [1, 1] }), 0, 0, 0);
    expect(p.outColor[3]).toBe(0); // age 0: invisible
    p.update(0.05);
    expect(p.outColor[3]).toBeCloseTo(0.5, 5); // half way through the fade in
    p.update(0.25); // age 0.3
    expect(p.outColor[3]).toBeCloseTo(1, 5);
    expect(p.outSize[0]).toBeCloseTo(0.2 + 0.2 * 0.3, 5);
    expect(p.outColor[0]).toBeCloseTo(1 - 0.3, 5); // red 1 -> 0
    p.update(0.45); // age 0.75: half way out
    expect(p.outColor[3]).toBeCloseTo(0.5, 5);
  });

  it('Intensity scales the colour (glow brighter than white)', () => {
    const p = new ParticlePool(2, 0, 0.5, () => 0.5);
    p.emit(recipe({ Count: 1, Intensity: 2, ColorStart: [0.5, 0.25, 0], ColorEnd: [0.5, 0.25, 0] }), 0, 0, 0);
    expect([p.outColor[0], p.outColor[1]]).toEqual([1, 0.5]);
  });

  it('dead particles are removed and the live ones stay packed at the front', () => {
    const p = new ParticlePool(8, 0, 0.5, () => 0.5);
    p.emit(recipe({ Count: 2, Life: [0.2, 0.2] }), 0, 0, 0);
    p.emit(recipe({ Count: 3, Life: [1, 1] }), 5, 0, 0);
    p.update(0.3);
    expect(p.count).toBe(3);
    for (let i = 0; i < 3; i++) expect(p.pos[i * 3]).toBe(5); // the long-lived ones moved down
    p.update(1);
    expect(p.count).toBe(0);
  });

  it('moves by speed, gravity and Up; Drag slows it', () => {
    const p = new ParticlePool(2, 0, 0.5, () => 0.5);
    p.emit(recipe({ Count: 1, Shape: 'up', Speed: [1, 1], Up: 1, Gravity: -10 }), 0, 0, 0);
    const vy0 = p.vel[1];
    expect(vy0).toBeCloseTo(2, 5); // 1 × speed + Up 1
    p.update(0.1);
    expect(p.vel[1]).toBeCloseTo(1, 5);
    expect(p.pos[1]).toBeCloseTo(0.1, 5);
    const q = new ParticlePool(2, 0, 0.5, () => 0.5);
    q.emit(recipe({ Count: 1, Shape: 'forward', Speed: [2, 2], Drag: 5 }), 0, 0, 0, { dirX: 0, dirZ: 1 });
    q.update(0.2);
    expect(q.vel[2]).toBeGreaterThan(0); // forward is +z
    expect(Math.hypot(q.vel[0], q.vel[1], q.vel[2])).toBeLessThan(2 * Math.exp(-5 * 0.2) * 1.1 + 1e-6);
  });

  it('a ring starts on the circle and an orbit keeps its distance from the centre', () => {
    const p = new ParticlePool(4, 0, 0.5, () => 0.25);
    p.emit(recipe({ Count: 1, Shape: 'ring', Radius: 2 }), 1, 0, 1);
    expect(Math.hypot(p.pos[0] - 1, p.pos[2] - 1)).toBeCloseTo(2, 5);
    const q = new ParticlePool(4, 0, 0.5, () => 0.25);
    q.emit(recipe({ Count: 1, Shape: 'orbit', Radius: 1, Orbit: 3 }), 0, 0, 0);
    const before = Math.atan2(q.pos[2], q.pos[0]);
    q.update(0.1);
    expect(Math.hypot(q.pos[0], q.pos[2])).toBeCloseTo(1, 5);
    expect(Math.atan2(q.pos[2], q.pos[0]) - before).toBeCloseTo(0.3, 5);
  });
});

describe('creature motion', () => {
  const kick = FX.Motions.kick;

  it('lunges out along the direction and comes back; then stops', () => {
    const m = new CreatureMotion();
    m.play(kick, 0, 3); // not a unit vector
    const mid = m.update(kick.Seconds / 2)!;
    expect(mid.dirX).toBeCloseTo(0, 6);
    expect(mid.dirZ).toBeCloseTo(1, 6);
    expect(mid.forward).toBeCloseTo(kick.Lunge, 5);
    expect(m.update(kick.Seconds / 2 - 1e-4)!.forward).toBeCloseTo(0, 2);
    expect(m.update(0.01)).toBeNull();
    expect(m.playing).toBe(false);
  });

  it('a zero direction faces +x; Pop grows from 1 − Pop to full size', () => {
    const m = new CreatureMotion();
    const emerge = FX.Motions.emerge;
    expect(emerge.Pop).toBeGreaterThan(0);
    m.play(emerge, 0, 0);
    const first = m.update(1e-6)!;
    expect(first.dirX).toBe(1);
    expect(first.scale).toBeCloseTo(1 - emerge.Pop, 4);
    const late = m.update(emerge.Seconds * 0.999)!;
    expect(late.scale).toBeCloseTo(1, 2);
  });
});

// A recording host: creatures are plain objects with the parts the director reads.
function makeDirector(tweak: (t: FxTuning) => void = () => {}) {
  const t = clone();
  tweak(t);
  const emitted: string[] = [];
  const numbers: { text: string; kind: string; y: number }[] = [];
  const motions: string[] = [];
  const flashes: number[][] = [];
  const state = { stunned: false, drowsy: false, under: false, soaring: false, active: false };
  const list: Interactable[] = [];
  const body = (): FxBody => ({
    root: { position: { x: 0, y: 0, z: 0 } },
    playMotion: (d) => motions.push(Object.entries(t.Motions).find(([, m]) => m === d)?.[0] ?? '?'),
    flash: (c) => flashes.push(c),
  });
  const host: FxHost = {
    emit: (r) => (emitted.push(r), 1),
    number: (text, kind, _x, y) => numbers.push({ text, kind, y }),
    body,
    creatures: () => list,
    abilities: () => [def('dash')],
    isActive: () => state.active,
    drowsy: () => state.drowsy,
    stunned: () => state.stunned,
    underground: () => state.under,
    soaring: () => state.soaring,
  };
  const d = new FxDirector(t, host);
  const it = { index: 7, focusPoint: () => [0, 1, 0], events: {} } as unknown as Interactable;
  list.push(it);
  return { t, d, it, emitted, numbers, motions, flashes, state };
}

describe('fx director', () => {
  it('formats amounts: one decimal from 1, two below', () => {
    expect(fmtAmount(2.54)).toBe('2.5');
    expect(fmtAmount(0.57)).toBe('0.57');
    expect(fmtAmount(0.996)).toBe('1.0');
  });

  it('hits within the merge window become one summed number, with sparks, a red flash and a flinch', () => {
    const { t, d, it, emitted, numbers, motions, flashes } = makeDirector();
    d.hurt(it, 0.5, false);
    d.update(t.Numbers.MergeSeconds / 2);
    d.hurt(it, 0.75, false);
    expect(numbers).toEqual([]);
    d.update(t.Numbers.MergeSeconds / 2 + 1e-3);
    expect(numbers.map((n) => n.text)).toEqual(['−1.3']);
    expect(numbers[0].kind).toBe('damage');
    expect(emitted.filter((r) => t.Events.hit.includes(r)).length).toBe(2 * t.Events.hit.length);
    expect(flashes[0]).toEqual(t.HitFlash.Damage);
    expect(motions).toEqual(['flinch', 'flinch']);
    expect(d.pendingCount).toBe(0);
  });

  it('a kill shows its number at once with the kill burst, and no flinch', () => {
    const { t, d, it, emitted, numbers, motions } = makeDirector();
    d.hurt(it, 2, true);
    expect(numbers.map((n) => n.text)).toEqual(['−2.0']);
    expect(emitted).toEqual(expect.arrayContaining(t.Events.kill));
    expect(motions).toEqual([]);
  });

  it('heals: a green number, motes and a green flash; tiny regen shows nothing; with a hit it stacks above', () => {
    const { t, d, it, emitted, numbers, flashes } = makeDirector();
    d.healed(it, t.Numbers.MinHeal / 2);
    d.update(t.Numbers.MergeSeconds + 0.01);
    expect(numbers).toEqual([]);
    d.healed(it, 0.4);
    d.hurt(it, 0.2, false);
    d.update(t.Numbers.MergeSeconds + 0.01);
    expect(numbers.map((n) => n.text)).toEqual(['−0.20', '+0.40']);
    expect(numbers[1].kind).toBe('heal');
    expect(numbers[1].y).toBeGreaterThan(numbers[0].y);
    expect(emitted).toEqual(expect.arrayContaining(t.Events.heal));
    expect(flashes).toContainEqual(t.HitFlash.Heal);
  });

  it('says "Stunned" once when stunned (or "Asleep" when drowsy) and keeps emitting the state recipe', () => {
    const { t, d, numbers, emitted, state } = makeDirector();
    state.stunned = true;
    d.update(0.01);
    d.update(t.States.stunned.Seconds + 0.01);
    expect(numbers.map((n) => n.text)).toEqual(['Stunned']);
    expect(emitted.filter((r) => r === t.States.stunned.Recipe).length).toBe(2);
    state.stunned = false;
    d.update(0.01);
    state.stunned = true;
    state.drowsy = true;
    d.update(t.States.asleep.Seconds + 0.01);
    expect(numbers.map((n) => n.text)).toEqual(['Stunned', 'Asleep']);
    expect(emitted).toContain(t.States.asleep.Recipe);
  });

  it('coming out of the ground sprays dirt and pops the body once', () => {
    const { t, d, emitted, motions, state } = makeDirector();
    state.under = true;
    d.update(0.01);
    expect(emitted).toContain(t.States.underground.Recipe);
    state.under = false;
    d.update(0.01);
    d.update(0.01);
    expect(emitted).toEqual(expect.arrayContaining(t.Events.emerge));
    expect(motions).toEqual(['emerge']);
  });

  it('an active ability leaves its trail every TrailSeconds', () => {
    const { t, d, emitted, state } = makeDirector();
    const a = t.Abilities.dash;
    state.active = true;
    for (let k = 0; k < 5; k++) d.update(a.TrailSeconds / 2 + 1e-4);
    const trails = emitted.filter((r) => a.Trail.includes(r)).length / a.Trail.length;
    expect(trails).toBe(3); // at 0, ~1 and ~2 periods
    state.active = false;
    d.update(a.TrailSeconds * 2);
    expect(emitted.filter((r) => a.Trail.includes(r)).length / a.Trail.length).toBe(3);
  });

  it('an ability plays its burst at the target, its user recipes at the feet and the motion toward the target', () => {
    const { t, d, it, emitted, motions } = makeDirector();
    d.ability(def('kick'), it, 2, 0, 0, def('kick').FxRadius);
    expect(emitted).toEqual([...t.Abilities.kick.Burst, ...t.Abilities.kick.User]);
    expect(motions).toEqual(['kick']);
  });

  it('a real creature reports its hits and heals through attach()', () => {
    const data = new DataStore(tuningJson as unknown as Tuning);
    const clock = new GameClock(0.25);
    const c = new Interactable(1, 'animal_hare', data, clock, () => [0, 0, 0], 0.5, () => [0, 0, 0], 0.3, () => 0);
    c.setLevel(5);
    c.heal();
    const { t, d, numbers } = makeDirector();
    d.attach(c);
    c.applyDamage(1, true);
    c.healBy(0.3);
    d.update(t.Numbers.MergeSeconds + 0.01);
    expect(numbers.map((n) => n.kind)).toEqual(['damage', 'heal']);
  });
});

describe('particle pool: aim, speed scale, upright', () => {
  it('a forward recipe with no spread flies exactly along (dirX, dirY, dirZ) at Speed × speedScale', () => {
    const p = new ParticlePool(2, 0, 0.5, () => 0.3);
    p.emit(recipe({ Count: 1, Shape: 'forward', Speed: [1, 1], Spread: 0 }), 0, 0, 0, { dirX: 0.6, dirY: -0.8, dirZ: 0, speedScale: 5 });
    expect([p.vel[0], p.vel[1], p.vel[2]].map((v) => +v.toFixed(6))).toEqual([3, -4, 0]);
  });

  it('upright particles start unrotated; others get a random angle', () => {
    const p = new ParticlePool(4, 0, 0.5, () => 0.3);
    p.emit(recipe({ Count: 1, Upright: true }), 0, 0, 0);
    p.emit(recipe({ Count: 1 }), 0, 0, 0);
    expect(p.rot[0]).toBe(0);
    expect(p.rot[1]).toBeCloseTo(0.3 * Math.PI * 2, 6);
  });
});

describe('fx tuning: tree sections', () => {
  it('rejects a zone without recipes, an unknown action recipe and a bad NearFade', () => {
    const a = clone();
    a.Zones.morning_mist.Recipes = [];
    expect(() => validateFxTuning(a)).toThrow(/zone morning_mist/);
    const b = clone();
    b.Actions.impale.push('nope');
    expect(() => validateFxTuning(b)).toThrow(/action impale: unknown recipe nope/);
    const c = clone();
    c.Particles.NearFade = [1, 0.5];
    expect(() => validateFxTuning(c)).toThrow(/NearFade/);
  });

  it('every tree skill and the main root actions have effects', () => {
    for (const id of ['razor_leaves', 'morning_mist', 'drowse_spores']) expect(FX.Skills[id]).toBeDefined();
    for (const id of ['impale', 'wrap', 'break', 'connect', 'grab', 'sense', 'strike', 'barrier']) expect(FX.Actions[id]?.length).toBeGreaterThan(0);
  });
});

describe('alongFromTip', () => {
  const path: Point3[] = [
    { x: 0, y: 0, z: 0 },
    { x: 0, y: -2, z: 0 },
    { x: 3, y: -2, z: 0 }, // tip
  ];
  it('walks from the tip toward the base and stops at the base', () => {
    expect(alongFromTip(path, 0)).toEqual({ x: 3, y: -2, z: 0 });
    expect(alongFromTip(path, 1)).toEqual({ x: 2, y: -2, z: 0 });
    expect(alongFromTip(path, 4)).toEqual({ x: 0, y: -1, z: 0 });
    expect(alongFromTip(path, 99)).toEqual({ x: 0, y: 0, z: 0 });
  });
});

function makeTreeFx() {
  const t = clone();
  const emits: { r: string; x: number; y: number; z: number; o?: Record<string, number | undefined> }[] = [];
  const world = { zones: [] as FxZone[], connected: [] as { key: number; points: Point3[] }[], wrapped: [] as (Point3 & { key: number })[] };
  const fx = new TreeFx(t, {
    emit: (r, x, y, z, o) => (emits.push({ r, x, y, z, o: o as Record<string, number | undefined> }), 1),
    zones: () => world.zones,
    connected: () => world.connected,
    wrapped: () => world.wrapped,
  });
  return { t, fx, emits, world };
}

describe('tree fx', () => {
  it('Razor Leaves: a burst at the crown, leaves aimed at the target timed to arrive in FlightSeconds, then the impact', () => {
    const { t, fx, emits } = makeTreeFx();
    const k = t.Skills.razor_leaves;
    fx.skill('razor_leaves', { x: 0, y: 4, z: 0 }, { x: 6, y: 4, z: 8 });
    expect(emits.map((e) => e.r)).toEqual([...k.Burst, ...k.Projectile]);
    const shot = emits.find((e) => e.r === k.Projectile[0])!;
    expect(shot.o?.dirX).toBeCloseTo(0.6, 6);
    expect(shot.o?.dirZ).toBeCloseTo(0.8, 6);
    expect(shot.o?.speedScale).toBeCloseTo(10 / k.FlightSeconds, 6);
    expect(fx.flightCount).toBe(1);
    fx.update(k.FlightSeconds * 0.9);
    expect(emits.some((e) => k.Impact.includes(e.r))).toBe(false);
    fx.update(k.FlightSeconds * 0.2);
    const hit = emits.filter((e) => k.Impact.includes(e.r));
    expect(hit.length).toBe(k.Impact.length);
    expect([hit[0].x, hit[0].z]).toEqual([6, 8]);
    expect(fx.flightCount).toBe(0);
  });

  it('a skill with no projectile plays only its burst; unknown skills and actions do nothing', () => {
    const { t, fx, emits } = makeTreeFx();
    fx.skill('morning_mist', { x: 1, y: 0, z: 1 }, null);
    expect(emits.map((e) => e.r)).toEqual(t.Skills.morning_mist.Burst);
    fx.skill('nope', { x: 0, y: 0, z: 0 }, null);
    fx.action('nope', { x: 0, y: 0, z: 0 });
    expect(emits.length).toBe(t.Skills.morning_mist.Burst.length);
    fx.action('impale', { x: 2, y: -1, z: 3 });
    expect(emits.slice(-t.Actions.impale.length).map((e) => [e.r, e.x, e.y, e.z])).toEqual(t.Actions.impale.map((r) => [r, 2, -1, 3]));
  });

  it('areas emit their recipes every Seconds, sized to the radius (or the zone default), lifted off the ground', () => {
    const { t, fx, emits, world } = makeTreeFx();
    const z = t.Zones.drowse_spores;
    world.zones = [{ id: 'drowse_spores', x: 5, y: 1, z: 5, radius: 6 }];
    fx.update(0.01);
    fx.update(z.Seconds / 2);
    expect(emits.length).toBe(z.Recipes.length);
    const first = emits[0];
    expect(first.y).toBeCloseTo(1 + z.Lift, 6);
    expect(first.o?.radiusScale).toBeCloseTo(6 / t.Recipes[z.Recipes[0]].Radius, 6);
    fx.update(z.Seconds);
    expect(emits.length).toBe(2 * z.Recipes.length);
    const m = t.Zones.morning_mist;
    world.zones = [{ id: 'morning_mist', x: 0, y: 0, z: 0, radius: 0 }];
    fx.update(0.01);
    expect(emits.at(-1)!.o?.radiusScale).toBeCloseTo(m.Radius / t.Recipes[m.Recipes[0]].Radius, 6);
  });

  it('a connected root gets a glow that runs from the tip toward the base; it restarts after a disconnect', () => {
    const { t, fx, emits, world } = makeTreeFx();
    const p = t.Pulse;
    world.connected = [{ key: 3, points: [{ x: 0, y: 0, z: 0 }, { x: 0, y: -10, z: 0 }] }];
    fx.update(0.001);
    const a = emits.at(-1)!;
    expect(a.r).toBe(p.Recipe);
    expect(a.y).toBeCloseTo(-10 + p.Speed * 0.001, 6);
    fx.update(p.Seconds * 2);
    const b = emits.at(-1)!;
    expect(b.y).toBeGreaterThan(a.y); // moved up toward the base
    world.connected = [];
    fx.update(p.Seconds * 2);
    const n = emits.length;
    world.connected = [{ key: 3, points: [{ x: 0, y: 0, z: 0 }, { x: 0, y: -10, z: 0 }] }];
    fx.update(0.001);
    expect(emits.length).toBe(n + 1);
    expect(emits.at(-1)!.y).toBeCloseTo(-10 + p.Speed * 0.001, 6); // from the tip again
  });

  it('wrapped creatures get vines every Wrap.Seconds', () => {
    const { t, fx, emits, world } = makeTreeFx();
    world.wrapped = [{ key: 1, x: 1, y: -1, z: 1 }];
    for (let k = 0; k < 4; k++) fx.update(t.Wrap.Seconds / 2 + 1e-4);
    expect(emits.filter((e) => e.r === t.Wrap.Recipe).length).toBe(2);
  });
});

describe('fx tuning: cards and moments', () => {
  it('rejects an unknown card / moment recipe, a bad Shield and a bad Pillar', () => {
    const a = clone();
    a.Cards.analyze.push('nope');
    expect(() => validateFxTuning(a)).toThrow(/card analyze: unknown recipe nope/);
    const b = clone();
    b.Moments.befriend.push('nope');
    expect(() => validateFxTuning(b)).toThrow(/moment befriend/);
    const c = clone();
    c.Shield.Seconds = 0;
    expect(() => validateFxTuning(c)).toThrow(/Shield/);
    const e = clone();
    e.Pillar.GrowFraction = 1;
    expect(() => validateFxTuning(e)).toThrow(/Pillar/);
  });

  it('every planned card action and moment has effects', () => {
    for (const id of ['analyze', 'protect']) expect(FX.Cards[id]?.length).toBeGreaterThan(0);
    for (const id of ['level_up', 'befriend', 'revive', 'brew', 'skill_spend']) expect(FX.Moments[id]?.length).toBeGreaterThan(0);
  });
});

function makeMoments() {
  const t = clone();
  const emits: { r: string; x: number; y: number; z: number }[] = [];
  const words: { text: string; kind: string; y: number }[] = [];
  const world = { shielded: [] as (Point3 & { key: number })[] };
  const fx = new MomentFx(t, {
    emit: (r, x, y, z) => (emits.push({ r, x, y, z }), 1),
    number: (text, kind, _x, y) => words.push({ text, kind, y }),
    shielded: () => world.shielded,
  });
  return { t, fx, emits, words, world };
}

describe('moment fx', () => {
  it('cards and moments play their recipes where they happen; unknown ids do nothing', () => {
    const { t, fx, emits } = makeMoments();
    fx.card('analyze', { x: 1, y: 2, z: 3 });
    fx.card('inspect_nothing', { x: 0, y: 0, z: 0 });
    fx.moment('befriend', { x: 4, y: 5, z: 6 });
    fx.moment('nope', { x: 0, y: 0, z: 0 });
    expect(emits.map((e) => e.r)).toEqual([...t.Cards.analyze, ...t.Moments.befriend]);
    expect([emits[0].x, emits[0].y, emits[0].z]).toEqual([1, 2, 3]);
  });

  it('a level-up plays level_up and shows "Lv N" above the creature', () => {
    const { t, fx, emits, words } = makeMoments();
    fx.levelUp({ x: 0, y: 1, z: 0 }, 7);
    expect(emits.map((e) => e.r)).toEqual(t.Moments.level_up);
    expect(words.length).toBe(1);
    expect(words[0].text).toBe('Lv 7');
    expect(words[0].kind).toBe('info');
    expect(words[0].y).toBeGreaterThan(1);
  });

  it('protected creatures get leaves every Shield.Seconds, and stop when no longer protected', () => {
    const { t, fx, emits, world } = makeMoments();
    world.shielded = [{ key: 2, x: 0, y: 0, z: 0 }];
    const n = t.Shield.Recipes.length;
    for (let k = 0; k < 4; k++) fx.update(t.Shield.Seconds / 2 + 1e-4);
    expect(emits.length).toBe(2 * n);
    world.shielded = [];
    fx.update(t.Shield.Seconds * 3);
    expect(emits.length).toBe(2 * n);
  });

  it('a creature that levels up in play reports it; a load or a level drop does not', () => {
    const data = new DataStore(tuningJson as unknown as Tuning);
    const clock = new GameClock(0.25);
    const c = new Interactable(1, 'animal_hare', data, clock, () => [0, 0, 0], 0.5, () => [0, 0, 0], 0.3, () => 0);
    const seen: number[] = [];
    c.setLevel(3);
    c.events.leveled = (lv) => seen.push(lv);
    c.setLevel(5);
    c.setLevel(5);
    c.setLevel(2);
    expect(seen).toEqual([5]);
  });
});

describe('light pillar', () => {
  const p = FX.Pillar;
  it('grows in, then fades and narrows, then is gone', () => {
    const grow = pillarShape(p, p.Seconds * p.GrowFraction * 0.5);
    expect(grow.alpha).toBeCloseTo(0.5, 6);
    expect(grow.height).toBeCloseTo(0.5, 6);
    expect(grow.width).toBe(1);
    const peak = pillarShape(p, p.Seconds * p.GrowFraction);
    expect(peak.alpha).toBeCloseTo(1, 6);
    expect(peak.height).toBe(1);
    const fade = pillarShape(p, p.Seconds * (p.GrowFraction + (1 - p.GrowFraction) / 2));
    expect(fade.alpha).toBeCloseTo(0.5, 6);
    expect(fade.width).toBeCloseTo(0.5, 6);
    expect(pillarShape(p, p.Seconds).alpha).toBe(0);
  });
});
