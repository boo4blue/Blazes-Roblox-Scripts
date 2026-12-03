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

const data = new DataStore(tuningJson as unknown as Tuning);

function setup(defId: string, distanceM = 3) {
  const clock = new GameClock(0.25);
  const resources = new TreeResources();
  resources.configure(data.tuning.Resources);
  const progress = new TreeProgress();
  const tree: TreeContext = { resources, progress, trunk: [0, 0, 0] };
  const obj = new Interactable(0, defId, data, clock, () => [distanceM, 0.3, 0], 0.5, () => [distanceM, 0, 0], 0.3);
  return { clock, resources, progress, tree, obj };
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

  it('attacking a hare twice leaves remains that can be absorbed', () => {
    const { tree, obj } = setup('animal_hare');
    expect(executeAction(data, 'attack', obj, tree).message).toContain('flees');
    expect(executeAction(data, 'attack', obj, tree).message).toContain('falls still');
    expect(obj.id).toBe('remains_hare');
    expect(obj.isAvailable()).toBe(true);
    expect(executeAction(data, 'absorb_nutrients', obj, tree).succeeded).toBe(true);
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
});
