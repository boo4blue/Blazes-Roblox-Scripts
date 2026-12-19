// Gameplay checks against the real tuning data: reach, costs, collect amounts, consume/respawn,
// attack -> remains, protect, locked abilities never charge.
import { describe, expect, it } from 'vitest';
import tuningJson from '../../src/data/tuning.json';
import { DataStore } from '../../src/data/dataStore';
import type { Tuning } from '../../src/data/types';
import { GameClock } from '../../src/game/clock';
import { Interactable } from '../../src/game/interactable';
import { TreeProgress } from '../../src/game/progress';
import { TreeResources } from '../../src/game/treeResources';
import { evaluateActions, type TreeContext } from '../../src/game/actionEvaluator';
import { executeAction } from '../../src/game/actionExecutor';
import { Evolution } from '../../src/game/evolution';
import { TreeUpgrades } from '../../src/game/upgrades';

const data = new DataStore(tuningJson as unknown as Tuning);

function setup(defId: string, distanceM = 3, rand: () => number = () => 0) {
  const clock = new GameClock(0.25);
  const resources = new TreeResources();
  resources.configure(data.tuning.Resources);
  const progress = new TreeProgress();
  const evolution = new Evolution();
  const upgrades = new TreeUpgrades(data.tuning.Upgrades);
  upgrades.onChange(() => resources.applyBonuses(upgrades.bonus('Capacity'), 1 + upgrades.bonus('EnergyRegen')));
  const tree: TreeContext = { resources, progress, evolution, upgrades, trunk: [0, 0, 0] };
  const obj = new Interactable(0, defId, data, clock, () => [distanceM, 0.3, 0], 0.5, () => [distanceM, 0, 0], 0.3, rand);
  return { clock, resources, progress, tree, obj, evolution, upgrades };
}

describe('actions', () => {
  it('absorb moves resources into the tree and shows the gain', () => {
    const { resources, tree, obj } = setup('plant_sunpetal');
    const before = resources.get('NatureEnergy');
    const out = executeAction(data, 'absorb', obj, tree);
    expect(out.succeeded).toBe(true);
    expect(resources.get('NatureEnergy')).toBeCloseTo(before + 14 * 0.35, 4);
    expect(out.message).toContain('+5 Nature Energy');
    expect(obj.depletion()).toBeGreaterThan(0.3);
  });

  it('out-of-reach objects grey out collect actions with a reason', () => {
    const { tree, obj } = setup('plant_sunpetal', 30);
    const absorb = evaluateActions(data, obj, tree).find((v) => v.actionId === 'absorb')!;
    expect(absorb.state).toBe('unavailable');
    expect(absorb.statusText).toBe('Out of root reach');
    expect(executeAction(data, 'absorb', obj, tree).succeeded).toBe(false);
  });

  it('analyze costs mana once, then reports already done', () => {
    const { resources, tree, obj } = setup('crystal_azure');
    const mana = resources.get('Mana');
    expect(executeAction(data, 'analyze', obj, tree).showInspectDetails).toBe(true);
    expect(resources.get('Mana')).toBeCloseTo(mana - 4, 4);
    const again = executeAction(data, 'analyze', obj, tree);
    expect(again.succeeded).toBe(false);
    expect(again.message).toBe('Already done');
  });

  it('harvest consumes the target and it respawns after RespawnSeconds of world time', () => {
    const { clock, tree, obj } = setup('plant_thornberry');
    const out = executeAction(data, 'harvest', obj, tree);
    expect(out.targetGone).toBe(true);
    expect(obj.isAvailable()).toBe(false);
    for (let t = 0; t < 46; t += 0.5) {
      clock.advance(0.05); // 0.5 s world steps would be clamped; use many small ones
      clock.worldTime += 0.45;
      obj.tick(0.5);
    }
    expect(obj.isAvailable()).toBe(true);
    expect(obj.depletion()).toBe(0);
  });

  it('locked actions are shown with their requirement and never charge', () => {
    const { resources, tree, obj } = setup('rock_mossy');
    const view = evaluateActions(data, obj, tree).find((v) => v.actionId === 'break')!;
    expect(view.state).toBe('locked');
    expect(view.statusText).toBe('Requires Root Strength');
    const energy = resources.get('NatureEnergy');
    expect(executeAction(data, 'break', obj, tree).succeeded).toBe(false);
    expect(resources.get('NatureEnergy')).toBe(energy);
  });

  it('a level 1 hare dies in two hits, pays kill points, then its remains pay more', () => {
    const { tree, obj, evolution } = setup('animal_hare');
    expect(obj.getLevel()).toBe(1);
    expect(executeAction(data, 'attack', obj, tree).message).toContain('flees');
    const kill = executeAction(data, 'attack', obj, tree);
    expect(kill.message).toBe('Killed Hare Lv 1 · Evolution +0.10');
    expect(evolution.points).toBeCloseTo(0.1, 6);
    expect(obj.id).toBe('remains_hare');
    expect(obj.isAvailable()).toBe(true);
    expect(obj.getLevel()).toBe(1); // remains remember the level
    const absorb = executeAction(data, 'absorb_nutrients', obj, tree);
    expect(absorb.succeeded).toBe(true);
    expect(absorb.evolution).toBeCloseTo(0.1 * 0.35, 6);
    expect(evolution.points).toBeCloseTo(0.1 + 0.1 * 0.35, 6);
  });

  it('higher levels have more health and defense and pay more', () => {
    const { obj } = setup('animal_hare', 3, () => 0.999);
    expect(obj.getLevel()).toBe(5);
    const st = obj.stats()!;
    expect(st.maxHealth).toBeCloseTo(4, 6);
    expect(st.defense).toBeCloseTo(0.32, 6);
    expect(st.speed).toBeCloseTo(1.24, 6);
    let hits = 0;
    while (obj.id === 'animal_hare' && hits < 20) {
      obj.applyDamage(1);
      hits++;
    }
    expect(hits).toBe(6); // 4 health / 0.68 per hit
    const moth = setup('animal_glowmoth', 3, () => 0);
    expect(moth.obj.getLevel()).toBe(3);
  });

  it('remains vanish when fully absorbed and a new monster respawns with a new level', () => {
    let roll = 0;
    const { clock, tree, obj } = setup('animal_hare', 3, () => roll);
    obj.applyDamage(10);
    obj.applyDamage(10);
    expect(obj.id).toBe('remains_hare');
    for (let i = 0; i < 3; i++) executeAction(data, 'absorb_nutrients', obj, tree);
    obj.tick(0);
    expect(obj.isConsumed()).toBe(true);
    roll = 0.999;
    clock.worldTime += 181;
    obj.tick(0);
    expect(obj.id).toBe('animal_hare');
    expect(obj.isAvailable()).toBe(true);
    expect(obj.getLevel()).toBe(5);
    expect(obj.getHealth()).toBeCloseTo(4, 6);
  });

  it('untouched remains disappear after their timeout', () => {
    const { clock, obj } = setup('animal_glowmoth');
    obj.applyDamage(100);
    expect(obj.id).toBe('remains_glowmoth');
    clock.worldTime += 299;
    obj.tick(0);
    expect(obj.isConsumed()).toBe(false);
    clock.worldTime += 2;
    obj.tick(0);
    expect(obj.isConsumed()).toBe(true);
  });

  it('save keeps level and remains timer', () => {
    const a = setup('animal_hare', 3, () => 0.5);
    a.obj.applyDamage(100);
    a.obj.applyDamage(100);
    a.clock.worldTime += 100;
    const saved = a.obj.toSave();
    const b = setup('animal_hare', 3, () => 0);
    b.obj.restore(saved);
    expect(b.obj.id).toBe('remains_hare');
    expect(b.obj.getLevel()).toBe(3);
    expect(b.obj.expiresIn()).toBeCloseTo(200, 4);
  });

  it('protect hides itself while active (hide when unavailable)', () => {
    const { tree, obj } = setup('animal_glowmoth');
    expect(executeAction(data, 'protect', obj, tree).succeeded).toBe(true);
    expect(evaluateActions(data, obj, tree).some((v) => v.actionId === 'protect')).toBe(false);
  });

  it('cannot afford shows what is needed', () => {
    const { resources, tree, obj } = setup('crystal_azure');
    resources.ledger.setValue('NatureEnergy', 0);
    const extract = evaluateActions(data, obj, tree).find((v) => v.actionId === 'extract')!;
    expect(extract.state).toBe('unavailable');
    expect(extract.statusText).toBe('Needs 3 Nature Energy');
  });

  it('save round-trip keeps object state', () => {
    const a = setup('plant_thornberry');
    executeAction(data, 'absorb', a.obj, a.tree);
    executeAction(data, 'harvest', a.obj, a.tree);
    const saved = a.obj.toSave();
    const b = setup('plant_thornberry');
    b.obj.restore(saved);
    expect(b.obj.isAvailable()).toBe(false);
    expect(b.obj.toSave().respawnIn).toBeCloseTo(saved.respawnIn, 4);
  });

  it('upgrades cost Evolution, grow in price and stop at max level', () => {
    const { evolution, upgrades } = setup('plant_sunpetal');
    expect(upgrades.level('deep_roots')).toBe(0);
    expect(upgrades.buy('deep_roots', evolution)).toBe(false); // no points yet
    evolution.add(10, 'dawn');
    expect(upgrades.nextCost('deep_roots')).toBeCloseTo(0.3, 6);
    expect(upgrades.buy('deep_roots', evolution)).toBe(true);
    expect(evolution.points).toBeCloseTo(9.7, 6);
    expect(upgrades.nextCost('deep_roots')).toBeCloseTo(0.48, 6);
    for (let i = 0; i < 10; i++) upgrades.buy('deep_roots', evolution);
    expect(upgrades.level('deep_roots')).toBe(5);
    expect(upgrades.isMaxed('deep_roots')).toBe(true);
    expect(upgrades.nextCost('deep_roots')).toBe(0);
  });

  it('Deep Roots extends reach, Thorned Roots hits harder, Heartwood stores more', () => {
    const far = setup('plant_sunpetal', 17.5);
    const absorbState = () => evaluateActions(data, far.obj, far.tree).find((v) => v.actionId === 'absorb')!.state;
    expect(absorbState()).toBe('unavailable');
    far.evolution.add(10, 'dawn');
    far.upgrades.buy('deep_roots', far.evolution);
    expect(absorbState()).toBe('available');

    const hare = setup('animal_hare'); // Lv 1: 2 health, no defense
    hare.evolution.add(10, 'dawn');
    for (let i = 0; i < 4; i++) hare.upgrades.buy('thorned_roots', hare.evolution); // +1.0 damage
    executeAction(data, 'attack', hare.obj, hare.tree);
    expect(hare.obj.id).toBe('remains_hare'); // one hit of 2.0

    hare.upgrades.buy('heartwood', hare.evolution);
    expect(hare.resources.capacity('Water')).toBe(120);
  });

  it('upgrade levels survive save / restore and are clamped', () => {
    const a = setup('plant_sunpetal');
    a.evolution.add(10, 'dawn');
    a.upgrades.buy('broad_leaves', a.evolution);
    a.upgrades.buy('broad_leaves', a.evolution);
    const b = setup('plant_sunpetal');
    b.upgrades.restore({ ...a.upgrades.toSave(), heartwood: 99 });
    expect(b.upgrades.level('broad_leaves')).toBe(2);
    expect(b.upgrades.level('heartwood')).toBe(5);
    expect(b.resources.regenPerSecond('NatureEnergy')).toBeCloseTo(data.resource('NatureEnergy').RegenPerSecond * 1.5, 6);
  });
});
