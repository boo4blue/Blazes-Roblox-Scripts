// Phase 2 upgrades: Wild Boughs, Hungry Roots, Taproot, Regrowth, Ironbark, paralysis.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GROWTH as G } from '../../src/data/growthTypes';
import { UPGRADES } from '../../src/data/upgradeTypes';
import { TreeResources } from '../../src/game/treeResources';
import tuningJson from '../../src/data/tuning.json';
import type { Tuning } from '../../src/data/types';
import { LimbNetwork, type GrowthContext } from '../../src/game/growth/limbNetwork';
import { limbMods, NO_MODS } from '../../src/game/growth/limbUpgrades';
import { createSurfaceSpace } from '../../src/game/growth/growthSteering';
import { UndergroundField } from '../../src/world/underground/undergroundField';
import { TreeUpgrades } from '../../src/game/upgrades';
import { paralysis } from '../../src/game/paralysis';
import type { Interactable } from '../../src/game/interactable';

const flat = () => 0;

function setup() {
  const resources = new TreeResources();
  resources.configure((tuningJson as unknown as Tuning).Resources);
  const origin = new THREE.Vector3();
  const field = new UndergroundField(G.Underground, origin, flat);
  const network = new LimbNetwork(G, origin, 0.042, flat);
  const rootSpace = field.rootSpace();
  const branchSpace = createSurfaceSpace(flat, G.Branches.MinGroundClearance, G.Branches.MaxHeight, () => []);
  const space = (k: 'root' | 'branch' | 'vine') => (k === 'root' ? rootSpace : branchSpace);
  network.createStarting(space);
  const ctx: GrowthContext = { resources, rootReachBonus: 0, boostFactor: 1, space };
  return { network, ctx, resources };
}

function levels(levelsById: Record<string, number>) {
  const u = new TreeUpgrades(UPGRADES);
  u.restore(levelsById);
  return limbMods((e) => u.bonus(e));
}

describe('limb upgrade mods', () => {
  it('no upgrades = no change', () => {
    expect(levels({})).toEqual(NO_MODS);
  });

  it('maps upgrade levels to effects', () => {
    const m = levels({ wild_boughs: 2, hungry_roots: 3, ironbark: 5, regrowth: 1, taproot: 2 });
    expect(m.branchTips).toBe(2);
    expect(m.branchGrowSpeed).toBeCloseTo(0.2);
    expect(m.paralyse).toBeCloseTo(1);
    expect(m.rootTips).toBe(3);
    expect(m.drain).toBeCloseTo(1.6);
    expect(m.drainMana).toBeCloseTo(3);
    expect(m.damageTaken).toBeCloseTo(0.5);
    expect(m.recoverInPlace).toBe(true);
    expect(m.regen).toBeCloseTo(0.5);
    expect(m.taprootDepth).toBeCloseTo(0.2);
    expect(m.taprootHealth).toBeCloseTo(0.5);
  });
});

describe('limb network with upgrades', () => {
  it('Ironbark cuts damage taken', () => {
    const { network } = setup();
    const root = network.ofKind('root')[0];
    network.mods = levels({ ironbark: 5 }); // x 1/2
    network.applyMods();
    const before = root.health;
    root.damage(4);
    expect(before - root.health).toBeCloseTo(2);
  });

  it('Wild Boughs / Hungry Roots raise the tip caps', () => {
    const { network } = setup();
    expect(network.maxTips('branch')).toBe(G.Branches.MaxTips);
    network.mods = levels({ wild_boughs: 2, hungry_roots: 1 });
    expect(network.maxTips('branch')).toBe(G.Branches.MaxTips + 2);
    expect(network.maxTips('root')).toBe(G.Roots.MaxTips + 1);
  });

  it('Wild Boughs grows branches faster, roots unchanged', () => {
    const { network } = setup();
    network.mods = levels({ wild_boughs: 3 });
    network.applyMods();
    expect(network.ofKind('branch')[0].growFactor).toBeCloseTo(1.3);
    expect(network.ofKind('root')[0].growFactor).toBe(1);
  });

  it('Taproot: one root (and its split tips) gets health and absorbs more with depth', () => {
    const { network, ctx, resources } = setup();
    const [a, b] = network.ofKind('root');
    network.mods = levels({ taproot: 2 }); // +20%/m, +50% health
    network.taprootId = a.id;
    a.tip().set(a.tip().x, -3, a.tip().z);
    a.changed();
    network.applyMods();
    expect(network.tipDepth(a)).toBeCloseTo(3);
    expect(a.absorbFactor).toBeCloseTo(1.6);
    expect(a.maxHealth).toBeCloseTo(a.t.MaxHealth * 1.5);
    expect(a.health).toBeCloseTo(a.maxHealth); // full stays full
    expect(b.inTaproot).toBe(false);
    expect(b.absorbFactor).toBe(1);
    resources.add('NatureEnergy', 1000);
    const r = network.split(a, ctx);
    expect(r.ok).toBe(true);
    network.applyMods();
    for (const k of r.children) expect(k.inTaproot).toBe(true);
    // Moving it: the old root goes back to normal.
    network.taprootId = b.id;
    network.applyMods();
    expect(a.inTaproot).toBe(false);
    expect(a.health).toBeLessThanOrEqual(a.maxHealth);
  });

  it('Regrowth heals faster and lets a withered limb recover in place', () => {
    const { network, ctx } = setup();
    const root = network.ofKind('root')[0];
    root.damage(root.maxHealth);
    expect(root.withered).toBe(true);
    const idle = { forward: 0, turn: 0, vertical: 0 };
    for (let i = 0; i < 200; i++) network.step(root, idle, 0.5, ctx);
    expect(root.withered).toBe(true); // without Regrowth it must be pulled back
    network.mods = levels({ regrowth: 1 });
    network.applyMods();
    const need = (root.maxHealth * 0.5) / (root.t.HealthRegenPerSecond * 1.5);
    for (let t = 0; t <= need + 1; t += 0.5) network.step(root, idle, 0.5, ctx);
    expect(root.withered).toBe(false);
  });
});

describe('paralysis', () => {
  const fake = (index: number, friend = false) => ({ index, isCreatureForm: () => true, guard: () => friend }) as unknown as Interactable;

  it('freezes a creature for the given world seconds, never a friend or a kill', () => {
    let now = 10;
    paralysis.now = () => now;
    paralysis.clear();
    const c = fake(1);
    expect(paralysis.afterHit(c, 1.5, false)).toContain('paralysed 1.5 s');
    expect(paralysis.isStunned(c)).toBe(true);
    now = 11.4;
    expect(paralysis.isStunned(c)).toBe(true);
    now = 11.6;
    expect(paralysis.isStunned(c)).toBe(false);
    expect(paralysis.afterHit(fake(2, true), 2, false)).toBe('');
    expect(paralysis.afterHit(fake(3), 2, true)).toBe('');
    expect(paralysis.afterHit(fake(4), 0, false)).toBe('');
    expect(paralysis.isStunned(fake(2))).toBe(false);
  });
});
