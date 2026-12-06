// One living root, branch or vine: a path of points from its base on the trunk (or on its parent) to
// the growing tip, with thickness, health and what it is doing. Pure game state: the mesh is
// built from it by world/growth/limbMesh.ts.
import * as THREE from 'three';
import type { LimbKindTuning } from '../../data/growthTypes';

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

  get maxHealth(): number {
    return this.t.MaxHealth * this.healthFactor;
  }

  tip(): THREE.Vector3 {
    return this.points[this.points.length - 1];
  }

  base(): THREE.Vector3 {
    return this.points[0];
  }

  /** Radius at a fraction (0 base .. 1 tip) along the limb. */
  radiusAt(fraction: number): number {
    const f = Math.min(Math.max(fraction, 0), 1);
    return Math.max(this.t.MinRadius, this.baseRadius * (1 - this.t.TipTaper * f));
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
    const n = this.points.length;
    const tip = this.points[n - 1];
    tip.addScaledVector(dir, dist);
    if (tip.distanceTo(this.points[n - 2]) >= this.t.SegmentLength) {
      if (n < this.t.MaxPoints) this.points.push(tip.clone());
      else this.points[n - 2].copy(tip); // safety: never exceed the mesh buffer
    }
    this.changed();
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
    };
  }
}
