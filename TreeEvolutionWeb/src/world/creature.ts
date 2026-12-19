// Hares and glowmoths (port of AAmbientCreature). Behaviour runs on world time, so creatures slow
// down with everything else while something is selected. Distances in tuning are cm -> metres.
import { paralysis } from '../game/paralysis';
import * as THREE from 'three';
import type { CreatureTuning } from '../data/types';
import { smoothingAlpha } from '../core/lookMath';
import { SLOT, UE_TO_M, type Placement, type PropMeshes } from '../wasm/coreBridge';
import { InteractableProp } from './interactableProp';
import { SeededRandom } from './random';
import type { Interactable } from '../game/interactable';
import type { MotionDef } from '../data/fxTypes';
import { CreatureMotion } from './fx/creatureMotion';
import { CreatureUnder, type UnderWorld } from './creatureUnder';
import type { WalkStep } from '../game/underground/walkSpace';

const UP = new THREE.Vector3(0, 1, 0);
const POSE_DIR = new THREE.Vector3();
const POSE_SIDE = new THREE.Vector3();
const POSE_Q = new THREE.Quaternion();
const TREE_KEEP_OUT = 1.5; // m, never hop into the sapling
const SHELTER_DISTANCE = 1.9; // m, protected hares rest this far from the trunk
const POND_KEEP_OUT = 0.4;
const CLEARING_FRACTION = 0.92;
const FLEE_HOP_SCALE = 1.3;
const FLEE_HOP_TIME = 0.7;
const SHOVE_HOP_TIME = 0.5; // a kicked hare is thrown in a hop this fraction of a normal one
const CHAINED_HOP_PAUSE = 0.05;
const MOTH_FOLLOW = 0.08; // s, smoothing toward the orbit point
const MOTH_SHELTER_HEIGHT = 1.7; // m above the trunk base
const WANDER_ATTEMPTS = 8;
const FLEE_FAN = [0, 0.5, -0.5, 1, -1, 1.6, -1.6];
const MOTH_BOB_FREQ = 2.3;
const DEG = Math.PI / 180;
const LURE_STOP_DISTANCE = 0.6; // m: hares stop wandering toward a lure this close to it
const TASK_HOP_PAUSE = 0.25; // s between hops while heading for a pond or following an order
const CARRY_SWAY = 0.14; // rad: how far a carried creature swings (Grab)
const CARRY_SWAY_HZ = 0.7;
const MOTH_DRINK_HEIGHT = 0.35; // m above the water's edge
const MOTH_DRINK_ORBIT = 0.4; // fraction of the normal orbit radius while drinking
const SYNC_DEPTH = 0.5; // m: feet this far under the ground are taken as underground (a restored save)

/** Something a creature walks to and then does where it stands (an order, or drinking). */
export interface CreatureTask {
  x: number;
  z: number;
  /** m: this close to (x, z) counts as there. */
  reach: number;
  /** Called every world tick while there; false = done, look for something else to do. */
  act(dt: number, x: number, z: number): boolean;
}

/** Step 6: orders for friendly creatures (game/monsterOrders.ts); they beat drinking. */
export interface OrderHook {
  task(it: Interactable, x: number, z: number): CreatureTask | null;
}

/** Step 5b: essence ponds (game/pondDrinking.ts). */
export interface DrinkHook {
  /** m: this close to the drinking spot counts as there. */
  reach: number;
  /** Drinking spot to head for, or null. */
  goal(it: Interactable, x: number, z: number): { x: number; z: number } | null;
  /** Drink for dt world seconds; false = done. */
  sip(it: Interactable, dt: number): boolean;
}

/** Step 6b: a possessed creature is moved by the player instead of its AI. */
export interface DriveInput {
  /** World direction to move in (x, z), length 0..1 (joystick strength). */
  x: number;
  z: number;
  /** m/s at full strength (before the creature's level speed and slowing effects). */
  speed: number;
  /** Glowmoth: m above the ground it flies at. */
  hover: number;
  /** Hare: hops per second while it moves. */
  hopHz: number;
}

export interface CreatureWorld {
  ground(x: number, z: number): number;
  clearingRadius: number; // m
  /** The open world (web): a creature the player drives may leave the clearing, up to `radius` m from
   *  the centre, over ground no steeper than `maxClimb` (rise per metre, up or down). One left outside
   *  the clearing may walk anywhere inside `radius` until it is back in. */
  roam?: { radius: number; maxClimb: number };
  ponds: { x: number; z: number; radius: number }[];
  tree: THREE.Vector3;
  /** Something that draws creatures to it (a ripe fruit branch), or null. */
  lure?: (x: number, z: number) => THREE.Vector3 | null;
  /** True while creatures that are hurt should not flee (Step 3: a hiding mist). */
  calm?: () => boolean;
  /** Movement multiplier at a spot (drowsy spores, Verdant Aura); 1 = normal. */
  speedFactor?: (x: number, z: number, it?: Interactable) => number;
  /** Called every update with where the creature is (Verdant Aura heals friends). */
  aura?: (it: Interactable, x: number, z: number, worldDt: number) => void;
  /** Step 5b: drinking from essence ponds. */
  drink?: DrinkHook;
  /** Step 6: orders for friendly creatures. */
  orders?: OrderHook;
  /** Fruit wild creatures can reach (game/fruit/fruitFeeding.ts); beats drinking, not orders. */
  food?: { task(it: Interactable, x: number, z: number): CreatureTask | null };
  /** Connected underground phase 3: the walk space, so bodies go down holes, tunnels and caves they fit. */
  under?: UnderWorld;
  /** Step 6b: player input for a possessed creature (game/possession.ts), or null to let its AI run. */
  drive?: (it: Interactable) => DriveInput | null;
  /** Step 6c: creature abilities (game/creatureAbilities.ts). */
  abilities?: {
    /** Burrowed: the body is hidden and the AI waits. */
    hidden(it: Interactable): boolean;
    busy(it: Interactable): boolean;
    /** m above its normal flying height (Soar). */
    lift(it: Interactable): number;
    /** A Lure Light drawing it there, or null. */
    lureFor(it: Interactable, x: number, z: number): { x: number; z: number } | null;
  };
  /** A beaten area boss yields (game/areaBosses.ts): it stays where it is, so its choice menu stays in reach. */
  held?: (it: Interactable) => boolean;
  /** Fights between creatures (game/creatureCombat.ts); beat orders, fruit and drinking. */
  combat?: OrderHook & {
    /** True while a hit should not make it flee (it is fighting, or going to rest). */
    stands(it: Interactable): boolean;
  };
}

type HareState = 'rest' | 'hop' | 'dead';

export interface CreatureSave {
  x: number;
  y: number;
  z: number;
  heading: number;
}

export class Creature extends InteractableProp {
  private readonly rng: SeededRandom;
  private readonly home: THREE.Vector3;
  private readonly isMoth: boolean;
  private state: HareState = 'rest';
  private timer: number;
  private fleeHopsLeft = 0;
  private hopFrom = new THREE.Vector2();
  private hopTo = new THREE.Vector2();
  private hopDuration = 0.3;
  private heading: number; // radians, Unreal-style yaw in the (x, z) plane: atan2(z, x)
  private orbitAngle: number;
  private flapTime = 0;
  private acting: CreatureTask | null = null; // doing a task where it stands
  private toTask = false; // the current hop heads for a task
  private driven = false; // Step 6b: moved by the player last update
  /** Grab (game/growth/limbGrab.ts): the point its root hangs at while a vine / branch carries it; null = free. */
  private carried: THREE.Vector3 | null = null;
  private swayTime = 0;
  private hopPhase = 0; // possessed hare: 0..1 through the current hop
  private motion = new CreatureMotion(); // ability / hit body motion (world/fx/creatureMotion.ts)
  /** Underground (world/creatureUnder.ts): where its feet are in the dug spaces. */
  readonly under: CreatureUnder;
  private hopFromY = NaN; // feet height at the hop's start / end when underground (NaN = the ground)
  private hopToY = NaN;
  private climbTo: WalkStep | null = null; // the next hop goes straight here (climbing out)
  /** Step 6b: hidden while the camera looks out of its eyes. */
  bodyHidden = false;

  constructor(placement: Placement, meshes: PropMeshes, private t: CreatureTuning, private world: CreatureWorld, cullDistance: number) {
    super(placement, meshes, 0, cullDistance);
    this.rng = new SeededRandom(placement.seed);
    this.home = new THREE.Vector3(...placement.position);
    this.isMoth = placement.kind === 'Glowmoth';
    this.heading = -placement.rotationY;
    this.orbitAngle = this.rng.range(0, Math.PI * 2);
    this.timer = this.rng.range(t.HareRestMin, t.HareRestMax);
    this.root.rotation.order = 'YXZ'; // yaw, then roll (dead hare lies on its side)
    this.under = new CreatureUnder(this.root, () => this.world.under);
    for (const slot of [SLOT.wingLeft, SLOT.wingRight]) {
      const wing = this.slotMeshes[slot];
      if (wing) wing.castShadow = false;
    }
  }

  override bind(...args: Parameters<InteractableProp['bind']>): void {
    super.bind(...args);
    const it = this.interactable!;
    it.events.damaged = () => {
      if (this.state === 'dead') return;
      if (this.world.combat?.stands(it)) {
        // Stands its ground: stop what it was doing and ask what to do now (fight, or rest).
        this.fleeHopsLeft = 0;
        if (this.state === 'rest') {
          this.acting = null;
          this.timer = 0;
        }
        return;
      }
      if (this.world.calm?.()) return;
      this.fleeHopsLeft = Math.round(this.t.HareFleeHops);
      if (this.state === 'rest') this.timer = 0;
    };
    it.events.died = () => this.die();
    // A fallen friend revived where it lies: it gets up and rests a moment.
    it.events.revived = () => {
      this.state = 'rest';
      this.acting = null;
      this.toTask = false;
      this.fleeHopsLeft = 0;
      this.timer = this.rng.range(this.t.HareRestMin, this.t.HareRestMax);
      this.applyTransform();
    };
    const baseRespawned = it.events.respawned;
    it.events.respawned = () => {
      this.resetAtHome();
      baseRespawned?.();
    };
    it.events.protected = () => {
      this.fleeHopsLeft = 0;
      if (this.state === 'rest') this.timer = 0;
    };
  }

  toCreatureSave(): CreatureSave {
    const p = this.root.position;
    return { x: p.x, y: p.y, z: p.z, heading: this.heading };
  }

  restoreCreature(s: CreatureSave): void {
    if (![s.x, s.y, s.z, s.heading].every(Number.isFinite)) return;
    this.heading = s.heading;
    this.root.position.set(s.x, s.y, s.z);
    this.under.sync(s.x, s.y, s.z);
    if (this.state === 'dead') this.die();
    else this.applyTransform();
  }

  /** Dev tools: moves the creature and the spot it wanders around to (x, y, z). Not saved: after a reload it wanders back. */
  moveHome(x: number, y: number, z: number): void {
    this.home.set(x, y, z);
    this.resetAtHome();
  }

  /** The open world's areas (world/areaLife): a new home spot, without moving it (restoring a save). */
  setHome(x: number, y: number, z: number): void {
    this.home.set(x, y, z);
  }

  /** The spot it wanders around (a copy). */
  homeSpot(): THREE.Vector3 {
    return this.home.clone();
  }

  /** A new creature appears at its home spot, upright and calm. */
  private resetAtHome(): void {
    this.state = 'rest';
    this.acting = null;
    this.toTask = false;
    this.fleeHopsLeft = 0;
    this.heading = -this.placement.rotationY;
    this.timer = this.rng.range(this.t.HareRestMin, this.t.HareRestMax);
    this.under.reset();
    this.root.position.copy(this.home);
    this.applyTransform();
  }

  /** Movement multiplier from the creature's level (1 for creatures without levels). */
  private get speed(): number {
    const p = this.root.position;
    return (this.interactable?.stats()?.speed ?? 1) * (this.world.speedFactor?.(p.x, p.z, this.interactable ?? undefined) ?? 1);
  }

  private die(): void {
    this.state = 'dead';
    this.fleeHopsLeft = 0;
    const p = this.root.position;
    p.y = this.under.feet(p.x, p.z, this.world.ground(p.x, p.z));
    this.root.rotation.set(Math.PI / 2, -this.heading, 0); // lies on its side where it fell
    this.root.updateMatrixWorld(true);
  }

  private applyTransform(): void {
    this.root.rotation.set(0, -this.heading, 0);
    this.root.updateMatrixWorld(true);
  }

  /** Inside the clearing; or, in the open world, inside its walk radius while driven or already outside. */
  private inBounds(x: number, z: number): boolean {
    const clearing = this.world.clearingRadius * CLEARING_FRACTION;
    if (Math.hypot(x, z) <= clearing) return true;
    const roam = this.world.roam;
    if (!roam || Math.hypot(x, z) > roam.radius) return false;
    const p = this.root.position;
    return this.driven || Math.hypot(p.x, p.z) > clearing;
  }

  /** In the open world, the ground from (x0, z0) to (x1, z1) is not too steep to walk (up or down). */
  private climbable(x0: number, z0: number, x1: number, z1: number): boolean {
    const roam = this.world.roam;
    if (!roam) return true;
    const rise = Math.abs(this.world.ground(x1, z1) - this.world.ground(x0, z0));
    return rise <= Math.hypot(x1 - x0, z1 - z0) * roam.maxClimb + 1e-6;
  }

  /** A flying creature may go over water, but not out of bounds or into the tree. */
  private flyable(x: number, z: number): boolean {
    if (!this.inBounds(x, z)) return false;
    return Math.hypot(x - this.world.tree.x, z - this.world.tree.z) >= TREE_KEEP_OUT;
  }

  private walkable(x: number, z: number): boolean {
    if (!this.inBounds(x, z)) return false;
    if (Math.hypot(x - this.world.tree.x, z - this.world.tree.z) < TREE_KEEP_OUT) return false;
    return this.world.ponds.every((p) => Math.hypot(x - p.x, z - p.z) >= p.radius + POND_KEEP_OUT);
  }

  /** Walkable, and its body can get there from here (the walk space: no wall, room for it). */
  private reachable(x: number, z: number): boolean {
    const p = this.root.position;
    return this.walkable(x, z) && !!this.under.step(p.x, p.z, x, z);
  }

  /** Underground long enough: climb out where it can, else back toward where it came in (scrambling out there
   *  after MaxSeconds). */
  private pickOut(): THREE.Vector2 {
    const u = this.under;
    const p = this.root.position;
    const c = u.climbSpot(p.x, p.z);
    if (c) {
      this.climbTo = c;
      return new THREE.Vector2(c.x, c.z);
    }
    const e = u.entry;
    if (e && u.time > u.space!.t.MaxSeconds) {
      this.climbTo = { x: e.x, y: this.world.ground(e.x, e.z), z: e.z, under: false, blocked: false };
      return new THREE.Vector2(e.x, e.z);
    }
    return e ? this.pickToward(e) : this.pickWander();
  }

  private pickWander(): THREE.Vector2 {
    const cur = new THREE.Vector2(this.root.position.x, this.root.position.z);
    // Curious about holes and cave mouths near it (connected underground phase 3).
    const U = this.world.under;
    if (U && !this.under.under && this.rng.next() < U.t.EnterChance) {
      const o = this.under.openingNear(cur.x, cur.y, () => this.rng.next());
      if (o) return this.pickToward(o);
    }
    const lure = this.world.lure?.(cur.x, cur.y);
    const goal = lure ?? this.home;
    const toHome = new THREE.Vector2(goal.x - cur.x, goal.z - cur.y);
    const far = lure ? toHome.length() > LURE_STOP_DISTANCE : toHome.length() > this.t.HareWanderRadius * UE_TO_M;
    const hop = this.t.HareHopDistance * UE_TO_M;
    for (let i = 0; i < WANDER_ATTEMPTS; i++) {
      const angle = far ? Math.atan2(toHome.y, toHome.x) + this.rng.range(-1, 1) : this.rng.range(-Math.PI, Math.PI);
      const c = new THREE.Vector2(cur.x + Math.cos(angle) * hop, cur.y + Math.sin(angle) * hop);
      if (this.reachable(c.x, c.y)) return c;
    }
    return cur;
  }

  private pickFlee(): THREE.Vector2 {
    const cur = new THREE.Vector2(this.root.position.x, this.root.position.z);
    const base = Math.atan2(cur.y - this.world.tree.z, cur.x - this.world.tree.x);
    const hop = this.t.HareHopDistance * UE_TO_M * FLEE_HOP_SCALE;
    for (const off of FLEE_FAN) {
      const c = new THREE.Vector2(cur.x + Math.cos(base + off) * hop, cur.y + Math.sin(base + off) * hop);
      if (this.reachable(c.x, c.y)) return c;
    }
    return cur;
  }

  /** What to do now: a fight (or resting from one), else an order, else fruit it can reach, else drinking. */
  private currentTask(it: Interactable, x: number, z: number): CreatureTask | null {
    const fight = this.world.combat?.task(it, x, z);
    if (fight) return fight;
    const lure = this.world.abilities?.lureFor(it, x, z);
    if (lure) return { x: lure.x, z: lure.z, reach: 0.01, act: () => false };
    const order = this.world.orders?.task(it, x, z);
    if (order) return order;
    const food = this.world.food?.task(it, x, z);
    if (food) return food;
    const d = this.world.drink;
    const g = d?.goal(it, x, z);
    return d && g ? { x: g.x, z: g.z, reach: d.reach, act: (dt) => d.sip(it, dt) } : null;
  }

  /** One hop (or less) toward a task spot. */
  private pickToward(goal: { x: number; z: number }): THREE.Vector2 {
    const cur = new THREE.Vector2(this.root.position.x, this.root.position.z);
    const to = new THREE.Vector2(goal.x - cur.x, goal.z - cur.y);
    const dist = to.length();
    const hop = this.t.HareHopDistance * UE_TO_M;
    if (dist <= hop && this.reachable(goal.x, goal.z)) return new THREE.Vector2(goal.x, goal.z);
    const step = Math.min(hop, dist);
    for (let i = 0; i < WANDER_ATTEMPTS; i++) {
      const angle = Math.atan2(to.y, to.x) + (i === 0 ? 0 : this.rng.range(-1, 1));
      const c = new THREE.Vector2(cur.x + Math.cos(angle) * step, cur.y + Math.sin(angle) * step);
      if (this.reachable(c.x, c.y)) return c;
    }
    return cur;
  }

  private pickShelter(): THREE.Vector2 {
    const cur = new THREE.Vector2(this.root.position.x, this.root.position.z);
    const to = new THREE.Vector2(this.world.tree.x - cur.x, this.world.tree.z - cur.y);
    const dist = to.length();
    const step = Math.min(this.t.HareHopDistance * UE_TO_M, dist - SHELTER_DISTANCE);
    if (step <= 0.01) return cur;
    const c = cur.clone().add(to.normalize().multiplyScalar(step));
    return this.reachable(c.x, c.y) ? c : cur;
  }

  /** Starts a hop to target through the walk space; false when its body can't get there. */
  private startHop(target: THREE.Vector2, seconds: number): boolean {
    const p = this.root.position;
    const forced = this.climbTo;
    this.climbTo = null;
    const s = forced ?? this.under.step(p.x, p.z, target.x, target.y);
    if (!s) return false;
    this.hopFromY = this.under.under ? this.under.y : NaN;
    this.under.apply(s, p.x, p.z);
    this.hopToY = s.under ? s.y : NaN;
    this.hopFrom.set(p.x, p.z);
    this.hopTo.set(s.x, s.z);
    this.hopDuration = Math.max(seconds, 0.05);
    this.timer = 0;
    this.state = 'hop';
    const d = this.hopTo.clone().sub(this.hopFrom);
    if (d.lengthSq() > 1e-8) this.heading = Math.atan2(d.y, d.x);
    return true;
  }

  private tickHare(dt: number): void {
    const it = this.interactable!;
    if (this.state === 'dead') return;
    if (this.state === 'rest') {
      if (this.acting) {
        const p = this.root.position;
        if (this.fleeHopsLeft <= 0 && this.acting.act(dt, p.x, p.z)) return;
        this.acting = null;
        if (this.fleeHopsLeft <= 0) this.timer = TASK_HOP_PAUSE; // look for the next thing soon
      }
      this.timer -= dt;
      if (this.timer > 0) return;
      const cur = new THREE.Vector2(this.root.position.x, this.root.position.z);
      let target: THREE.Vector2;
      let seconds = this.t.HareHopSeconds / this.speed;
      this.toTask = false;
      const task = this.fleeHopsLeft > 0 ? null : this.currentTask(it, cur.x, cur.y);
      if (this.fleeHopsLeft > 0) {
        target = this.pickFlee();
        seconds *= FLEE_HOP_TIME;
      } else if (task) {
        if (Math.hypot(task.x - cur.x, task.z - cur.y) <= task.reach) {
          this.acting = task;
          return;
        }
        target = this.pickToward(task);
        this.toTask = true;
      } else if (this.under.under && this.under.time > (this.world.under?.t.StaySeconds ?? Infinity)) target = this.pickOut();
      else if (it.isProtected()) target = this.pickShelter();
      else target = this.pickWander();
      // A climb out can be straight up (the opening right over it): that hop goes even though x, z stay.
      if (target.distanceTo(cur) < 0.01 && !this.climbTo) {
        this.fleeHopsLeft = 0;
        this.timer = this.rng.range(this.t.HareRestMin, this.t.HareRestMax);
        return;
      }
      if (!this.startHop(target, seconds)) this.timer = this.rng.range(this.t.HareRestMin, this.t.HareRestMax);
      return;
    }
    this.timer += dt;
    const k = Math.min(Math.max(this.timer / this.hopDuration, 0), 1);
    const x = this.hopFrom.x + (this.hopTo.x - this.hopFrom.x) * k;
    const z = this.hopFrom.y + (this.hopTo.y - this.hopFrom.y) * k;
    // Underground (either end): straight between the two feet heights; else over the ground as before.
    const fy = this.hopFromY;
    const ty = this.hopToY;
    const base = Number.isNaN(fy) && Number.isNaN(ty) ? this.world.ground(x, z) : (Number.isNaN(fy) ? this.world.ground(this.hopFrom.x, this.hopFrom.y) : fy) * (1 - k) + (Number.isNaN(ty) ? this.world.ground(this.hopTo.x, this.hopTo.y) : ty) * k;
    this.root.position.set(x, base + this.t.HareHopHeight * UE_TO_M * Math.sin(Math.PI * k), z);
    this.applyTransform();
    if (k >= 1) {
      this.state = 'rest';
      if (this.fleeHopsLeft > 0) {
        this.fleeHopsLeft--;
        this.timer = CHAINED_HOP_PAUSE;
      } else if (this.toTask) this.timer = TASK_HOP_PAUSE;
      else {
        this.timer = it.isProtected() ? CHAINED_HOP_PAUSE : this.rng.range(this.t.HareRestMin, this.t.HareRestMax);
      }
    }
  }

  private tickMoth(dt: number): void {
    const it = this.interactable!;
    const shelter = it.isProtected();
    const pos = this.root.position;
    const goal = shelter ? null : this.currentTask(it, pos.x, pos.z);
    const lure = shelter || goal ? null : this.world.lure?.(pos.x, pos.z);
    let centre: THREE.Vector3;
    if (shelter) centre = this.world.tree.clone().add(new THREE.Vector3(0, MOTH_SHELTER_HEIGHT, 0));
    else if (goal) centre = new THREE.Vector3(goal.x, this.world.ground(goal.x, goal.z) + MOTH_DRINK_HEIGHT, goal.z);
    else centre = (lure ?? this.home).clone();
    // Connected underground phase 3: now and then it visits a cave mouth near home and hovers down inside.
    if (!shelter && !goal && !lure) this.under.tickVisit(dt, this.home, this.home.y - this.world.ground(this.home.x, this.home.z), () => this.rng.next());
    const visit = !shelter && !goal && !lure ? this.under.visit : null;
    if (visit) centre = visit.spot.clone();
    centre.y += this.world.abilities?.lift(it) ?? 0; // Soar
    this.orbitAngle += this.t.MothOrbitSpeed * this.speed * dt;
    this.flapTime += dt;
    const r = visit ? visit.orbit : this.t.MothOrbitRadius * UE_TO_M * (goal ? MOTH_DRINK_ORBIT : 1);
    if (goal && Math.hypot(pos.x - centre.x, pos.z - centre.z) <= r + Math.min(goal.reach, r + 1)) goal.act(dt, pos.x, pos.z);
    const desired = new THREE.Vector3(
      centre.x + Math.cos(this.orbitAngle) * r,
      centre.y + this.t.MothBobHeight * UE_TO_M * Math.sin(this.orbitAngle * MOTH_BOB_FREQ),
      centre.z + Math.sin(this.orbitAngle) * r,
    );
    const cur = this.root.position;
    const next = cur.clone().lerp(desired, smoothingAlpha(dt, MOTH_FOLLOW));
    // Never into the dirt: the whole step, else only up / down, else only sideways (into and out of a mouth).
    if (!this.under.air(next)) {
      const up = new THREE.Vector3(cur.x, next.y, cur.z);
      const side = new THREE.Vector3(next.x, cur.y, next.z);
      if (this.under.air(up)) next.copy(up);
      else if (this.under.air(side)) next.copy(side);
      else next.copy(cur);
    }
    const vx = next.x - cur.x;
    const vz = next.z - cur.z;
    if (vx * vx + vz * vz > 1e-8) this.heading = Math.atan2(vz, vx);
    cur.copy(next);
    this.applyTransform();
    const flap = this.t.MothWingFlapDegrees * DEG * Math.sin(2 * Math.PI * this.t.MothWingFlapHz * this.flapTime);
    const left = this.slotMeshes[SLOT.wingLeft];
    const right = this.slotMeshes[SLOT.wingRight];
    if (left) left.rotation.x = flap;
    if (right) right.rotation.x = -flap;
  }

  /** Step 6b: one update moved by the player (continuous; a hare bobs in hops, a moth hovers). */
  private tickDriven(dt: number, d: DriveInput): void {
    const p = this.root.position;
    if (!this.driven) {
      // Taken over: drop whatever the AI was doing (it resumes from scratch on release).
      this.driven = true;
      this.state = 'rest';
      this.acting = null;
      this.toTask = false;
      this.hopPhase = 0;
    }
    const strength = Math.min(Math.hypot(d.x, d.z), 1);
    const moving = strength > 1e-3;
    if (moving) {
      this.heading = Math.atan2(d.z, d.x);
      const step = (d.speed * this.speed * dt) / Math.max(Math.hypot(d.x, d.z), 1);
      const ok = (x: number, z: number) => (this.isMoth ? this.flyable(x, z) : this.walkable(x, z) && this.climbable(p.x, p.z, x, z));
      const nx = p.x + d.x * step;
      const nz = p.z + d.z * step;
      // Through the walk space (phase 3): down openings it fits, along the dug spaces, a flyer with its hover on top.
      const hover = this.isMoth ? d.hover : 0;
      const go = (x: number, z: number): boolean => {
        if (!ok(x, z)) return false;
        const s = this.under.step(p.x, p.z, x, z, hover);
        if (!s) return false;
        this.under.apply(s, p.x, p.z);
        p.x = s.x;
        p.z = s.z;
        return true;
      };
      // Slide along whatever is in the way (the shore, the trunk, the clearing's edge, a tunnel wall).
      if (!go(nx, nz) && !go(nx, p.z) && !go(p.x, nz)) {
        // Pushing against a wall under an opening: it climbs out.
        const c = this.under.climbSpot(p.x, p.z, hover);
        if (c) {
          this.under.apply(c, p.x, p.z);
          p.x = c.x;
          p.z = c.z;
        }
      }
    }
    const g = this.under.feet(p.x, p.z, this.world.ground(p.x, p.z));
    if (this.isMoth) {
      this.flapTime += dt;
      const bob = this.t.MothBobHeight * UE_TO_M * Math.sin(this.flapTime * MOTH_BOB_FREQ);
      const lift = this.interactable ? (this.world.abilities?.lift(this.interactable) ?? 0) : 0;
      p.y += (g + d.hover + lift + bob - p.y) * smoothingAlpha(dt, MOTH_FOLLOW);
      const flap = this.t.MothWingFlapDegrees * DEG * Math.sin(2 * Math.PI * this.t.MothWingFlapHz * this.flapTime);
      const left = this.slotMeshes[SLOT.wingLeft];
      const right = this.slotMeshes[SLOT.wingRight];
      if (left) left.rotation.x = flap;
      if (right) right.rotation.x = -flap;
    } else {
      // Hops keep going while it moves; when it stops, the current hop lands.
      if (moving || this.hopPhase > 0) this.hopPhase += dt * d.hopHz * Math.max(strength, 0.5);
      if (this.hopPhase >= 1) this.hopPhase = moving ? this.hopPhase % 1 : 0;
      p.y = g + this.t.HareHopHeight * UE_TO_M * Math.sin(Math.PI * this.hopPhase);
    }
    this.applyTransform();
  }

  /** Step 6c: knocked back by (dx, dz) metres (Kick). A hare is thrown in a quick hop; a moth or a
   *  creature the player drives just slides. Nothing happens if the spot is blocked. */
  shove(dx: number, dz: number): void {
    if (this.state === 'dead') return;
    const p = this.root.position;
    const tx = p.x + dx;
    const tz = p.z + dz;
    const ok = this.isMoth ? this.flyable(tx, tz) : this.walkable(tx, tz);
    if (!ok) return;
    if (this.isMoth || this.driven) {
      const s = this.under.step(p.x, p.z, tx, tz); // never knocked into the dirt
      if (!s) return;
      this.under.apply(s, p.x, p.z);
      p.x = tx;
      p.z = tz;
      this.applyTransform();
      return;
    }
    this.acting = null;
    this.fleeHopsLeft = 0;
    this.startHop(new THREE.Vector2(tx, tz), this.t.HareHopSeconds * SHOVE_HOP_TIME);
  }

  /** Grab: carried with its root at `p` (its AI stops, it hangs and sways), or dropped (null): it falls to the ground
   *  where it is and its AI carries on after a moment. */
  setCarried(p: THREE.Vector3 | null): void {
    if (p) {
      if (!this.carried) {
        this.carried = new THREE.Vector3();
        this.state = 'rest';
        this.acting = null;
        this.toTask = false;
        this.fleeHopsLeft = 0;
        this.hopPhase = 0;
      }
      this.carried.copy(p);
      return;
    }
    if (!this.carried) return;
    this.carried = null;
    const q = this.root.position;
    if (!this.isMoth) {
      this.under.reset();
      q.y = this.under.feet(q.x, q.z, this.world.ground(q.x, q.z));
    }
    if (this.state !== 'dead') {
      this.state = 'rest';
      this.timer = TASK_HOP_PAUSE;
      this.applyTransform();
    }
  }

  get isCarried(): boolean {
    return this.carried !== null;
  }

  /** Hangs where the limb holds it (never below the ground: then it is dragged along it), swaying a little. */
  private tickCarried(dt: number): void {
    const p = this.root.position;
    p.copy(this.carried!);
    const g = this.world.ground(p.x, p.z);
    if (p.y < g) p.y = g;
    this.swayTime += dt;
    this.root.rotation.set(Math.sin(this.swayTime * CARRY_SWAY_HZ * Math.PI * 2) * CARRY_SWAY, -this.heading, Math.cos(this.swayTime * CARRY_SWAY_HZ * Math.PI * 1.3) * CARRY_SWAY * 0.7);
    this.root.updateMatrixWorld(true);
  }

  /** Back to its own AI after possession: rests a moment, then carries on (or flees if it was hurt). */
  private release(): void {
    this.driven = false;
    this.hopPhase = 0;
    this.state = 'rest';
    this.timer = TASK_HOP_PAUSE;
    if (!this.isMoth) {
      const p = this.root.position;
      p.y = this.under.feet(p.x, p.z, this.world.ground(p.x, p.z));
      this.applyTransform();
    }
  }

  /** Plays a body motion (ability, hit) toward world direction (dx, dz); (0, 0) = where it faces. */
  playMotion(def: MotionDef, dx = 0, dz = 0): void {
    if (Math.hypot(dx, dz) < 1e-6) {
      dx = Math.cos(this.heading);
      dz = Math.sin(this.heading);
    }
    this.motion.play(def, dx, dz);
  }

  override update(worldDt: number, worldTime: number, realDt: number, realTime: number): void {
    super.update(worldDt, worldTime, realDt, realTime);
    this.advance(worldDt);
    this.applyPose(worldDt);
  }

  /** The motion's pose on the body mesh (the root keeps the real position). */
  private applyPose(worldDt: number): void {
    // Only a living body moves (the prop stops resetting the scale once it is remains).
    const pose = this.interactable?.isCreatureForm() && !this.interactable.isConsumed() ? this.motion.update(worldDt) : null;
    const v = this.visual;
    if (!pose) {
      v.position.set(0, 0, 0);
      v.quaternion.identity();
      return;
    }
    // World direction into the root's frame (the root only turns around the vertical).
    const local = POSE_DIR.set(pose.dirX, 0, pose.dirZ).applyAxisAngle(UP, -this.root.rotation.y);
    v.position.set(local.x * pose.forward, pose.up, local.z * pose.forward);
    POSE_SIDE.set(local.z, 0, -local.x); // up × dir: turning about it tips the nose down
    v.quaternion.setFromAxisAngle(UP, pose.yaw);
    v.quaternion.multiply(POSE_Q.setFromAxisAngle(POSE_SIDE, pose.pitch));
    v.quaternion.multiply(POSE_Q.setFromAxisAngle(local, pose.roll));
    v.scale.multiplyScalar(pose.scale);
    v.scale.x *= pose.stretch;
    v.scale.z *= pose.stretch;
    v.scale.y /= pose.stretch;
  }

  private advance(worldDt: number): void {
    if (this.state === 'dead' || this.interactable?.isConsumed()) return;
    const it = this.interactable;
    // Away on an adventure (Step 6), seen through its eyes (6b), burrowed (6c).
    this.visual.visible = !it?.away && !this.bodyHidden && !(it && this.world.abilities?.hidden(it));
    if (this.carried) {
      this.tickCarried(worldDt);
      return;
    }
    if (it && this.world.abilities?.busy(it)) return; // underground: it waits
    if (this.interactable && this.world.aura) this.world.aura(this.interactable, this.root.position.x, this.root.position.z, worldDt);
    if (this.interactable && paralysis.isStunned(this.interactable)) return; // Wild Boughs: frozen
    this.under.tick(worldDt);
    // A body restored (or placed) below the surface before the walk space existed: pick it up now.
    if (!this.under.under && !this.isMoth && this.world.under && this.state !== 'hop') {
      const p = this.root.position;
      if (p.y < this.world.ground(p.x, p.z) - SYNC_DEPTH) this.under.sync(p.x, p.y, p.z);
    }
    const drive = this.interactable ? (this.world.drive?.(this.interactable) ?? null) : null;
    if (drive) {
      this.tickDriven(worldDt, drive);
      return;
    }
    if (this.interactable && this.world.held?.(this.interactable)) {
      this.fleeHopsLeft = 0;
      return; // a beaten boss waits (unless someone drives it) for the tree's choice
    }
    if (this.driven) this.release();
    if (this.isMoth) this.tickMoth(worldDt);
    else this.tickHare(worldDt);
  }
}
