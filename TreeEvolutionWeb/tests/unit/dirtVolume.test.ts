import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DirtVolume, type ChamberSpec } from '../../src/game/underground/dirtVolume';
import { meshChunk } from '../../src/world/underground/dirtMesher';
import { Limb } from '../../src/game/growth/limb';
import { GROWTH } from '../../src/data/growthTypes';

const T = GROWTH.Dirt;
const flat = { ...T, NoiseAmp: 0 };

/** A 6 m box at the origin with one 1.5 m hall in the middle. */
const spec = (over: Partial<ChamberSpec> = {}): ChamberSpec => ({
  id: 'test',
  min: [-3, -3, -3],
  size: [6, 6, 6],
  halls: [[0, 0, 0, 1.5]],
  seed: 5,
  ...over,
});

describe('dirt volume', () => {
  it('a chamber starts hollow where its halls are and solid elsewhere, with a solid outer layer', () => {
    const v = new DirtVolume(flat);
    const ch = v.add(spec());
    expect(v.isAir(new THREE.Vector3(0, 0, 0))).toBe(true);
    expect(v.isAir(new THREE.Vector3(0, 1.4, 0))).toBe(true);
    expect(v.isAir(new THREE.Vector3(0, 1.7, 0))).toBe(false);
    expect(v.isAir(new THREE.Vector3(5, 0, 0))).toBe(false); // outside every chamber
    // A hall bigger than the box still leaves the box edge solid.
    const big = new DirtVolume(flat).add(spec({ id: 'big', halls: [[0, 0, 0, 9]] }));
    expect(big.sample(new THREE.Vector3(-3, 0, 0))).toBeGreaterThan(0);
    expect(ch.dug).toBe(0);
    expect(ch.solid0).toBeGreaterThan(0);
  });

  it('tubes hollow a passage', () => {
    const v = new DirtVolume(flat);
    v.add(spec({ halls: [], tubes: [[-2, 0, 0, 2, 0, 0, 0.5]] }));
    expect(v.isAir(new THREE.Vector3(1.5, 0.2, 0))).toBe(true);
    expect(v.isAir(new THREE.Vector3(1.5, 0.8, 0))).toBe(false);
  });

  it('noise makes the walls lumpy but repeatable', () => {
    const a = new DirtVolume(T).add(spec());
    const b = new DirtVolume(T).add(spec());
    const c = new DirtVolume(flat).add(spec());
    expect(Array.from(a.d)).toEqual(Array.from(b.d));
    let diff = 0;
    for (let i = 0; i < a.d.length; i++) diff = Math.max(diff, Math.abs(a.d[i] - c.d[i]));
    expect(diff).toBeGreaterThan(0.05);
    expect(diff).toBeLessThanOrEqual(T.NoiseAmp + 1e-6);
  });

  it('digging opens dirt, counts it once, and never breaks the outer layer', () => {
    const v = new DirtVolume(flat);
    const ch = v.add(spec());
    const p = new THREE.Vector3(2, 0, 0);
    expect(v.isAir(p)).toBe(false);
    const opened = v.dig(p, 0.6);
    expect(opened).toBeGreaterThan(0);
    expect(v.isAir(p)).toBe(true);
    expect(ch.dug).toBe(opened);
    expect(v.dig(p, 0.6)).toBe(0); // already open
    expect(ch.dug).toBe(opened);
    v.dig(new THREE.Vector3(2.9, 0, 0), 1);
    expect(ch.sample(new THREE.Vector3(3, 0, 0))).toBeGreaterThan(0);
    expect(ch.dugFraction).toBeGreaterThan(0);
    expect(ch.dugFraction).toBeLessThan(1);
  });

  it('a root tip inside a chamber digs as it moves (every DigStep), not while it stays still', () => {
    const v = new DirtVolume(flat);
    const ch = v.add(spec());
    const pts = [new THREE.Vector3(2.4, 0, 0.5), new THREE.Vector3(2.2, 0, 0.5)];
    const r = new Limb(1, 'root', 'Root 1', GROWTH.Roots, 0.03, pts, 0, 0);
    v.update([r]);
    const first = ch.version;
    expect(first).toBeGreaterThan(0);
    v.update([r]);
    expect(ch.version).toBe(first); // did not move
    r.tip().x -= T.DigStep * 0.5;
    v.update([r]);
    expect(ch.version).toBe(first);
    r.tip().x -= T.DigStep;
    v.update([r]);
    expect(ch.version).toBe(first + 1);
    expect(v.isAir(r.tip())).toBe(true);
  });

  it('saves only dug chambers with their samples and restores them', () => {
    const v = new DirtVolume(T);
    v.add(spec());
    v.add(spec({ id: 'untouched', min: [10, -3, 10] }));
    v.dig(new THREE.Vector3(2, 0.5, 0), 0.7);
    const s = JSON.parse(JSON.stringify(v.toSave()));
    expect(s.chambers.find((c: { spec: ChamberSpec }) => c.spec.id === 'untouched').data).toBeUndefined();
    const back = new DirtVolume(T);
    back.restore(s);
    expect(back.chambers.size).toBe(2);
    const a = v.chambers.get('test')!;
    const b = back.chambers.get('test')!;
    expect(b.dug).toBe(a.dug);
    let err = 0;
    for (let i = 0; i < a.d.length; i++) err = Math.max(err, Math.abs(a.d[i] - b.d[i]));
    expect(err).toBeLessThan(T.Range / 100);
    expect(back.isAir(new THREE.Vector3(2, 0.5, 0))).toBe(true);
  });

  it('meshes a closed cave surface whose triangles face into the air', () => {
    const v = new DirtVolume(flat);
    const ch = v.add(spec());
    let tris = 0;
    let wrong = 0;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let z = 0; z < ch.chunksZ; z++)
      for (let y = 0; y < ch.chunksY; y++)
        for (let x = 0; x < ch.chunksX; x++) {
          const m = meshChunk(ch, x, y, z);
          if (!m) continue;
          for (let i = 0; i < m.indices.length; i += 3) {
            a.fromArray(m.positions, m.indices[i] * 3);
            b.fromArray(m.positions, m.indices[i + 1] * 3);
            c.fromArray(m.positions, m.indices[i + 2] * 3);
            const n = b.clone().sub(a).cross(c.clone().sub(a));
            const centre = a.clone().add(b).add(c).divideScalar(3);
            // The hall is centred at the origin: facing the air = facing the centre.
            if (n.dot(centre) > 0) wrong++;
            expect(centre.length()).toBeGreaterThan(1.2);
            expect(centre.length()).toBeLessThan(1.8);
            tris++;
          }
        }
    expect(tris).toBeGreaterThan(300);
    expect(wrong).toBe(0);
  });

  it('chunks meet without gaps: every edge of the closed surface is shared by exactly two triangles', () => {
    const v = new DirtVolume({ ...flat, ChunkCells: 6 });
    const ch = v.add(spec());
    expect(ch.chunksX).toBeGreaterThan(2);
    const key = (p: Float32Array, i: number) => `${p[i * 3].toFixed(4)},${p[i * 3 + 1].toFixed(4)},${p[i * 3 + 2].toFixed(4)}`;
    const edges = new Map<string, number>();
    for (let z = 0; z < ch.chunksZ; z++)
      for (let y = 0; y < ch.chunksY; y++)
        for (let x = 0; x < ch.chunksX; x++) {
          const m = meshChunk(ch, x, y, z);
          if (!m) continue;
          for (let i = 0; i < m.indices.length; i += 3) {
            const k = [0, 1, 2].map((j) => key(m.positions, m.indices[i + j]));
            for (const [p, q] of [[k[0], k[1]], [k[1], k[2]], [k[2], k[0]]]) {
              const e = p < q ? `${p}|${q}` : `${q}|${p}`;
              edges.set(e, (edges.get(e) ?? 0) + 1);
            }
          }
        }
    const open = [...edges.values()].filter((n) => n !== 2).length;
    expect(edges.size).toBeGreaterThan(100);
    expect(open).toBe(0);
  });

  it('digging marks only the chunks it touched as stale', () => {
    const v = new DirtVolume({ ...flat, ChunkCells: 6 });
    const ch = v.add(spec());
    const all = ch.takeDirty().length;
    expect(all).toBe(ch.chunksX * ch.chunksY * ch.chunksZ);
    v.dig(new THREE.Vector3(2, 0, 0), 0.4);
    const some = ch.takeDirty();
    expect(some.length).toBeGreaterThan(0);
    expect(some.length).toBeLessThan(all);
  });
});
