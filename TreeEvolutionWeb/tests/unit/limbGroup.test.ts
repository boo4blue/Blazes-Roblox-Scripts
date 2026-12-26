// Combined limbs (game/growth/limbGroup.ts, user 2026-12-12): group numbers, the thick part, length budget, summed
// strength and health, and the save round trip.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import tuningJson from '../../src/data/tuning.json';
import { DataStore } from '../../src/data/dataStore';
import type { Tuning } from '../../src/data/types';
import { GROWTH, type GrowthTuning } from '../../src/data/growthTypes';
import { TreeProgress } from '../../src/game/progress';
import { TreeResources } from '../../src/game/treeResources';
import type { TreeContext } from '../../src/game/actionEvaluator';
import { Evolution } from '../../src/game/evolution';
import { TreeUpgrades } from '../../src/game/upgrades';
import { LimbNetwork, type GrowthContext } from '../../src/game/growth/limbNetwork';
import { createSurfaceSpace } from '../../src/game/growth/growthSteering';
import { costPerMetre } from '../../src/game/growth/growthCosts';
import type { LimbWorld } from '../../src/game/growth/limbActions';
import type { BranchWorld } from '../../src/game/growth/branchTypes';
import { UndergroundField } from '../../src/world/underground/undergroundField';
import { SoilCreatures } from '../../src/world/underground/soilCreatures';
import { LimbGroup, groupBoost } from '../../src/game/growth/limbGroup';
import { NO_MODS } from '../../src/game/growth/limbUpgrades';
import { braidSamples, braidShape } from '../../src/world/growth/limbBraid';
import { followTarget, pathAt } from '../../src/game/growth/pileFollow';
import { BraidLook } from '../../src/config/webTuning';

const data = new DataStore(tuningJson as unknown as Tuning);
const G: GrowthTuning = GROWTH;
const flat = () => 0;

function setup() {
  const resources = new TreeResources();
  resources.configure(data.tuning.Resources);
  const evolution = new Evolution();
  const upgrades = new TreeUpgrades(data.tuning.Upgrades);
  upgrades.onChange(() => resources.applyBonuses(upgrades.bonus('Capacity'), 1 + upgrades.bonus('EnergyRegen')));
  const tree: TreeContext = { resources, progress: new TreeProgress(), evolution, upgrades, trunk: [0, 0, 0] };
  const origin = new THREE.Vector3(0, 0, 0);
  const field = new UndergroundField(G.Underground, origin, flat);
  // Free-roaming bugs are off in the game since the nests (underground system phase 3); the code path is kept.
  const soil = new SoilCreatures({ ...G.SoilCreatures, Grubs: 6, Beetles: 3 }, field, 99, flat);
  const network = new LimbNetwork(G, origin, 0.042, flat);
  const rootSpace = field.rootSpace();
  const branchSpace = createSurfaceSpace(flat, G.Branches.MinGroundClearance, G.Branches.MaxHeight, () => []);
  const space = (k: 'root' | 'branch' | 'vine') => (k === 'root' ? rootSpace : branchSpace);
  network.createStarting(space);
  const ctx: GrowthContext = { resources, rootReachBonus: 0, boostFactor: G.BranchTypes.Mana.TransferSpeedFactor, space };
  let time = 0;
  const messages: string[] = [];
  const world: BranchWorld = {
    data,
    growth: G,
    network,
    field,
    soil,
    tree: () => tree,
    surfaceItems: [],
    worldTime: () => time,
    message: (m) => messages.push(m),
    wisp: () => {},
    surfaceCreatures: () => [],
    motesNear: () => 2,
    boostTarget: () => network.ofKind('root')[0] ?? null,
    ground: flat,
  };
  const advance = (s: number) => (time += s);
  return { resources, evolution, upgrades, tree, field, soil, network, ctx, world: world as LimbWorld & BranchWorld, messages, advance, space };
}


const C = G.Combine;
const fill = (r: TreeResources) => r.add('NatureEnergy', 1e6);

describe('combined limbs', () => {
  it('adds up energy, health and damage; 0.2 m per extra limb', () => {
    const s = setup();
    const [a, b, c] = s.network.ofKind('branch');
    const g = groupBoost(C, [a, b, c]);
    expect(g.size).toBe(3);
    expect(g.strength).toBe(3);
    expect(g.lengthRate).toBeCloseTo(2 * C.ExtraLengthPerLimb);
    expect(g.radiusAdd).toBeCloseTo((2 * C.ThicknessPerLimb) / 2);
    // The steered limb pays its own; the others pay for their own real growth (pileFollow.ts).
    expect(g.energyPerMetre).toBeCloseTo(costPerMetre(a.t, a.baseRadius));
    expect(g.health).toBeCloseTo(b.maxHealth + c.maxHealth);
  });

  it('only joins the same kind, toggles, and the lead gets the boost', () => {
    const s = setup();
    const [a, b] = s.network.ofKind('branch');
    const root = s.network.ofKind('root')[0];
    const grp = new LimbGroup(C);
    expect(grp.toggle(a, root)).toMatch(/Only another branch/);
    expect(grp.toggle(a, b)).toMatch(/combines/);
    expect(grp.size).toBe(2);
    expect(a.group?.strength).toBe(2);
    expect(a.maxHealth).toBeCloseTo(a.t.MaxHealth * a.healthFactor + b.t.MaxHealth * b.healthFactor);
    expect(grp.toggle(a, b)).toMatch(/uncombine/);
    grp.apply();
    expect(a.group).toBeNull();
  });

  it('grows a thicker part that uses 1 + 0.2 per extra limb of the length budget, kept after Uncombine', () => {
    const s = setup();
    fill(s.resources);
    const [a, b, c] = s.network.ofKind('branch');
    const grp = new LimbGroup(C);
    grp.toggle(a, b);
    grp.toggle(a, c);
    const before = a.length;
    const thinTip = a.tipRadius();
    for (let i = 0; i < 400; i++) {
      grp.apply();
      s.network.step(a, { forward: 1, turn: 0, vertical: 0 }, 0.05, s.ctx);
    }
    const max = s.network.maxLength(a, 0, 0, 0);
    expect(a.bulkFrom).toBeCloseTo(before, 3);
    // Length + 0.4 m per metre of the thick part fills the budget.
    expect(a.length + (a.length - before) * 0.4).toBeCloseTo(max, 1);
    expect(a.length).toBeLessThan(max - 0.5);
    expect(a.tipRadius()).toBeGreaterThan(thinTip + 0.1);
    expect(a.blockReason).toMatch(/Max length/);
    grp.clear();
    expect(a.group).toBeNull();
    expect(a.bulkFrom).toBeGreaterThan(0);
    const save = a.toSave();
    expect(save.bulk).toBeDefined();
    expect(a.bulkStrands).toBe(3);
    expect(save.bulk![3]).toBe(3);
    // Drawn as 3 strands around a thinner core: the core plus a strand stays inside the gameplay radius, and the
    // strands come out of the core where combining started and meet again at the tip.
    const mid = (a.bulkFrom + a.length) / 2;
    const shape = braidShape(a, mid);
    const full = a.radiusAt(mid / a.length);
    expect(a.radiusAt(mid / a.length, BraidLook.coreShare)).toBeLessThan(full);
    expect(shape.strand).toBeGreaterThan(0.02);
    expect(shape.orbit + shape.strand).toBeLessThan(full * 1.15);
    expect(shape.orbit + shape.strand).toBeGreaterThan(full * 0.7);
    expect(braidShape(a, a.bulkFrom).strand).toBe(0);
    expect(braidShape(a, a.length).strand).toBe(0);
    expect(braidSamples(a.length - a.bulkFrom)).toBeGreaterThan(10);
    expect(braidSamples(1000)).toBe(BraidLook.maxSamples);
    // Pulled back past where it started, the thick part goes.
    for (let i = 0; i < 200; i++) s.network.step(a, { forward: -1, turn: 0, vertical: 0 }, 0.1, s.ctx);
    expect(a.bulkFrom).toBe(-1);
    expect(a.tipRadius()).toBeCloseTo(thinTip, 3);
  });

  it('Taproot: +25% per root combined into it; Digging Roots digs deeper (Taproot ×2 × combo)', () => {
    const s = setup();
    const roots = s.network.ofKind('root');
    const [a, b, c] = roots;
    s.network.mods = { ...NO_MODS, taprootHealth: 0.5, taprootDepth: 0.1, rootDepth: 8 };
    s.network.taprootId = a.id;
    s.network.applyMods();
    expect(a.healthFactor).toBeCloseTo(1.5, 5);
    expect(a.extraDepth).toBeCloseTo(16, 5);
    expect(b.extraDepth).toBeCloseTo(8, 5);
    const grp = new LimbGroup(C);
    grp.toggle(a, b);
    grp.toggle(a, c);
    grp.apply();
    s.network.applyMods();
    expect(s.network.taprootCombo(a)).toBeCloseTo(1.5, 5);
    expect(a.healthFactor).toBeCloseTo(1 + 0.5 * 1.5, 5);
    expect(a.extraDepth).toBeCloseTo(8 * 2 * 1.5, 5);
    expect(s.network.deepestExtra()).toBeCloseTo(24, 5);
    // The floor: a plain root stops at the bedrock line, a deep one goes extraDepth further.
    const below = new THREE.Vector3(1, s.field.areaFloorY - 30, 1);
    expect(s.field.rootSpace().clamp(below).point.y).toBeCloseTo(s.field.areaFloorY, 5);
    expect(s.field.rootSpace(0, 24).clamp(below).point.y).toBeCloseTo(s.field.areaFloorY - 24, 5);
    const ok = new THREE.Vector3(1, s.field.areaFloorY - 10, 1);
    expect(s.field.rootSpace(0, 24).clamp(ok).normal).toBeNull();
  });

  it('real strands: members grow over to the steered limb, coil round it, and go home on Uncombine', () => {
    const s = setup();
    fill(s.resources);
    const [a, b, c] = s.network.ofKind('branch');
    const grp = new LimbGroup(C);
    grp.toggle(a, b);
    grp.toggle(a, c);
    expect(grp.main).toBe(a);
    const homeB = b.length;
    const homeC = c.length;
    const energy0 = s.resources.get('NatureEnergy');
    const run = (frames: number, grow: boolean) => {
      for (let i = 0; i < frames; i++) {
        grp.apply();
        const steer = grp.steer!;
        if (grow) s.network.step(steer, { forward: 1, turn: 0, vertical: 0.3 }, 0.05, s.ctx);
        for (const { limb, state } of grp.followers()) {
          const t = followTarget(C, state, limb, 1);
          s.network.step(limb, t ? { forward: 1, turn: 0, vertical: 0, toward: t, speedScale: C.FollowSpeedScale } : { forward: 0, turn: 0, vertical: 0 }, 0.05, s.ctx);
        }
      }
    };
    run(300, false); // bridging: the lead stays put
    run(60, true); // then the pile grows
    expect(b.length).toBeGreaterThan(homeB + 0.2);
    expect(c.length).toBeGreaterThan(homeC + 0.2);
    expect(b.inPile && c.inPile && a.inPile).toBe(true);
    // Each follower's tip ends on its coil round a, close to a's surface near a's tip.
    const p = new THREE.Vector3();
    const d = new THREE.Vector3();
    for (const m of [b, c]) {
      const st = grp.followers().find((f) => f.limb === m)!.state;
      expect(st.s).toBeGreaterThan(a.length - 1);
      pathAt(a, st.s, p, d);
      const off = m.tip().distanceTo(p);
      expect(off).toBeGreaterThan(a.radiusAt(st.s / a.length) * 0.8);
      expect(off).toBeLessThan(a.radiusAt(st.s / a.length) + m.tipRadius() * 2 + 0.15);
    }
    expect(s.resources.get('NatureEnergy')).toBeLessThan(energy0); // they paid for it
    // Steer from c: c gets the boost, a follows.
    expect(grp.setSteer(c)).toBe(true);
    grp.apply();
    expect(c.group?.size).toBe(3);
    expect(a.group).toBeNull();
    expect(grp.followers().map((f) => f.limb)).toEqual([a, b]);
    // Uncombine on c (not the main): c goes home, the main steers again.
    expect(grp.leave(c)).toMatch(/goes back home/);
    expect(c.retractTo).toBeCloseTo(homeC, 3);
    expect(grp.steer).toBe(a);
    for (let i = 0; i < 400; i++) s.network.step(c, { forward: 0, turn: 0, vertical: 0 }, 0.05, s.ctx);
    expect(c.length).toBeCloseTo(homeC, 2);
    expect(c.retractTo).toBe(-1);
    // Uncombine on the main: every member goes home, the main keeps what it grew.
    const aLen = a.length;
    expect(grp.leave(a)).toMatch(/uncombine/);
    expect(grp.size).toBe(0);
    expect(b.retractTo).toBeCloseTo(homeB, 3);
    expect(a.retractTo).toBe(-1);
    expect(a.length).toBeCloseTo(aLen, 5);
    expect(a.inPile || b.inPile).toBe(false);
  });
});
