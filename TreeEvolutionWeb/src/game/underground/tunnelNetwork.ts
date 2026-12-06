// Tunnels roots leave in the soil (underground system phase 1, user 2026-12-06: "as your roots move they make
// tunnels and leave behind tunnels"). Every root has a tunnel path it is carving: node i is the root's point
// start + i. While the root's points stay within MatchDistance of the path it follows it (the moving tip drags the
// last node along); where they leave it (a root pulled back and grown another way) a new path branches off, so the
// old tunnel stays. Pulling a root back never fills its tunnel in. Nodes less than MinDepth under the ground have
// radius 0 (not tunnel: the crossing has a dirt mound). Radius = root radius × Widen (at least MinRadius), the
// widest the root ever was there. Pure game state, saved; world/underground/tunnelView.ts draws it. Later phases
// (bugs, nests, caves) use openAt / nearest. Numbers: growthTuning.json Tunnels.
import * as THREE from 'three';
import type { TunnelTuning } from '../../data/growthTypes';
import type { Limb } from '../growth/limb';

export interface TunnelPath {
  readonly id: number;
  readonly nodes: THREE.Vector3[];
  /** Per node, 0 where it is not tunnel (too near the surface). */
  readonly radii: number[];
  /** Bumped when the path changes (the view rebuilds it). */
  version: number;
}

export interface TunnelSave {
  paths: { id: number; p: number[]; r: number[] }[];
  /** Which path each root is carving, and the root point index of the path's first node. */
  tracks: { limb: number; path: number; start: number }[];
}

interface Track {
  path: TunnelPath;
  start: number;
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const CELL = 1; // m, query grid

export class TunnelNetwork {
  readonly paths: TunnelPath[] = [];
  /** Bumped on any change. */
  version = 0;
  private readonly tracks = new Map<number, Track>();
  private readonly seen = new Map<number, number>(); // limb id -> limb version carved
  private nextId = 1;
  private grid = new Map<string, [TunnelPath, number][]>();
  private gridVersion = -1;
  private readonly arc: number[] = [];

  constructor(
    private readonly t: TunnelTuning,
    private readonly ground: (x: number, z: number) => number,
  ) {}

  get nodeCount(): number {
    let n = 0;
    for (const p of this.paths) n += p.nodes.length;
    return n;
  }

  /** Metres of open tunnel (segments whose both ends are tunnel). */
  get openLength(): number {
    let m = 0;
    for (const p of this.paths) for (let i = 1; i < p.nodes.length; i++) if (p.radii[i] > 0 && p.radii[i - 1] > 0) m += p.nodes[i].distanceTo(p.nodes[i - 1]);
    return m;
  }

  /** Carves along every root whose path changed. Call after the limbs moved. */
  update(limbs: readonly Limb[]): void {
    const alive = new Set<number>();
    for (const l of limbs) {
      if (l.kind !== 'root') continue;
      alive.add(l.id);
      if (this.seen.get(l.id) === l.version) continue;
      this.seen.set(l.id, l.version);
      this.carve(l);
    }
    for (const id of [...this.tracks.keys()]) {
      if (alive.has(id)) continue;
      this.tracks.delete(id); // the root is gone: its tunnel stays
      this.seen.delete(id);
    }
    this.cap();
  }

  private newPath(): TunnelPath {
    const p: TunnelPath = { id: this.nextId++, nodes: [], radii: [], version: 0 };
    this.paths.push(p);
    return p;
  }

  private radiusFor(limb: Limb, i: number, length: number): number {
    const p = limb.points[i];
    if (this.ground(p.x, p.z) - p.y < this.t.MinDepth) return 0;
    return Math.max(limb.radiusAt(length > 0 ? this.arc[i] / length : 0) * this.t.Widen, this.t.MinRadius);
  }

  private carve(limb: Limb): void {
    const pts = limb.points;
    const n = pts.length;
    this.arc.length = n;
    this.arc[0] = 0;
    for (let i = 1; i < n; i++) this.arc[i] = this.arc[i - 1] + pts[i].distanceTo(pts[i - 1]);
    const length = this.arc[n - 1];
    let tr = this.tracks.get(limb.id);
    if (!tr) {
      tr = { path: this.newPath(), start: 0 };
      this.tracks.set(limb.id, tr);
    }
    let changed = false;
    for (let ri = tr.start; ri < n; ri++) {
      const i = ri - tr.start;
      const path = tr.path;
      const rad = this.radiusFor(limb, ri, length);
      const isTip = ri === n - 1;
      if (i >= path.nodes.length) {
        path.nodes.push(pts[ri].clone());
        path.radii.push(rad);
        changed = true;
        this.touch(path);
        continue;
      }
      if (isTip) {
        // The moving tip drags the last node along; inside an older, longer tunnel it changes nothing.
        if (i === path.nodes.length - 1 && path.nodes[i].distanceToSquared(pts[ri]) > 1e-10) {
          path.nodes[i].copy(pts[ri]);
          path.radii[i] = rad;
          changed = true;
          this.touch(path);
        }
        continue;
      }
      if (path.nodes[i].distanceTo(pts[ri]) <= this.t.MatchDistance) {
        if (rad > path.radii[i]) {
          path.radii[i] = rad;
          changed = true;
          this.touch(path);
        }
        continue;
      }
      // The root left its old tunnel here: a new one branches off from the previous point.
      const branch = this.newPath();
      const from = Math.max(ri - 1, 0);
      tr = { path: branch, start: from };
      this.tracks.set(limb.id, tr);
      ri = from - 1; // the loop re-adds from the branch point
      changed = true;
    }
    if (changed) this.version++;
  }

  private touch(path: TunnelPath): void {
    path.version++;
  }

  /** Past MaxNodes the oldest tunnels no root is carving are filled in. */
  private cap(): void {
    let total = this.nodeCount;
    if (total <= this.t.MaxNodes) return;
    const used = new Set([...this.tracks.values()].map((t) => t.path));
    for (let k = 0; k < this.paths.length && total > this.t.MaxNodes; ) {
      const p = this.paths[k];
      if (used.has(p)) {
        k++;
        continue;
      }
      total -= p.nodes.length;
      this.paths.splice(k, 1);
      this.version++;
    }
  }

  // ---------------------------------------------------------------- queries
  private buildGrid(): void {
    if (this.gridVersion === this.version) return;
    this.gridVersion = this.version;
    this.grid.clear();
    for (const p of this.paths) {
      for (let i = 1; i < p.nodes.length; i++) {
        if (!(p.radii[i] > 0 && p.radii[i - 1] > 0)) continue;
        const a = p.nodes[i - 1];
        const b = p.nodes[i];
        const r = Math.max(p.radii[i], p.radii[i - 1]);
        for (let x = Math.floor((Math.min(a.x, b.x) - r) / CELL); x <= Math.floor((Math.max(a.x, b.x) + r) / CELL); x++)
          for (let y = Math.floor((Math.min(a.y, b.y) - r) / CELL); y <= Math.floor((Math.max(a.y, b.y) + r) / CELL); y++)
            for (let z = Math.floor((Math.min(a.z, b.z) - r) / CELL); z <= Math.floor((Math.max(a.z, b.z) + r) / CELL); z++) {
              const key = `${x},${y},${z}`;
              let list = this.grid.get(key);
              if (!list) this.grid.set(key, (list = []));
              list.push([p, i]);
            }
      }
    }
  }

  /**
   * The open tunnel nearest to p within the grid cell around it: how far p is inside it (depth > 0: inside, the
   * tunnel's radius minus the distance from its centre line), the centre-line point, the path and `index`: the
   * segment's far node (the segment runs from node index-1 to index). null: none near.
   */
  nearest(p: THREE.Vector3): { depth: number; point: THREE.Vector3; path: TunnelPath; index: number } | null {
    this.buildGrid();
    const list = this.grid.get(`${Math.floor(p.x / CELL)},${Math.floor(p.y / CELL)},${Math.floor(p.z / CELL)}`);
    if (!list) return null;
    let best: { depth: number; point: THREE.Vector3; path: TunnelPath; index: number } | null = null;
    const ab = new THREE.Vector3();
    const ap = new THREE.Vector3();
    for (const [path, i] of list) {
      const a = path.nodes[i - 1];
      const b = path.nodes[i];
      ab.subVectors(b, a);
      const len2 = ab.lengthSq();
      const u = len2 > 0 ? Math.min(Math.max(ap.subVectors(p, a).dot(ab) / len2, 0), 1) : 0;
      const c = a.clone().addScaledVector(ab, u);
      const r = path.radii[i - 1] + (path.radii[i] - path.radii[i - 1]) * u;
      const depth = r - c.distanceTo(p);
      if (!best || depth > best.depth) best = { depth, point: c, path, index: i };
    }
    return best;
  }

  /** Is p inside an open tunnel (margin m: counts that much past the wall too)? */
  openAt(p: THREE.Vector3, margin = 0): boolean {
    const n = this.nearest(p);
    return n !== null && n.depth + margin > 0;
  }

  // ---------------------------------------------------------------- save
  toSave(): TunnelSave {
    return {
      paths: this.paths.map((p) => ({ id: p.id, p: p.nodes.flatMap((v) => [r3(v.x), r3(v.y), r3(v.z)]), r: p.radii.map(r2) })),
      tracks: [...this.tracks.entries()].map(([limb, t]) => ({ limb, path: t.path.id, start: t.start })),
    };
  }

  restore(s: TunnelSave | undefined): void {
    if (!s || !Array.isArray(s.paths)) return;
    this.paths.length = 0;
    this.tracks.clear();
    this.seen.clear();
    for (const sp of s.paths) {
      if (!Array.isArray(sp.p) || !Array.isArray(sp.r) || sp.p.length !== sp.r.length * 3) continue;
      const p: TunnelPath = { id: sp.id, nodes: [], radii: [], version: 0 };
      for (let i = 0; i < sp.r.length; i++) {
        p.nodes.push(new THREE.Vector3(sp.p[i * 3], sp.p[i * 3 + 1], sp.p[i * 3 + 2]));
        p.radii.push(Math.max(0, sp.r[i]));
      }
      this.paths.push(p);
      this.nextId = Math.max(this.nextId, p.id + 1);
    }
    for (const t of s.tracks ?? []) {
      const path = this.paths.find((p) => p.id === t.path);
      if (path) this.tracks.set(t.limb, { path, start: Math.max(0, t.start | 0) });
    }
    this.version++;
  }
}
