// Grubs, beetles and ants living in the soil (game state; drawn by undergroundObjects.ts). They smell roots, crawl
// to them and bite (damaging the root). Roots can impale them or wrap and drain them. World time.
// Free-roaming bugs (SoilCreatures.Grubs / Beetles, 0 since underground system phase 3) wander, sense roots within
// SenseRootRadius and come back after RespawnSeconds somewhere else. Nest bugs (`nest` set, spawned by
// game/underground/nests.ts through spawnAt) are driven by the nest's SoilBrain: what to hunt, where to idle in the
// nest, how to move (tunnels + slow digging); they never respawn by themselves (the nest breeds new ones).
import * as THREE from 'three';
import type { SoilCreatureTuning } from '../../data/growthTypes';
import type { Limb } from '../../game/growth/limb';
import type { LimbNetwork } from '../../game/growth/limbNetwork';
import { SeededRandom } from '../random';
import type { UndergroundField } from './undergroundField';

export type SoilCreatureKind = 'grub' | 'beetle' | 'ant';

export interface SoilCreature {
  id: number;
  kind: SoilCreatureKind;
  label: string;
  pos: THREE.Vector3;
  heading: number; // radians around the up axis (atan2(z, x))
  health: number;
  maxHealth: number;
  alive: boolean;
  respawnIn: number;
  /** Root id holding it (wrapped creatures follow that tip and cannot bite). */
  wrappedBy: number | null;
  biteTimer: number;
  wanderTimer: number;
  wanderDir: THREE.Vector3;
  target: THREE.Vector3 | null;
  targetLimb: Limb | null;
  checkTimer: number;
  /** Crawl animation phase. */
  phase: number;
  /** Nest it belongs to (null: a free-roaming bug). */
  nest: number | null;
  /** The nest's queen (bigger, stays home, the nest stops breeding when she dies). */
  queen: boolean;
  /** Nest bugs: where it is walking to while idle. */
  wanderTo: THREE.Vector3 | null;
}

/** Drives nest bugs (game/underground/nests.ts). */
export interface SoilBrain {
  /** The root point to go for, or null (idle at home). */
  pickTarget(c: SoilCreature, network: LimbNetwork): { point: THREE.Vector3; limb: Limb } | null;
  /** A point in its nest to walk to while idle, and for how many seconds. */
  wander(c: SoilCreature): { point: THREE.Vector3; seconds: number };
  /** Moves c.pos towards `to` (in place). */
  step(c: SoilCreature, to: THREE.Vector3, dt: number): void;
  /** Bite damage multiplier. */
  biteScale(c: SoilCreature): number;
  speed(c: SoilCreature): number;
}

const SPAWN_ATTEMPTS = 30;
const SPAWN_DEPTH_MIN = 0.4; // below MinDepth
const SPAWN_DEPTH_MAX = 3.5;
const WANDER_MIN = 2;
const WANDER_MAX = 5;
const WANDER_SPEED = 0.4; // fraction of the creature's speed while wandering
const STOP_FRACTION = 0.75; // stops this fraction of BiteRange from the root

export class SoilCreatures {
  readonly list: SoilCreature[] = [];
  /** Set by the nests (game/underground/nests.ts). */
  brain: SoilBrain | null = null;
  private readonly rng: SeededRandom;
  private readonly space;

  constructor(
    private t: SoilCreatureTuning,
    private field: UndergroundField,
    seed: number,
    private ground: (x: number, z: number) => number,
  ) {
    this.rng = new SeededRandom(seed);
    this.space = field.rootSpace();
    let id = 0;
    for (let i = 0; i < t.Grubs; i++) this.list.push(this.make(id++, 'grub'));
    for (let i = 0; i < t.Beetles; i++) this.list.push(this.make(id++, 'beetle'));
  }

  private make(id: number, kind: SoilCreatureKind): SoilCreature {
    const maxHealth = kind === 'grub' ? this.t.GrubHealth : this.t.BeetleHealth;
    const c: SoilCreature = {
      id,
      kind,
      label: kind === 'grub' ? 'Grub' : 'Beetle',
      pos: new THREE.Vector3(),
      heading: this.rng.range(-Math.PI, Math.PI),
      health: maxHealth,
      maxHealth,
      alive: true,
      respawnIn: 0,
      wrappedBy: null,
      biteTimer: 0,
      wanderTimer: 0,
      wanderDir: new THREE.Vector3(1, 0, 0),
      target: null,
      targetLimb: null,
      checkTimer: this.rng.range(0, this.t.CheckInterval),
      phase: this.rng.range(0, 10),
      nest: null,
      queen: false,
      wanderTo: null,
    };
    this.spawn(c);
    return c;
  }

  /**
   * A nest bug at `pos` (reuses a dead slot of the same nest and kind, else a new id). Ids stay list indices.
   */
  spawnAt(kind: SoilCreatureKind, pos: THREE.Vector3, nest: number, queen: boolean, maxHealth: number, label: string): SoilCreature {
    let c = this.list.find((x) => !x.alive && x.nest === nest && x.kind === kind && x.queen === queen);
    if (!c) {
      c = {
        id: this.list.length,
        kind,
        label,
        pos: new THREE.Vector3(),
        heading: 0,
        health: maxHealth,
        maxHealth,
        alive: true,
        respawnIn: 0,
        wrappedBy: null,
        biteTimer: 0,
        wanderTimer: 0,
        wanderDir: new THREE.Vector3(1, 0, 0),
        target: null,
        targetLimb: null,
        checkTimer: 0,
        phase: 0,
        nest,
        queen,
        wanderTo: null,
      };
      this.list.push(c);
    }
    c.pos.copy(pos);
    c.heading = this.rng.range(-Math.PI, Math.PI);
    c.health = c.maxHealth = maxHealth;
    c.label = label;
    c.alive = true;
    c.wrappedBy = null;
    c.target = null;
    c.targetLimb = null;
    c.wanderTo = null;
    c.wanderTimer = 0;
    c.biteTimer = 0;
    c.checkTimer = this.rng.range(0, this.t.CheckInterval);
    c.phase = this.rng.range(0, 10);
    return c;
  }

  private spawn(c: SoilCreature): void {
    const ft = this.field.t;
    const o = this.field.origin;
    for (let a = 0; a < SPAWN_ATTEMPTS; a++) {
      const half = ft.AreaHalfExtent - 1;
      const x = o.x + this.rng.range(-half, half);
      const z = o.z + this.rng.range(-half, half);
      if (Math.hypot(x - o.x, z - o.z) < ft.TrunkKeepOut + 1) continue;
      const top = this.ground(x, z) - ft.MinDepth;
      const p = new THREE.Vector3(x, top - this.rng.range(SPAWN_DEPTH_MIN, SPAWN_DEPTH_MAX), z);
      if (this.field.obstacleSpheres(p, 0.2, []).some((s) => Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z) < s.r + 0.25)) continue;
      c.pos.copy(p);
      break;
    }
    c.health = c.maxHealth;
    c.alive = true;
    c.wrappedBy = null;
    c.target = null;
    c.targetLimb = null;
  }

  speedOf(c: SoilCreature): number {
    if (c.nest !== null && this.brain) return this.brain.speed(c);
    return c.kind === 'grub' ? this.t.GrubSpeed : this.t.BeetleSpeed;
  }

  /** Nearest living creature within reach of p (surface distance ~ centre distance for insects). */
  nearest(p: THREE.Vector3, reach: number, filter: (c: SoilCreature) => boolean = () => true): { creature: SoilCreature; dist: number } | null {
    let best: { creature: SoilCreature; dist: number } | null = null;
    for (const c of this.list) {
      if (!c.alive || !filter(c)) continue;
      const d = c.pos.distanceTo(p);
      if (d <= reach && (!best || d < best.dist)) best = { creature: c, dist: d };
    }
    return best;
  }

  byId(id: number): SoilCreature | undefined {
    return this.list[id];
  }

  /** Returns true if this killed it. */
  damage(c: SoilCreature, amount: number): boolean {
    if (!c.alive || !(amount > 0)) return false;
    c.health = Math.max(0, c.health - amount);
    if (c.health > 0) return false;
    c.alive = false;
    c.wrappedBy = null;
    c.respawnIn = this.t.RespawnSeconds;
    return true;
  }

  /** World time. onBite fires when a creature bites a root. */
  update(dt: number, network: LimbNetwork, onBite: (c: SoilCreature, limb: Limb) => void): void {
    if (dt <= 0) return;
    const t = this.t;
    for (const c of this.list) {
      if (!c.alive) {
        if (c.nest !== null) continue; // its nest breeds new ones
        c.respawnIn -= dt;
        if (c.respawnIn <= 0) this.spawn(c);
        continue;
      }
      if (c.wrappedBy !== null) {
        c.phase += dt * 9; // struggles
        continue;
      }
      if (c.nest !== null && this.brain) {
        this.updateNestBug(c, this.brain, dt, network, onBite);
        continue;
      }
      c.checkTimer -= dt;
      if (c.checkTimer <= 0) {
        c.checkTimer = t.CheckInterval;
        const near = network.nearestRootPoint(c.pos, t.SenseRootRadius);
        c.target = near ? near.point.clone() : null;
        c.targetLimb = near ? near.limb : null;
      }
      const speed = this.speedOf(c);
      let move = new THREE.Vector3();
      if (c.target && c.targetLimb && network.limbs.includes(c.targetLimb)) {
        const to = c.target.clone().sub(c.pos);
        const d = to.length();
        if (d > t.BiteRange * STOP_FRACTION) move = to.multiplyScalar(Math.min(speed * dt, d - t.BiteRange * STOP_FRACTION) / d);
        if (d <= t.BiteRange && !c.targetLimb.withered) {
          c.biteTimer += dt;
          if (c.biteTimer >= t.BiteInterval) {
            c.biteTimer = 0;
            c.targetLimb.damage(t.BiteDamage);
            onBite(c, c.targetLimb);
          }
        } else c.biteTimer = Math.min(c.biteTimer, t.BiteInterval * 0.5);
      } else {
        c.wanderTimer -= dt;
        if (c.wanderTimer <= 0) {
          c.wanderTimer = this.rng.range(WANDER_MIN, WANDER_MAX);
          const a = this.rng.range(-Math.PI, Math.PI);
          c.wanderDir.set(Math.cos(a), this.rng.range(-0.25, 0.25), Math.sin(a)).normalize();
        }
        move.copy(c.wanderDir).multiplyScalar(speed * WANDER_SPEED * dt);
      }
      if (move.lengthSq() > 1e-12) {
        const next = c.pos.clone().add(move);
        for (const s of this.field.obstacleSpheres(next, 0.1, [])) {
          const away = new THREE.Vector3(next.x - s.x, next.y - s.y, next.z - s.z);
          const dist = away.length();
          if (dist < s.r + 0.12 && dist > 1e-6) next.copy(new THREE.Vector3(s.x, s.y, s.z).addScaledVector(away, (s.r + 0.12) / dist));
        }
        const b = this.space.clamp(next);
        if (b.normal) c.wanderDir.reflect(b.normal);
        c.pos.copy(b.point);
        c.heading = Math.atan2(move.z, move.x);
        c.phase += dt * 6;
      }
    }
  }

  private updateNestBug(c: SoilCreature, b: SoilBrain, dt: number, network: LimbNetwork, onBite: (c: SoilCreature, limb: Limb) => void): void {
    const t = this.t;
    c.checkTimer -= dt;
    if (c.checkTimer <= 0) {
      c.checkTimer = t.CheckInterval;
      const tg = b.pickTarget(c, network);
      c.target = tg ? tg.point.clone() : null;
      c.targetLimb = tg ? tg.limb : null;
    }
    let goal: THREE.Vector3 | null = null;
    if (c.target && c.targetLimb && network.limbs.includes(c.targetLimb)) {
      const d = c.target.distanceTo(c.pos);
      if (d > t.BiteRange * STOP_FRACTION) goal = c.target;
      if (d <= t.BiteRange && !c.targetLimb.withered) {
        c.biteTimer += dt;
        if (c.biteTimer >= t.BiteInterval) {
          c.biteTimer = 0;
          c.targetLimb.damage(t.BiteDamage * b.biteScale(c));
          onBite(c, c.targetLimb);
        }
      } else c.biteTimer = Math.min(c.biteTimer, t.BiteInterval * 0.5);
    } else {
      c.wanderTimer -= dt;
      if (c.wanderTimer <= 0 || !c.wanderTo) {
        const w = b.wander(c);
        c.wanderTo = w.point;
        c.wanderTimer = w.seconds;
      }
      if (c.wanderTo.distanceTo(c.pos) > 0.08) goal = c.wanderTo;
    }
    if (!goal) return;
    const before = c.pos.clone();
    b.step(c, goal, dt);
    const moved = c.pos.clone().sub(before);
    if (moved.lengthSq() > 1e-12) {
      c.heading = Math.atan2(moved.z, moved.x);
      c.phase += dt * 6;
    }
  }
}
