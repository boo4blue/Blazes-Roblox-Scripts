// One living root, branch or vine: a path of points from its base on the trunk (or on its parent) to
// the growing tip, with thickness, health and what it is doing. Pure game state: the mesh is
// built from it by world/growth/limbMesh.ts.
import * as THREE from 'three';
import { GROWTH, type LimbKindTuning } from '../../data/growthTypes';

export type LimbKind = 'root' | 'branch' | 'vine';
export type BranchType = 'none' | 'thorn' | 'fruit' | 'mana' | 'sensory' | 'spirit';

/** Ripeness at which a fruit (plain or spirit) counts as ripe. */
export const FRUIT_RIPE = 0.999;
export type LimbActivity = 'idle' | 'growing' | 'retracting' | 'connected' | 'holding' | 'wrapping' | 'withered' | 'split';

/** Something a limb tip is carrying: an underground object, or a surface prop (by layout index). */
export interface HeldItem {
  source: 'underground' | 'surface';
  id: number;
}

export interface LimbSave {
  id: number;
  kind: LimbKind;
  name: string;
  parent: number; // -1 for limbs that start on the trunk
  attach: number; // index of the parent point this limb starts at
  points: number[]; // flat x, y, z (metres, 3 decimals)
  radius: number;
  yaw: number;
  pitch: number;
  health: number;
  withered: boolean;
  sealed: boolean;
  type: BranchType;
  connection: number | null;
  held: HeldItem | null;
  fruit: number;
  /** Fruit branch: Life Essence was poured in, so its fruit is a spirit fruit. */
  spirit?: boolean;
  /** The thick part grown while combined (limbGroup.ts): [from m along, extra radius m, extra length per m, strands].
   *  Older saves have no strand count. */
  bulk?: [number, number, number] | [number, number, number, number];
}

/** What leading a combined group gives a limb (game/growth/limbGroup.ts). */
export interface GroupBoost {
  size: number; // limbs in the group, the lead included
  health: number; // the other members' max health, added to the lead's
  strength: number; // damage multiplier (the members' damage summed)
  energyPerMetre: number; // Nature Energy per metre grown (the members' costs summed)
  lengthRate: number; // extra length budget used per metre grown
  radiusAdd: number; // extra radius of the part grown while combined (m)
}

const round3 = (v: number) => Math.round(v * 1000) / 1000;

export class Limb {
  readonly points: THREE.Vector3[];
  yaw: number; // tip heading, degrees (Unreal convention, see cameraRig.directionFromYawPitch)
  pitch: number;
  health: number;
  withered = false;
  /** Split into child tips: no longer grows itself. */
  sealed = false;
  type: BranchType = 'none';
  activity: LimbActivity = 'idle';
  /** Retracting on its own (card "Retract") until stopped or fully pulled back. */
  autoRetract = false;
  /** Why it could not grow / act this frame ('' when fine). */
  blockReason = '';
  /** Underground object this root is tapped into. */
  connection: number | null = null;
  held: HeldItem | null = null;
  /** Soil creature held and drained. */
  wrapping: number | null = null;
  /** Root above ground: surface creature (interactable index) wrapped and squeezed (rootSurfaceActions.ts). */
  surfaceWrap: number | null = null;
  /** Seconds to the next squeeze of surfaceWrap. */
  wrapTimer = 0;
  /** Root above ground: surface thing (interactable index) it drinks from steadily. */
  surfaceConnection: number | null = null;
  /** Fruit branch: 0..1 ripeness. */
  fruit = 0;
  /** Fruit branch: its fruit is a spirit fruit (Life Essence was poured in). */
  spirit = false;
  /** Seconds of Mana-branch growth boost left. */
  boostSeconds = 0;
  /** Bumped whenever the path or thickness changes (the mesh rebuilds when it differs). */
  version = 0;
  private cachedLength = -1;

  constructor(
    readonly id: number,
    readonly kind: LimbKind,
    public name: string,
    readonly t: LimbKindTuning,
    public baseRadius: number,
    points: THREE.Vector3[],
    yaw: number,
    pitch: number,
    public parent: Limb | null = null,
    public attachIndex = 0,
  ) {
    if (points.length < 2) throw new Error('A limb needs at least a base and a tip point');
    this.points = points;
    this.yaw = yaw;
    this.pitch = pitch;
    this.health = t.MaxHealth;
  }

  get length(): number {
    if (this.cachedLength < 0) {
      let sum = 0;
      for (let i = 1; i < this.points.length; i++) sum += this.points[i].distanceTo(this.points[i - 1]);
      this.cachedLength = sum;
    }
    return this.cachedLength;
  }

  /** Set every frame by LimbNetwork.applyMods (Evolution upgrades / Taproot). */
  healthFactor = 1;
  damageFactor = 1;
  absorbFactor = 1;
  growFactor = 1;
  inTaproot = false;
  /** m this root may dig below the bedrock line (Digging Roots; more for the Taproot and roots combined into it). */
  extraDepth = 0;
  /** Combined limbs (limbGroup.ts): set every frame while it leads a group, null when alone. */
  group: GroupBoost | null = null;
  /** The thick part grown while combined: from this many m along (−1 = none), extra radius (m) and extra length budget
   *  used per metre of it. Kept after the group ends; cleared when pulled back past it. */
  bulkFrom = -1;
  bulkExtra = 0;
  bulkRate = 0;
  /** How many limbs were twisted together in the thick part (drawn as that many strands, limbBraid.ts). */
  bulkStrands = 0;
  /** Pull back to this many m along, then stop (−1 = not pulling back): a combined limb going home on Uncombine. */
  retractTo = -1;
  /** Grab (limbGrab.ts, user 2026-12-12): index of the creature this vine / branch carries (null = none), where the
   *  creature's root sits relative to the point it hangs from, its struggle bar (0..1, full = it breaks free), and
   *  whether it is being choked. Not saved: a reload drops it. */
  carrying: number | null = null;
  readonly carryOffset = new THREE.Vector3();
  struggle = 0;
  choking = false;
  chokeTimer = 0;
  /** In a live combined pile right now (limbGroup.ts): its real strands are drawn, so the braid drawing is hidden. */
  inPile = false;

  get maxHealth(): number {
    return this.t.MaxHealth * this.healthFactor + (this.group?.health ?? 0);
  }

  /** Length budget the thick part uses on top of its real length (m). */
  bulkUsed(): number {
    return this.bulkFrom < 0 ? 0 : Math.max(0, this.length - this.bulkFrom) * this.bulkRate;
  }

  tip(): THREE.Vector3 {
    return this.points[this.points.length - 1];
  }

  base(): THREE.Vector3 {
    return this.points[0];
  }

  /** Radius at a fraction (0 base .. 1 tip) along the limb. `bulkShare` (0..1) of the thick part's extra radius is
   *  counted: gameplay always uses all of it; the drawn core uses part and the braided strands make up the rest. */
  radiusAt(fraction: number, bulkShare = 1): number {
    const f = Math.min(Math.max(fraction, 0), 1);
    const extra = this.bulkFrom >= 0 && f * this.length >= this.bulkFrom - 1e-6 ? this.bulkExtra * bulkShare : 0;
    return Math.max(this.t.MinRadius, (this.baseRadius + extra) * (1 - this.t.TipTaper * f));
  }

  tipRadius(): number {
    return this.radiusAt(1);
  }

  changed(): void {
    this.cachedLength = -1;
    this.version++;
  }

  /** Moves the tip along dir (unit) by dist; commits a new path point every SegmentLength. */
  extend(dir: THREE.Vector3, dist: number): void {
    if (!(dist > 0)) return;
    const tip = this.points[this.points.length - 1];
    tip.addScaledVector(dir, dist);
    this.cutLoop();
    if (tip.distanceTo(this.points[this.points.length - 2]) >= this.t.SegmentLength) {
      if (this.points.length >= this.t.MaxPoints) this.thin(); // never exceed the mesh buffer
      this.points.push(tip.clone());
    }
    this.changed();
  }

  /** The tip came back next to a point it passed a few points ago (grinding on a rock, circling): the loop between is
   *  cut out, so no length piles up in one spot (GROWTH.Path). Only for a limb without children (attach indices). */
  private cutLoop(): boolean {
    const pts = this.points;
    const tip = pts[pts.length - 1];
    const p = GROWTH.Path;
    const reach = this.t.SegmentLength * p.LoopCutFraction;
    const last = pts.length - 1 - p.LoopMinBack;
    const first = Math.max(1, last - p.LoopWindow);
    for (let i = first; i <= last; i++) {
      if (pts[i].distanceToSquared(tip) < reach * reach) {
        pts.splice(i + 1, pts.length - 2 - i);
        this.changed();
        if (this.bulkFrom >= 0 && this.length <= this.bulkFrom + 1e-4) this.clearBulk();
        return true;
      }
    }
    return false;
  }

  /** At MaxPoints: the path is re-spaced evenly with ThinKeepFraction of the points (base and tip stay), so no one
   *  segment grows long however often this happens. */
  private thin(): void {
    const pts = this.points;
    const keep = Math.max(3, Math.floor(this.t.MaxPoints * GROWTH.Path.ThinKeepFraction));
    const total = this.length;
    if (!(total > 0)) return;
    const step = total / (keep - 1);
    const out: THREE.Vector3[] = [pts[0].clone()];
    let seg = 1;
    let along = 0; // distance from pts[0] to pts[seg - 1]
    for (let k = 1; k < keep - 1; k++) {
      const want = k * step;
      while (seg < pts.length - 1 && along + pts[seg].distanceTo(pts[seg - 1]) < want) {
        along += pts[seg].distanceTo(pts[seg - 1]);
        seg++;
      }
      const len = pts[seg].distanceTo(pts[seg - 1]);
      out.push(pts[seg - 1].clone().lerp(pts[seg], len > 0 ? Math.min(1, (want - along) / len) : 0));
    }
    out.push(pts[pts.length - 1]); // the same tip object (extend keeps moving it)
    pts.length = 0;
    pts.push(...out);
    this.changed();
  }

  /** Cuts every loop out of the whole path (loading an older save that piled up). Returns m removed. */
  untangle(): number {
    const before = this.length;
    const pts = this.points;
    const p = GROWTH.Path;
    const reach2 = (this.t.SegmentLength * p.LoopCutFraction) ** 2;
    for (let i = 1; i < pts.length - 1 - p.LoopMinBack; i++) {
      for (let j = Math.min(pts.length - 1, i + p.LoopWindow); j > i + p.LoopMinBack; j--) {
        if (pts[j].distanceToSquared(pts[i]) < reach2) {
          // Keep pts[i]; drop everything after it up to pts[j] (the tip itself is never dropped).
          const end = j === pts.length - 1 ? j - 1 : j;
          if (end > i) pts.splice(i + 1, end - i);
          break;
        }
      }
    }
    this.changed();
    if (this.bulkFrom >= 0 && this.length <= this.bulkFrom + 1e-4) this.clearBulk();
    return before - this.length;
  }

  /**
   * Pulls the tip back along its own path by up to dist, never below minLength. Returns the
   * distance actually retracted. The heading follows the path so growing again continues it.
   */
  retract(dist: number, minLength: number): number {
    let left = Math.min(Math.max(dist, 0), Math.max(this.length - minLength, 0));
    const done = left;
    while (left > 1e-9) {
      const n = this.points.length;
      const tip = this.points[n - 1];
      const prev = this.points[n - 2];
      const seg = tip.distanceTo(prev);
      if (seg > left) {
        tip.lerp(prev, left / seg);
        left = 0;
      } else {
        left -= seg;
        if (n > 2) this.points.pop();
        else {
          tip.copy(prev);
          left = 0;
        }
      }
    }
    if (done > 0) {
      const n = this.points.length;
      const d = this.points[n - 1].clone().sub(this.points[n - 2]);
      if (d.lengthSq() < 1e-8 && n > 2) d.copy(this.points[n - 2]).sub(this.points[n - 3]);
      if (d.lengthSq() > 1e-8) {
        d.normalize();
        this.yaw = (Math.atan2(d.z, d.x) * 180) / Math.PI;
        this.pitch = (Math.asin(Math.min(Math.max(d.y, -1), 1)) * 180) / Math.PI;
      }
      this.changed();
      if (this.bulkFrom >= 0 && this.length <= this.bulkFrom + 1e-4) this.clearBulk();
    }
    return done;
  }

  /** Bite / damage. At 0 the limb withers: it lets go of everything and must be pulled back. */
  damage(amount: number): void {
    if (!(amount > 0) || this.withered) return;
    this.health = Math.max(0, this.health - amount * this.damageFactor);
    if (this.health <= 0) {
      this.withered = true;
      this.autoRetract = false;
      this.connection = null;
      this.wrapping = null;
    }
  }

  clearBulk(): void {
    this.bulkFrom = -1;
    this.bulkExtra = 0;
    this.bulkRate = 0;
    this.bulkStrands = 0;
    this.changed();
  }

  heal(amount: number, recoverFraction: number): void {
    if (!(amount > 0)) return;
    this.health = Math.min(this.maxHealth, this.health + amount);
    if (this.withered && this.health >= this.maxHealth * recoverFraction) this.withered = false;
  }

  toSave(): LimbSave {
    const flat: number[] = [];
    for (const p of this.points) flat.push(round3(p.x), round3(p.y), round3(p.z));
    return {
      id: this.id,
      kind: this.kind,
      name: this.name,
      parent: this.parent ? this.parent.id : -1,
      attach: this.attachIndex,
      points: flat,
      radius: this.baseRadius,
      yaw: round3(this.yaw),
      pitch: round3(this.pitch),
      health: round3(this.health),
      withered: this.withered,
      sealed: this.sealed,
      type: this.type,
      connection: this.connection,
      held: this.held,
      fruit: round3(this.fruit),
      spirit: this.spirit,
      ...(this.bulkFrom >= 0 ? { bulk: [round3(this.bulkFrom), round3(this.bulkExtra), round3(this.bulkRate), this.bulkStrands] as [number, number, number, number] } : {}),
    };
  }
}
