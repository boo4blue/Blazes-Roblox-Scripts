import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GROWTH } from '../../src/data/growthTypes';
import { UndergroundField } from '../../src/world/underground/undergroundField';
import { SoilCreatures } from '../../src/world/underground/soilCreatures';
import { LimbNetwork } from '../../src/game/growth/limbNetwork';
import { TunnelNetwork } from '../../src/game/underground/tunnelNetwork';
import { DirtVolume } from '../../src/game/underground/dirtVolume';
import { NestSystem, NEST_KINDS, type Nest } from '../../src/game/underground/nests';
import { bugStep, isOpen } from '../../src/game/underground/bugTravel';
import { Limb } from '../../src/game/growth/limb';

const G = GROWTH;
const N = G.Nests;
const flat = () => 0;
const DAY = 1200;

function setup() {
  const origin = new THREE.Vector3(0, 0, 0);
  const field = new UndergroundField(G.Underground, origin, flat);
  const soil = new SoilCreatures(G.SoilCreatures, field, 99, flat);
  const network = new LimbNetwork(G, origin, 0.042, flat);
  const tunnels = new TunnelNetwork(G.Tunnels, flat);
  const dirt = new DirtVolume(G.Dirt, flat);
  const events: string[] = [];
  const nests = new NestSystem(N, G.SoilCreatures, field, soil, dirt, tunnels, flat, () => DAY, (t) => events.push(t));
  nests.update(0.01, network);
  return { field, soil, network, tunnels, dirt, nests, events };
}

const killAll = (s: ReturnType<typeof setup>, n: Nest, queenToo = true) => {
  for (const c of s.nests.members(n)) if (c.alive && (queenToo || !c.queen)) s.soil.damage(c, 1e9);
};

describe('bug nests', () => {
  it('start with one nest of each kind, in their chambers, in range of the roots; only nests make bugs', () => {
    const s = setup();
    expect(s.nests.nests.map((n) => n.kind).sort()).toEqual([...NEST_KINDS].sort());
    for (const n of s.nests.nests) {
      const c = s.nests.mainHall(n);
      const d = Math.hypot(c.x, c.z);
      expect(d).toBeGreaterThanOrEqual(N.DistanceMin - 1e-6);
      expect(d).toBeLessThanOrEqual(N.DistanceMax + 1e-6);
      expect(s.dirt.isAir(c)).toBe(true);
      for (const h of n.chamber.spec.halls) expect(h[1] - h[3]).toBeGreaterThan(s.field.areaFloorY);
      const m = s.nests.members(n);
      expect(m.filter((b) => b.queen && b.alive).length).toBe(1);
      expect(m.filter((b) => !b.queen && b.alive).length).toBe(s.nests.maxMembers(n.kind));
    }
    expect(s.soil.list.every((b) => b.nest !== null)).toBe(true);
    // Nests are well apart (their chambers do not overlap).
    const [a, b] = s.nests.nests;
    expect(s.nests.mainHall(a).distanceTo(s.nests.mainHall(b))).toBeGreaterThan(N.Spacing);
  });

  it('the ant nest has an exit shaft up to an anthill on the surface', () => {
    const s = setup();
    const ant = s.nests.nests.find((n) => n.kind === 'ant')!;
    expect(ant.top).not.toBeNull();
    expect(ant.chamber.spec.openToSky).toBe(true);
    // Open all the way up the shaft, out into the air above the ground.
    const c = s.nests.mainHall(ant);
    for (let k = 0.1; k <= 0.95; k += 0.1) expect(s.dirt.isAir(c.clone().lerp(new THREE.Vector3(ant.top!.x, ant.top!.y - 0.1, ant.top!.z), k))).toBe(true);
    expect(s.nests.nests.filter((n) => n.top).length).toBe(1);
  });

  it('a nest breeds a new bug every SpawnSeconds while its queen lives, and stops when she dies', () => {
    const s = setup();
    const n = s.nests.nests.find((x) => x.kind === 'beetle')!;
    killAll(s, n, false);
    s.nests.update(N.SpawnSeconds * 0.5, s.network);
    expect(s.nests.members(n).filter((b) => b.alive && !b.queen).length).toBe(0);
    s.nests.update(N.SpawnSeconds * 0.6, s.network);
    expect(s.nests.members(n).filter((b) => b.alive && !b.queen).length).toBe(1);
    const queen = s.nests.members(n).find((b) => b.queen)!;
    s.soil.damage(queen, 1e9);
    s.nests.update(0.1, s.network);
    expect(n.queenDead).toBe(true);
    expect(s.events.some((e) => e.includes('stops breeding'))).toBe(true);
    const before = s.soil.list.length;
    s.nests.update(N.SpawnSeconds * 5, s.network);
    expect(s.nests.members(n).filter((b) => b.alive && !b.queen).length).toBe(1);
    expect(s.soil.list.length).toBe(before);
  });

  it('is destroyed only when dug out AND every bug (queen too) is dead; a new one starts elsewhere RegrowDays later', () => {
    const s = setup();
    const n = s.nests.nests.find((x) => x.kind === 'grub')!;
    killAll(s, n);
    s.nests.update(0.1, s.network);
    expect(n.cleared).toBe(false); // not dug out yet
    const c = s.nests.mainHall(n);
    for (const h of n.chamber.spec.halls) s.dirt.dig(new THREE.Vector3(h[0], h[1], h[2]), h[3] + 0.9);
    s.dirt.dig(c, 2.2);
    expect(s.nests.dugM3(n)).toBeGreaterThanOrEqual(N.ClearDigM3);
    s.nests.update(0.1, s.network);
    expect(n.cleared).toBe(true);
    expect(s.events.some((e) => e.includes('destroyed'))).toBe(true);
    expect(s.nests.describe(n)).toContain('Destroyed');
    // Never breeds again.
    s.nests.update(N.SpawnSeconds * 3, s.network);
    expect(s.nests.members(n).some((b) => b.alive)).toBe(false);
    // RegrowDays later: a new grub warren somewhere else; the old dug-out chamber stays.
    s.nests.update(N.RegrowDays * DAY, s.network);
    const grubs = s.nests.nests.filter((x) => x.kind === 'grub');
    expect(grubs.length).toBe(1);
    expect(grubs[0].id).not.toBe(n.id);
    expect(grubs[0].cleared).toBe(false);
    expect(s.dirt.chambers.has(n.chamber.id)).toBe(true);
    expect(s.nests.mainHall(grubs[0]).distanceTo(c)).toBeGreaterThan(1);
  });

  it('bugs go for roots near their nest (HuntRadius); the queen only for roots that reach her', () => {
    const s = setup();
    const n = s.nests.nests.find((x) => x.kind === 'ant')!;
    const c = s.nests.mainHall(n);
    const pts = [c.clone().add(new THREE.Vector3(N.HuntRadius * 0.8, 0, 0)), c.clone().add(new THREE.Vector3(N.HuntRadius * 0.7, 0, 0))];
    const r = new Limb(500, 'root', 'Root X', G.Roots, 0.03, pts, 0, 0);
    s.network.limbs.push(r);
    s.nests.update(1, s.network);
    const bug = s.nests.members(n).find((b) => !b.queen)!;
    const queen = s.nests.members(n).find((b) => b.queen)!;
    expect(s.nests.pickTarget(bug, s.network)?.limb).toBe(r);
    expect(s.nests.pickTarget(queen, s.network)).toBeNull();
  });

  it('saves and restores nest state; live nests are refilled, destroyed ones stay destroyed', () => {
    const s = setup();
    const grub = s.nests.nests.find((x) => x.kind === 'grub')!;
    killAll(s, grub);
    for (const h of grub.chamber.spec.halls) s.dirt.dig(new THREE.Vector3(h[0], h[1], h[2]), h[3] + 0.9);
    s.dirt.dig(s.nests.mainHall(grub), 2.2);
    s.nests.update(0.1, s.network);
    const beetle = s.nests.nests.find((x) => x.kind === 'beetle')!;
    s.soil.damage(s.nests.members(beetle).find((b) => b.queen)!, 1e9);
    s.nests.update(0.1, s.network);
    const save = JSON.parse(JSON.stringify({ dirt: s.dirt.toSave(), nests: s.nests.toSave() }));

    const t = setup.call(null); // fresh world, then load
    const field = new UndergroundField(G.Underground, new THREE.Vector3(), flat);
    const soil = new SoilCreatures(G.SoilCreatures, field, 99, flat);
    const dirt = new DirtVolume(G.Dirt, flat);
    const back = new NestSystem(N, G.SoilCreatures, field, soil, dirt, t.tunnels, flat, () => DAY);
    dirt.restore(save.dirt);
    back.restore(save.nests);
    back.update(0.01, t.network);
    expect(back.nests.length).toBe(3);
    const g2 = back.nests.find((x) => x.kind === 'grub')!;
    expect(g2.cleared).toBe(true);
    expect(back.members(g2).some((b) => b.alive)).toBe(false);
    const b2 = back.nests.find((x) => x.kind === 'beetle')!;
    expect(b2.queenDead).toBe(true);
    expect(back.members(b2).some((b) => b.queen && b.alive)).toBe(false);
    const a2 = back.nests.find((x) => x.kind === 'ant')!;
    expect(back.members(a2).filter((b) => b.alive).length).toBe(N.AntMembers + 1);
    expect(back.dugM3(g2)).toBeCloseTo(s.nests.dugM3(grub), 1);
  });
});

describe('bug travel', () => {
  it('runs through open space, digs slowly through dirt, and follows a root tunnel', () => {
    const tunnels = new TunnelNetwork(G.Tunnels, flat);
    const dirt = new DirtVolume(G.Dirt, flat);
    const w = { tunnels, dirt };
    // Solid soil (no chambers, no tunnels): digs at DigSpeed.
    const p = new THREE.Vector3(0, -2, 0);
    expect(bugStep(w, p, new THREE.Vector3(5, -2, 0), 1, N.DigSpeed, 0.1)).toBe('dig');
    expect(p.x).toBeCloseTo(0.1 * N.DigSpeed, 6);
    // An L-shaped root tunnel: along +x, then +z. A bug at the start heading for the far end follows it.
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 20; i++) pts.push(new THREE.Vector3(i * 0.1, -2, 0));
    for (let i = 1; i <= 20; i++) pts.push(new THREE.Vector3(2, -2, i * 0.1));
    tunnels.update([new Limb(1, 'root', 'Root 1', G.Roots, 0.03, pts, 0, 0)]);
    const bug = new THREE.Vector3(0.05, -2, 0);
    const goal = new THREE.Vector3(2, -2, 2);
    const moves: string[] = [];
    for (let i = 0; i < 400 && bug.distanceTo(goal) > 0.05; i++) moves.push(bugStep(w, bug, goal, 0.5, N.DigSpeed, 0.05));
    expect(bug.distanceTo(goal)).toBeLessThan(0.06);
    expect(moves).not.toContain('dig');
    expect(moves).toContain('tunnel');
    expect(isOpen(w, new THREE.Vector3(1, -2, 0))).toBe(true);
  });
});
