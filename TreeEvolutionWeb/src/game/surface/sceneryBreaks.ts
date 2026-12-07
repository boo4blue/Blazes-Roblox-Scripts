// Breaking the world's trees and rocks (digging overhaul phase E, user 2026-12-07: "make the trees and rocks the
// same" as the ground: roots, branches and skills can wreck them). The Greenwood's trees, the giant trees and the
// boulders around the clearing (world/terrain/worldDecor.ts, areaDecor.ts) are seeded scenery; this keeps the set
// of broken ones (saved) and decides what breaks:
//  - any limb tip (root, branch, vine…) touching a trunk below its crown, or a rock, breaks it;
//  - a root tip just under a tree's foot (within UndermineDepth) undermines it, and it falls;
//  - a skill hit (strike()) breaks every trunk and rock within StrikeRadius.
// Each break is queued with where the blow came from (takeBreaks()); world/fx/sceneryBreakView.ts topples trees,
// shatters rocks and hides the broken ones. Numbers: growthTuning.json SceneryBreak.
import * as THREE from 'three';
import type { SceneryBreakTuning } from '../../data/growthTypes';
import type { Limb } from '../growth/limb';

export type SceneryKind = 'tree' | 'giant' | 'rock';

/** One scenery item: its foot (x, y, z) and size (a tree's height, a giant's or rock's scale). */
export interface SceneryItem {
  kind: SceneryKind;
  x: number;
  y: number;
  z: number;
  size: number;
  /** Rocks: their colour (debris), 0..1. */
  color?: [number, number, number];
  /** Trees: has leaves (dead trees have none). */
  leafy?: boolean;
}

export interface SceneryBreak {
  item: SceneryItem;
  /** Where the blow came from (trees fall away from it). */
  from: THREE.Vector3;
}

/** Items standing in the rectangle (any kind; broken ones too). */
export type SceneryFinder = (minX: number, maxX: number, minZ: number, maxZ: number) => SceneryItem[];

/** Stable name of an item (its seeded spot). */
export function sceneryKey(kind: SceneryKind, x: number, z: number): string {
  return `${kind}:${Math.round(x * 100)}:${Math.round(z * 100)}`;
}

export class SceneryBreaks {
  readonly broken = new Set<string>();
  /** Bumped on every change (the views hide the broken ones again). */
  version = 0;
  private queue: SceneryBreak[] = [];
  private readonly last = new Map<number, THREE.Vector3>(); // limb id -> tip where it last checked

  constructor(
    readonly t: SceneryBreakTuning,
    private readonly find: SceneryFinder,
  ) {}

  isBroken(kind: SceneryKind, x: number, z: number): boolean {
    return this.broken.has(sceneryKey(kind, x, z));
  }

  /** Does a point at p hit the item? */
  hits(it: SceneryItem, p: THREE.Vector3, reach = this.t.TipReach): boolean {
    const t = this.t;
    if (it.kind === 'rock') {
      const cy = it.y + it.size * t.RockCentre;
      return Math.hypot(p.x - it.x, p.y - cy, p.z - it.z) <= it.size * t.RockShare + reach;
    }
    const giant = it.kind === 'giant';
    const r = giant ? it.size * t.GiantTrunkShare : Math.max(t.TrunkMin, it.size * t.TrunkShare);
    const top = it.y + it.size * (giant ? t.GiantTrunkTop : t.TrunkTop);
    if (p.y > top || p.y < it.y - t.UndermineDepth) return false;
    return Math.hypot(p.x - it.x, p.z - it.z) <= r + reach;
  }

  /** Breaks one item (no-op if it is already broken). Returns true if it broke now. */
  breakItem(it: SceneryItem, from: THREE.Vector3): boolean {
    const key = sceneryKey(it.kind, it.x, it.z);
    if (this.broken.has(key)) return false;
    this.broken.add(key);
    this.queue.push({ item: it, from: from.clone() });
    this.version++;
    return true;
  }

  /** A skill landing at (x, y, z): everything within StrikeRadius breaks. Returns how many. */
  strike(x: number, y: number, z: number): number {
    const r = this.t.StrikeRadius;
    const p = new THREE.Vector3(x, y, z);
    let n = 0;
    for (const it of this.find(x - r - this.t.QueryPad, x + r + this.t.QueryPad, z - r - this.t.QueryPad, z + r + this.t.QueryPad)) {
      // Heights are generous for a blow: anything whose trunk / rock is within r of the spot sideways.
      const q = p.clone();
      q.y = it.y + Math.min(it.size * 0.25, 1);
      if (this.hits(it, q, r) && this.breakItem(it, p)) n++;
    }
    return n;
  }

  /** Limb tips touching trunks / rocks break them. */
  update(limbs: readonly Limb[]): void {
    const t = this.t;
    const alive = new Set<number>();
    for (const l of limbs) {
      if (l.withered) continue;
      alive.add(l.id);
      const tip = l.tip();
      const last = this.last.get(l.id);
      if (last && last.distanceTo(tip) < t.ScanStep) continue;
      if (last) last.copy(tip);
      else this.last.set(l.id, tip.clone());
      const pad = t.QueryPad;
      for (const it of this.find(tip.x - pad, tip.x + pad, tip.z - pad, tip.z + pad)) {
        if (this.hits(it, tip)) this.breakItem(it, l.points.length > 1 ? l.points[l.points.length - 2] : tip);
      }
    }
    for (const id of this.last.keys()) if (!alive.has(id)) this.last.delete(id);
  }

  /** Breaks since the last call (the view animates them). */
  takeBreaks(): SceneryBreak[] {
    const q = this.queue;
    this.queue = [];
    return q;
  }

  // ---------------------------------------------------------------- save
  toSave(): string[] | undefined {
    return this.broken.size ? [...this.broken] : undefined;
  }

  restore(s: string[] | undefined): void {
    if (!Array.isArray(s)) return;
    for (const k of s) if (typeof k === 'string') this.broken.add(k);
    this.version++;
  }
}
