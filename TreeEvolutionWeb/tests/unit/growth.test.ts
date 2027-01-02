// Step 2 simulation checks: steering limits, growth costs and limits, collision sliding around
// rocks, bounds (roots stay underground), splitting, retracting split tips back into the parent,
// damage / withering, tip actions (absorb, connect, grab -> trunk, impale, wrap, break, sense),
// branch types and the save round trip.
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
import { createSurfaceSpace, headingDirection, resolveMove, steerHeading, steerToward, type GrowthSpace, type Sphere } from '../../src/game/growth/growthSteering';
import { costPerMetre } from '../../src/game/growth/growthCosts';
import { rootActions, runLimbAction, tickLimbEffects, type LimbWorld } from '../../src/game/growth/limbActions';
import { BranchTypeSystem, setBranchType, type BranchWorld } from '../../src/game/growth/branchTypes';
import { UndergroundField } from '../../src/world/underground/undergroundField';
import { SoilCreatures } from '../../src/world/underground/soilCreatures';
import type { Limb } from '../../src/game/growth/limb';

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

const grow = (n: LimbNetwork, limb: Limb, ctx: GrowthContext, seconds: number, input = { forward: 1, turn: 0, vertical: 0 }) => {
  for (let t = 0; t < seconds; t += 0.05) n.step(limb, input, 0.05, ctx);
};

/** Puts a root's tip right next to an underground object (teleports the last point). */
function tipTo(limb: Limb, p: THREE.Vector3): void {
  limb.tip().copy(p);
  limb.changed();
}

describe('steering', () => {
  it('turn and pitch are rate limited and pitch is clamped', () => {
    const t = G.Roots;
    const [yaw, pitch] = steerHeading(0, 0, { forward: 1, turn: 1, vertical: 1 }, 0.5, t);
    expect(yaw).toBeCloseTo(t.TurnRateDeg * 0.5, 5);
    expect(pitch).toBeCloseTo(t.PitchRateDeg * 0.5, 5);
    const [, clamped] = steerHeading(0, 0, { forward: 0, turn: 0, vertical: 1 }, 100, t);
    expect(clamped).toBe(t.MaxPitchDeg);
  });

  it('steering toward an aim is rate limited, takes the short way round and clamps pitch', () => {
    const t = G.Roots;
    const [y1, p1] = steerToward(0, 0, 90, -90, 0.1, t);
    expect(y1).toBeCloseTo(t.TurnRateDeg * 0.1, 5);
    expect(p1).toBeCloseTo(-t.PitchRateDeg * 0.1, 5);
    const [y2] = steerToward(170, 0, -170, 0, 0.1, t); // 20 deg across the wrap, not 340 back
    expect(t.TurnRateDeg * 0.1).toBeLessThan(10);
    expect(y2).toBeCloseTo(170 + t.TurnRateDeg * 0.1, 5); // turned toward +180, not back through 0
    const [y3, p3] = steerToward(10, 0, 12, -90, 100, t);
    expect(y3).toBeCloseTo(12, 5);
    expect(p3).toBe(-t.MaxPitchDeg);
  });

  it('a growing limb heads where the player aims; retracting ignores the aim', () => {
    const { network, ctx, resources } = setup();
    resources.ledger.setValue('NatureEnergy', resources.capacity('NatureEnergy'));
    const root = network.ofKind('root')[0];
    const aim = { yaw: root.yaw + 60, pitch: -45 };
    grow(network, root, ctx, 3, { forward: 1, turn: 0, vertical: 0, aim } as never);
    expect(Math.abs(((root.yaw - aim.yaw + 540) % 360) - 180)).toBeLessThan(1);
    expect(root.pitch).toBeCloseTo(-45, 0);
    const yaw = root.yaw;
    grow(network, root, ctx, 0.5, { forward: -1, turn: 0, vertical: 0, aim: { yaw: yaw + 90, pitch: 0 } } as never);
    expect(root.yaw).toBeCloseTo(yaw, 5);
  });

  it('slides around a rock instead of stopping, blocks head-on', () => {
    const rock: Sphere = { x: 1, y: -2, z: 0, r: 0.5, label: 'rock' };
    const space: GrowthSpace = { obstacles: (_p, _r, out) => (out.push(rock), out), clamp: (p) => ({ point: p, normal: null, reason: '' }) };
    // Glancing approach: deflected along the surface.
    const glance = resolveMove(new THREE.Vector3(0.5, -2, 0.3), new THREE.Vector3(1, 0, -0.2).normalize(), 0.1, 0.02, space);
    expect(glance.blocked).toBeNull();
    expect(glance.slid).toBe(true);
    expect(glance.point.distanceTo(new THREE.Vector3(1, -2, 0))).toBeGreaterThanOrEqual(0.5);
    // Head-on: blocked with a reason.
    const head = resolveMove(new THREE.Vector3(0.45, -2, 0), new THREE.Vector3(1, 0, 0), 0.1, 0.02, space);
    expect(head.blocked).toBe('Blocked by a rock');
  });
});

describe('root growth', () => {
  it('starts with 3 roots and 3 branches connected to the trunk', () => {
    const { network } = setup();
    expect(network.ofKind('root').length).toBe(3);
    expect(network.ofKind('branch').length).toBe(G.Branches.StartCount);
    for (const r of network.ofKind('root')) {
      expect(r.length).toBeGreaterThan(G.Roots.StartLength * 0.9);
      expect(Math.hypot(r.base().x, r.base().z)).toBeLessThan(0.1); // visible flare at the trunk
      expect(r.tip().y).toBeLessThanOrEqual(-G.Underground.MinDepth + 1e-6);
    }
  });

  it('growing costs Nature Energy per metre and lengthens the path', () => {
    const { network, ctx, resources } = setup();
    const root = network.ofKind('root')[0];
    const before = resources.get('NatureEnergy');
    const len = root.length;
    root.pitch = -10;
    grow(network, root, ctx, 2);
    const grown = root.length - len;
    expect(grown).toBeGreaterThan(0.5);
    expect(before - resources.get('NatureEnergy')).toBeCloseTo(grown * costPerMetre(G.Roots, root.baseRadius), 3);
    expect(root.activity).toBe('growing');
  });

  it('stops when Nature Energy runs out and says why', () => {
    const { network, ctx, resources } = setup();
    const root = network.ofKind('root')[0];
    resources.drain('NatureEnergy', 1000);
    grow(network, root, ctx, 0.5);
    expect(root.blockReason).toBe('Not enough Nature Energy');
    expect(root.activity).not.toBe('growing');
  });

  it('respects the max length, raised by Deep Roots', () => {
    const { network, ctx, resources } = setup();
    const root = network.ofKind('root')[0];
    resources.applyBonuses(2000, 1);
    resources.add('NatureEnergy', 2000);
    root.pitch = 0;
    for (let i = 0; i < 2000 && !root.blockReason.startsWith('Max'); i++) {
      network.step(root, { forward: 1, turn: i % 200 < 100 ? 0.6 : -0.6, vertical: 0 }, 0.05, ctx);
      if (root.blockReason && !root.blockReason.startsWith('Max')) root.yaw += 40; // steer away from an obstacle / the edge
    }
    expect(root.length).toBeCloseTo(G.Roots.MaxLength, 1);
    ctx.rootReachBonus = 0.15;
    network.step(root, { forward: 1, turn: 0, vertical: 0 }, 0.05, ctx);
    expect(root.length).toBeGreaterThan(G.Roots.MaxLength);
  });

  it('roots never leave the soil: pitching up slides along the underside of the surface', () => {
    const { network, ctx, resources } = setup();
    resources.add('NatureEnergy', 100);
    const root = network.ofKind('root')[1];
    grow(network, root, ctx, 4, { forward: 1, turn: 0, vertical: 1 });
    for (const p of root.points.slice(1)) expect(p.y).toBeLessThanOrEqual(-G.Underground.MinDepth + 1e-6);
  });

  it('retract pulls the tip back along its path and heals; never below the minimum', () => {
    const { network, ctx } = setup();
    const root = network.ofKind('root')[0];
    grow(network, root, ctx, 2);
    root.damage(4);
    const hp = root.health;
    const len = root.length;
    network.step(root, { forward: -1, turn: 0, vertical: 0 }, 0.5, ctx);
    expect(root.length).toBeCloseTo(len - G.Roots.RetractSpeed * 0.5, 3);
    expect(root.health).toBeGreaterThan(hp);
    for (let i = 0; i < 100; i++) network.step(root, { forward: -1, turn: 0, vertical: 0 }, 0.1, ctx);
    expect(root.length).toBeCloseTo(G.Roots.MinLength, 3);
    expect(root.blockReason).toBe('Fully pulled back');
  });

  it('split makes thinner independent tips; the parent seals; retracting a tip merges it back', () => {
    const { network, ctx, resources } = setup();
    const root = network.ofKind('root')[0];
    root.pitch = -5;
    grow(network, root, ctx, 2);
    expect(network.splitBlock(root, resources)).toBe('');
    const energy = resources.get('NatureEnergy');
    const r = network.split(root, ctx);
    expect(r.ok).toBe(true);
    expect(r.children.length).toBe(G.Roots.SplitCount);
    expect(resources.get('NatureEnergy')).toBeCloseTo(energy - G.Roots.SplitEnergy, 5);
    expect(root.sealed).toBe(true);
    expect(r.children[0].baseRadius).toBeCloseTo(root.baseRadius * G.Roots.SplitRadiusFactor, 6);
    expect(r.children.map((c) => c.name)).toEqual(['Root 1a', 'Root 1b']);
    expect(r.children[0].base().distanceTo(root.tip())).toBeLessThan(1e-6); // physically connected
    // Children steer independently.
    grow(network, r.children[0], ctx, 1, { forward: 1, turn: -1, vertical: 0 }); // fans out left...
    grow(network, r.children[1], ctx, 1, { forward: 1, turn: 1, vertical: 0 }); // ...and right
    expect(r.children[0].tip().distanceTo(r.children[1].tip())).toBeGreaterThan(0.5);
    // The sealed parent cannot grow or retract while it has children.
    network.step(root, { forward: 1, turn: 0, vertical: 0 }, 0.1, ctx);
    expect(root.blockReason).toContain('Split into');
    network.step(root, { forward: -1, turn: 0, vertical: 0 }, 0.1, ctx);
    expect(root.blockReason).toContain('Pull back');
    // Retract both children fully: they merge back and the parent can grow again.
    for (const c of r.children) for (let i = 0; i < 200 && network.limbs.includes(c); i++) network.step(c, { forward: -1, turn: 0, vertical: 0 }, 0.1, ctx);
    expect(network.ofKind('root').length).toBe(3);
    expect(root.sealed).toBe(false);
  });

  it('tip limit and minimum length block splitting with a reason', () => {
    const { network, resources, ctx } = setup();
    const root = network.ofKind('root')[0];
    network.step(root, { forward: -1, turn: 0, vertical: 0 }, 5, ctx);
    expect(network.splitBlock(root, resources)).toContain('Grow it to');
    root.pitch = -5;
    grow(network, root, ctx, 2);
    resources.drain('NatureEnergy', 1000);
    expect(network.splitBlock(root, resources)).toContain('Needs');
  });
});

describe('root actions', () => {
  it('absorb water from a pocket, connect for a steady trickle, pocket runs dry', () => {
    const { network, world, field, resources } = setup();
    const root = network.ofKind('root')[0];
    const pocket = field.objects.find((o) => o.kind === 'water')!;
    tipTo(root, pocket.pos.clone().add(new THREE.Vector3(pocket.radius + 0.1, 0, 0)));
    const views = rootActions(root, world);
    expect(views.map((v) => v.id)).toEqual(expect.arrayContaining(['absorb', 'connect', 'sense']));
    const water = resources.get('Water');
    expect(runLimbAction(root, 'absorb', world).ok).toBe(true);
    expect(resources.get('Water')).toBeCloseTo(water + G.Underground.AbsorbChunk, 4);
    expect(runLimbAction(root, 'connect', world).ok).toBe(true);
    expect(root.connection).toBe(pocket.id);
    const w2 = resources.get('Water');
    tickLimbEffects(world, 10);
    expect(resources.get('Water')).toBeCloseTo(w2 + G.Underground.ConnectRatePerSecond * 10, 3);
    for (let i = 0; i < 200; i++) tickLimbEffects(world, 1);
    expect(pocket.amount).toBeLessThan(0.02);
    expect(root.connection).toBeNull();
  });

  it('grab a buried seed and pull it back to the trunk for Evolution', () => {
    const { network, world, field, evolution, ctx } = setup();
    const root = network.ofKind('root')[0];
    const seed = field.objects.find((o) => o.kind === 'seed')!;
    root.pitch = 0;
    grow(network, root, ctx, 1.5);
    tipTo(root, seed.pos.clone().add(new THREE.Vector3(0.2, 0, 0)));
    expect(runLimbAction(root, 'grab', world).ok).toBe(true);
    tickLimbEffects(world, 0.1);
    expect(seed.pos.distanceTo(root.tip())).toBeLessThan(1e-6); // rides on the tip
    for (let i = 0; i < 200 && !seed.gone; i++) {
      network.step(root, { forward: -1, turn: 0, vertical: 0 }, 0.1, ctx);
      tickLimbEffects(world, 0.1);
    }
    expect(seed.gone).toBe(true);
    expect(evolution.points).toBeCloseTo(G.Underground.SeedEvolution, 6);
  });

  it('break needs a cracked rock and enough thickness; breaking removes the obstacle', () => {
    const { network, world, field } = setup();
    const root = network.ofKind('root')[0];
    const rock = field.objects.find((o) => o.kind === 'rock' && o.cracked)!;
    tipTo(root, rock.pos.clone().add(new THREE.Vector3(rock.radius + 0.1, 0, 0)));
    expect(field.obstacleSpheres(rock.pos, 0.1, []).length).toBeGreaterThan(0);
    expect(runLimbAction(root, 'break', world).ok).toBe(true);
    expect(rock.gone).toBe(true);
    expect(field.obstacleSpheres(rock.pos, 0.1, []).some((s) => s.x === rock.pos.x && s.z === rock.pos.z)).toBe(false);
    const solid = field.objects.find((o) => o.kind === 'rock' && !o.cracked)!;
    tipTo(root, solid.pos.clone().add(new THREE.Vector3(solid.radius + 0.1, 0, 0)));
    const view = rootActions(root, world).find((v) => v.id === 'break')!;
    expect(view.enabled).toBe(false);
    expect(view.detail).toContain('Too solid');
  });

  it('grubs bite roots; impale and wrap kill them for Nutrients and Evolution', () => {
    const { network, world, soil, evolution, ctx } = setup();
    const root = network.ofKind('root')[0];
    const grub = soil.list.find((c) => c.kind === 'grub')!;
    grub.pos.copy(root.tip()).add(new THREE.Vector3(0.15, 0, 0));
    let bites = 0;
    for (let i = 0; i < 60; i++) soil.update(0.1, network, () => bites++);
    expect(bites).toBeGreaterThan(0);
    expect(root.health).toBeLessThan(root.maxHealth);
    expect(runLimbAction(root, 'impale', world).ok).toBe(true);
    expect(grub.health).toBeCloseTo(grub.maxHealth - G.SoilCreatures.ImpaleDamage, 5);
    expect(runLimbAction(root, 'wrap', world).ok).toBe(true);
    expect(grub.wrappedBy).toBe(root.id);
    network.step(root, { forward: 1, turn: 0, vertical: 0 }, 0.1, ctx);
    expect(root.blockReason).toContain('Holding a creature');
    for (let i = 0; i < 40 && grub.alive; i++) tickLimbEffects(world, 0.25);
    expect(grub.alive).toBe(false);
    expect(evolution.points).toBeCloseTo(G.SoilCreatures.GrubEvolution, 6);
    expect(root.wrapping).toBeNull();
  });

  it('a root bitten to 0 withers, lets go and cannot grow until pulled back', () => {
    const { network, ctx } = setup();
    const root = network.ofKind('root')[0];
    grow(network, root, ctx, 2);
    root.damage(1000);
    expect(root.withered).toBe(true);
    network.step(root, { forward: 1, turn: 0, vertical: 0 }, 0.1, ctx);
    expect(root.blockReason).toContain('Withered');
    network.step(root, { forward: -1, turn: 0, vertical: 0 }, 2, ctx);
    expect(root.withered).toBe(false);
  });

  it('sense marks nearby objects for a while and costs Mana', () => {
    const { network, world, field, resources } = setup();
    const root = network.ofKind('root')[0];
    const mana = resources.get('Mana');
    expect(runLimbAction(root, 'sense', world).ok).toBe(true);
    expect(resources.get('Mana')).toBeCloseTo(mana - G.Underground.SenseManaCost, 5);
    expect(field.objects.some((o) => o.sensedUntil > 0)).toBe(true);
  });
});

describe('branches', () => {
  it('branches stay above the ground and leaves add Nature Energy regen', () => {
    const { network, ctx, world, resources } = setup();
    const b = network.ofKind('branch')[0];
    const sys = new BranchTypeSystem(world);
    const before = sys.totalLeaves();
    grow(network, b, ctx, 3, { forward: 1, turn: 0, vertical: -1 });
    for (const p of b.points) expect(p.y).toBeGreaterThanOrEqual(G.Branches.MinGroundClearance - 1e-6);
    expect(sys.totalLeaves()).toBeGreaterThan(before);
    sys.tick(0.1);
    expect(resources.regenPerSecond('NatureEnergy')).toBeCloseTo(0.2 + sys.leafRegenPerSecond(), 6);
  });

  it('thorn needs Thorned Roots Lv 1; fruit ripens; mana trickles and boosts a root', () => {
    const { network, world, upgrades, evolution, resources, advance } = setup();
    const b = network.ofKind('branch')[0];
    expect(setBranchType(b, 'thorn', world).ok).toBe(false);
    evolution.add(1, 'dawn');
    upgrades.buy('thorned_roots', evolution);
    expect(setBranchType(b, 'thorn', world).ok).toBe(true);
    const sys = new BranchTypeSystem(world);
    expect(sys.actions(b).map((v) => v.id)).toContain('barrier');
    expect(sys.run(b, 'barrier').ok).toBe(true);
    expect(sys.barriers.length).toBe(1);

    setBranchType(b, 'fruit', world);
    for (let t = 0; t < G.BranchTypes.Fruit.GrowSeconds + 1; t += 1) {
      advance(1);
      sys.tick(1);
    }
    expect(b.fruit).toBe(1);
    expect(sys.lure(b.tip().x + 2, b.tip().z)).not.toBeNull();
    const n = resources.get('Nutrients');
    expect(sys.run(b, 'pick_fruit').ok).toBe(true);
    expect(resources.get('Nutrients')).toBeCloseTo(n + G.BranchTypes.Fruit.FruitNutrients, 4);
    expect(b.fruit).toBe(0);

    setBranchType(b, 'mana', world);
    const m = resources.get('Mana');
    sys.tick(10);
    expect(resources.get('Mana')).toBeCloseTo(m + (G.BranchTypes.Mana.BaseManaPerSecond + 2 * G.BranchTypes.Mana.ManaPerMote) * 10, 4);
    expect(sys.run(b, 'send_mana').ok).toBe(true);
    expect(network.ofKind('root')[0].boostSeconds).toBe(G.BranchTypes.Mana.TransferBoostSeconds);
  });
});

describe('save', () => {
  it('network and underground state round-trip', () => {
    const a = setup();
    const root = a.network.ofKind('root')[0];
    root.pitch = -5;
    grow(a.network, root, a.ctx, 2);
    a.network.split(root, a.ctx);
    a.network.ofKind('branch')[1].type = 'mana';
    const rock = a.field.objects.find((o) => o.kind === 'rock' && o.cracked)!;
    a.field.remove(rock);
    const pocket = a.field.objects.find((o) => o.kind === 'water')!;
    a.field.take(pocket, 7);
    const saved = JSON.parse(JSON.stringify({ limbs: a.network.toSave(), ug: a.field.toSave() }));

    const b = setup();
    expect(b.network.restore(saved.limbs)).toBe(true);
    b.field.restore(saved.ug);
    expect(b.network.limbs.length).toBe(a.network.limbs.length);
    const r2 = b.network.byId(root.id)!;
    expect(r2.sealed).toBe(true);
    expect(r2.length).toBeCloseTo(root.length, 2);
    expect(b.network.children(r2).length).toBe(2);
    expect(b.network.ofKind('branch')[1].type).toBe('mana');
    expect(b.field.byId(rock.id)!.gone).toBe(true);
    expect(b.field.byId(pocket.id)!.amount).toBeCloseTo(pocket.capacity - 7, 2);
    expect(b.network.restore([{ bad: true } as never])).toBe(false);
  });

  it('underground generation is deterministic and keeps starters near the trunk', () => {
    const a = setup().field.objects.map((o) => [o.kind, o.pos.x.toFixed(4), o.pos.y.toFixed(4)].join());
    const b = setup().field.objects.map((o) => [o.kind, o.pos.x.toFixed(4), o.pos.y.toFixed(4)].join());
    expect(a).toEqual(b);
    const f = setup().field;
    for (const kind of ['water', 'mineral', 'rock'] as const) {
      const first = f.objects.find((o) => o.kind === kind)!;
      expect(Math.hypot(first.pos.x, first.pos.z)).toBeLessThan(4.6);
    }
    expect(headingDirection(0, 0).x).toBeCloseTo(1, 6);
  });
});
