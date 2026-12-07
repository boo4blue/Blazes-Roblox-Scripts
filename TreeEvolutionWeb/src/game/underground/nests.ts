// Bug nests (underground system phase 3, user 2026-12-06: "bugs … have their own dig out bases with a exit to go to
// the surface like ants with a ant hill … thats where they spawn and gather … i can destroy their bases by digging
// out enough of it and killing all of them then they dont spawn there anymore"). Picked: tunnels + slow digging;
// dig + kill all (queen too), stays dead; new nests start elsewhere after N in-game days.
// - One nest of each kind at the start: an ant nest (halls + an exit shaft up to an anthill on the surface; its
//   chamber is open to the sky), a beetle burrow (one big hall + the matriarch's hall + a dead-end run) and a grub
//   warren (small cells round a centre). Each is a dirt chamber (dirtVolume.ts) placed DistanceMin..Max m from the
//   trunk at its kind's depth, clear of rocks / dead roots, other chambers (Spacing) and the root area edge. Hall 0
//   is the main hall, hall 1 the queen's.
// - Bugs only come from nests (free-roaming grubs / beetles are gone): the queen and up to <Kind>Members bugs; one
//   more every SpawnSeconds while the queen lives. As the nests' SoilBrain they idle in their halls, go for roots
//   within SenseRootRadius of themselves or HuntRadius of their nest, and move through open space (chamber air,
//   root tunnels) or dig slowly (bugTravel.ts). The queen stays home and only bites roots that reach her.
// - Destroyed when ClearDigM3 m³ of its dirt is dug out, the queen is dead and every bug is dead: it never breeds
//   again (saved; its dug-out chamber stays as an empty cave). RegrowDays in-game days later a new nest of that
//   kind starts somewhere else.
// Saved: nest records (chambers are saved by the dirt volume). Bugs are not saved: a live nest is refilled on load
// (QUIRK: bugs of a nest whose queen died are not saved, so after a reload that nest is empty — still has to be dug).
// Numbers: growthTuning.json Nests.
import * as THREE from 'three';
import type { NestTuning, SoilCreatureTuning } from '../../data/growthTypes';
import type { Limb } from '../growth/limb';
import type { LimbNetwork } from '../growth/limbNetwork';
import { SeededRandom } from '../../world/random';
import type { SoilBrain, SoilCreature, SoilCreatureKind, SoilCreatures } from '../../world/underground/soilCreatures';
import type { UndergroundField } from '../../world/underground/undergroundField';
import { bugStep, type BugWorld } from './bugTravel';
import type { Chamber, ChamberSpec, DirtVolume } from './dirtVolume';

export type NestKind = SoilCreatureKind;
export const NEST_KINDS: NestKind[] = ['ant', 'beetle', 'grub'];
export const NEST_NAME: Record<NestKind, string> = { ant: 'Ant Nest', beetle: 'Beetle Burrow', grub: 'Grub Warren' };
const BUG_NAME: Record<NestKind, string> = { ant: 'Ant', beetle: 'Beetle', grub: 'Grub' };
const QUEEN_NAME: Record<NestKind, string> = { ant: 'Ant Queen', beetle: 'Beetle Matriarch', grub: 'Grub Mother' };

const PLACE_ATTEMPTS = 120;
const PREY_SECONDS = 0.5; // how often a nest looks for roots near it
const NEAR_NEST = 4; // m from the main hall that still counts as "at" a nest (HUD line)
const FLOOR_CLEARANCE = 2.4; // m from bedrock up to the main hall (every layout's halls end above it)
const MIN_COVER = 2.2; // m of soil over the main hall at least

export interface Nest {
  id: number;
  kind: NestKind;
  chamber: Chamber;
  /** Where its exit shaft meets the surface (ant nest), else null. */
  top: THREE.Vector3 | null;
  queenDead: boolean;
  cleared: boolean;
  /** World seconds until a new nest of this kind starts (cleared nests). */
  regrowIn: number;
  spawnIn: number;
  /** Root point the nest's bugs go for (refreshed every PREY_SECONDS). */
  prey: { point: THREE.Vector3; limb: Limb } | null;
  preyIn: number;
  /** Bumped when its state changes (view). */
  version: number;
}

export interface NestSave {
  next: number;
  gen: number;
  nests: { id: number; kind: NestKind; chamber: string; queenDead: boolean; cleared: boolean; regrowIn: number; top: number[] | null }[];
}

const v3 = (h: readonly number[]) => new THREE.Vector3(h[0], h[1], h[2]);

/** Halls, tubes and box of a nest of `kind` with its main hall at `c`. */
export function layoutNest(
  kind: NestKind,
  c: THREE.Vector3,
  angle: number,
  ground: (x: number, z: number) => number,
  t: NestTuning,
  id: number,
): { spec: ChamberSpec; top: THREE.Vector3 | null } {
  const dir = (a: number, d: number, dy: number): [number, number, number] => [c.x + Math.cos(a) * d, c.y + dy, c.z + Math.sin(a) * d];
  const C: [number, number, number] = [c.x, c.y, c.z];
  const halls: [number, number, number, number][] = [];
  const tubes: [number, number, number, number, number, number, number][] = [];
  const tube = (a: [number, number, number], b: [number, number, number], r: number) => tubes.push([...a, ...b, r]);
  let top: THREE.Vector3 | null = null;
  if (kind === 'ant') {
    const q = dir(angle, 2.6, -1);
    const s1 = dir(angle + 2.1, 2.4, 0.3);
    const s2 = dir(angle - 2.1, 2.4, 0.3);
    halls.push([...C, 1.5], [...q, 1.1], [...s1, 0.9], [...s2, 0.9]);
    tube(C, q, 0.5);
    tube(C, s1, 0.45);
    tube(C, s2, 0.45);
    const tx = c.x + Math.cos(angle + Math.PI) * 1.2;
    const tz = c.z + Math.sin(angle + Math.PI) * 1.2;
    top = new THREE.Vector3(tx, ground(tx, tz), tz);
    tube(C, [tx, top.y + 0.6, tz], 0.42);
  } else if (kind === 'beetle') {
    const q = dir(angle, 3, -0.4);
    const run = dir(angle + 2.4, 3.5, 0.6);
    halls.push([...C, 2], [...q, 1.2]);
    tube(C, q, 0.7);
    tube(C, run, 0.6);
  } else {
    const q = dir(angle, 1.9, -0.3);
    halls.push([...C, 0.9], [...q, 0.85]);
    tube(C, q, 0.4);
    for (let k = 0; k < 4; k++) {
      const cell = dir(angle + Math.PI / 2 + k * 0.95, 2.2, ((k % 2) - 0.5) * 0.5);
      halls.push([...cell, 0.7]);
      tube(C, cell, 0.4);
    }
  }
  const lo = new THREE.Vector3(Infinity, Infinity, Infinity);
  const hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  const grow = (x: number, y: number, z: number, r: number) => {
    lo.min(new THREE.Vector3(x - r, y - r, z - r));
    hi.max(new THREE.Vector3(x + r, y + r, z + r));
  };
  for (const h of halls) grow(h[0], h[1], h[2], h[3] + t.Margin);
  for (const tb of tubes) {
    grow(tb[0], tb[1], tb[2], tb[6] + t.Margin);
    grow(tb[3], tb[4], tb[5], tb[6] + t.Margin);
  }
  const spec: ChamberSpec = {
    id: `nest-${id}`,
    min: [lo.x, lo.y, lo.z],
    size: [hi.x - lo.x, hi.y - lo.y, hi.z - lo.z],
    halls,
    tubes,
    seed: (t.Seed + id * 977) >>> 0,
    openToSky: kind === 'ant',
  };
  return { spec, top };
}

export class NestSystem implements SoilBrain {
  readonly nests: Nest[] = [];
  /** Bumped when nests are added / removed or change state. */
  version = 0;
  private next = 1;
  private gen = 0;
  private initialized = false;
  private readonly rng: SeededRandom;
  private readonly world: BugWorld;

  constructor(
    private readonly t: NestTuning,
    private readonly sc: SoilCreatureTuning,
    private readonly field: UndergroundField,
    private readonly soil: SoilCreatures,
    private readonly dirt: DirtVolume,
    tunnels: BugWorld['tunnels'],
    private readonly ground: (x: number, z: number) => number,
    private readonly daySeconds: () => number,
    /** Toasts: a queen died, a nest was destroyed, a new nest started. */
    private readonly onEvent: (text: string) => void = () => {},
  ) {
    this.rng = new SeededRandom(t.Seed);
    this.world = { tunnels, dirt };
    soil.brain = this;
  }

  // ---------------------------------------------------------------- queries
  byId(id: number): Nest | undefined {
    return this.nests.find((n) => n.id === id);
  }

  members(n: Nest): SoilCreature[] {
    return this.soil.list.filter((c) => c.nest === n.id);
  }

  maxMembers(kind: NestKind): number {
    return kind === 'ant' ? this.t.AntMembers : kind === 'beetle' ? this.t.BeetleMembers : this.t.GrubMembers;
  }

  /** m³ of the nest's dirt dug out. */
  dugM3(n: Nest): number {
    return n.chamber.dug * n.chamber.t.CellSize ** 3;
  }

  /** The nest p is in (its chamber) or next to, if any. */
  nestAt(p: THREE.Vector3): Nest | null {
    for (const n of this.nests) if (n.chamber.contains(p) || this.mainHall(n).distanceTo(p) < NEAR_NEST) return n;
    return null;
  }

  /** One line for the HUD (explicit numbers). */
  describe(n: Nest): string {
    const name = NEST_NAME[n.kind];
    if (n.cleared) return `${name} · Destroyed · a new one starts in ${(Math.max(0, n.regrowIn) / this.daySeconds()).toFixed(1)} days`;
    const live = this.members(n).filter((c) => c.alive);
    const bugs = live.filter((c) => !c.queen).length;
    const queen = n.queenDead ? `${QUEEN_NAME[n.kind]} dead` : `${QUEEN_NAME[n.kind]} alive`;
    return `${name} · Dug ${this.dugM3(n).toFixed(1)}/${this.t.ClearDigM3} m³ · ${BUG_NAME[n.kind]}s ${bugs}/${this.maxMembers(n.kind)} · ${queen}`;
  }

  mainHall(n: Nest): THREE.Vector3 {
    return v3(n.chamber.spec.halls[0]);
  }

  queenHall(n: Nest): THREE.Vector3 {
    return v3(n.chamber.spec.halls[1] ?? n.chamber.spec.halls[0]);
  }

  // ---------------------------------------------------------------- placing
  /** Starts a nest of `kind` somewhere free. null if no spot was found. */
  place(kind: NestKind): Nest | null {
    const rng = new SeededRandom((this.t.Seed ^ Math.imul(this.gen + 1, 0x9e3779b1)) >>> 0);
    this.gen++;
    const o = this.field.origin;
    const ft = this.field.t;
    const depth = kind === 'ant' ? this.t.AntDepth : kind === 'beetle' ? this.t.BeetleDepth : this.t.GrubDepth;
    for (let a = 0; a < PLACE_ATTEMPTS; a++) {
      const ang = rng.range(-Math.PI, Math.PI);
      const dist = rng.range(this.t.DistanceMin, this.t.DistanceMax);
      const x = o.x + Math.cos(ang) * dist;
      const z = o.z + Math.sin(ang) * dist;
      // Deep enough under the ground, but the queen's hall floor stays above bedrock (roots stop there).
      const gy = this.ground(x, z);
      const c = new THREE.Vector3(x, Math.max(gy - depth, this.field.areaFloorY + FLOOR_CLEARANCE), z);
      if (gy - c.y < MIN_COVER) continue;
      const { spec, top } = layoutNest(kind, c, rng.range(-Math.PI, Math.PI), this.ground, this.t, this.next);
      if (!this.fits(spec, ft.RootAreaHalfExtent)) continue;
      const chamber = this.dirt.add(spec);
      const n: Nest = { id: this.next++, kind, chamber, top, queenDead: false, cleared: false, regrowIn: 0, spawnIn: this.t.SpawnSeconds, prey: null, preyIn: 0, version: 0 };
      this.nests.push(n);
      this.fill(n);
      this.version++;
      return n;
    }
    return null;
  }

  private fits(spec: ChamberSpec, half: number): boolean {
    const o = this.field.origin;
    const lo = v3(spec.min);
    const hi = lo.clone().add(v3(spec.size));
    if (lo.x < o.x - half || lo.z < o.z - half || hi.x > o.x + half || hi.z > o.z + half) return false;
    for (const h of spec.halls) {
      // Roots must be able to reach the floor of every hall.
      if (h[1] - h[3] < this.field.areaFloorY + 0.2) return false;
      if (Math.hypot(h[0] - o.x, h[2] - o.z) < h[3] + 3) return false; // not under the trunk
      const p = v3(h);
      for (const s of this.field.obstacleSpheres(p, h[3] + 0.6, [])) if (Math.hypot(s.x - h[0], s.y - h[1], s.z - h[2]) < s.r + h[3] + 0.4) return false;
    }
    const gap = this.t.Spacing;
    for (const ch of this.dirt.chambers.values()) {
      if (ch.spec.soil) continue; // plain soil (phase B) is dug into, not kept clear of
      const a = ch.origin;
      const b = a.clone().add(v3(ch.spec.size));
      if (lo.x < b.x + gap && hi.x > a.x - gap && lo.z < b.z + gap && hi.z > a.z - gap && lo.y < b.y + gap && hi.y > a.y - gap) return false;
    }
    return true;
  }

  /** A random spot on the floor of one of the nest's halls. */
  private spotIn(n: Nest, rng = this.rng): THREE.Vector3 {
    const halls = n.chamber.spec.halls;
    const h = halls[Math.floor(rng.range(0, halls.length)) % halls.length];
    const a = rng.range(-Math.PI, Math.PI);
    const r = h[3] * rng.range(0, 0.55);
    return new THREE.Vector3(h[0] + Math.cos(a) * r, h[1] - h[3] * 0.55, h[2] + Math.sin(a) * r);
  }

  private spawnBug(n: Nest): SoilCreature {
    const health = n.kind === 'ant' ? this.t.AntHealth : n.kind === 'beetle' ? this.sc.BeetleHealth : this.sc.GrubHealth;
    return this.soil.spawnAt(n.kind, this.spotIn(n), n.id, false, health, BUG_NAME[n.kind]);
  }

  /** Queen (if alive) and a full set of bugs. */
  private fill(n: Nest): void {
    if (n.cleared) return;
    if (!n.queenDead) {
      const q = this.queenHall(n);
      const r = n.chamber.spec.halls[1]?.[3] ?? 1;
      const health = (n.kind === 'ant' ? this.t.AntHealth : n.kind === 'beetle' ? this.sc.BeetleHealth : this.sc.GrubHealth) * this.t.QueenHealth;
      this.soil.spawnAt(n.kind, new THREE.Vector3(q.x, q.y - r * 0.55, q.z), n.id, true, health, QUEEN_NAME[n.kind]);
      const live = this.members(n).filter((c) => c.alive && !c.queen).length;
      for (let i = live; i < this.maxMembers(n.kind); i++) this.spawnBug(n);
    }
  }

  // ---------------------------------------------------------------- brain (SoilBrain)
  pickTarget(c: SoilCreature, network: LimbNetwork): { point: THREE.Vector3; limb: Limb } | null {
    if (c.queen) {
      const near = network.nearestRootPoint(c.pos, this.sc.BiteRange * 1.5);
      return near ? { point: near.point, limb: near.limb } : null;
    }
    const near = network.nearestRootPoint(c.pos, this.sc.SenseRootRadius);
    if (near) return { point: near.point, limb: near.limb };
    const n = c.nest !== null ? this.byId(c.nest) : undefined;
    return n?.prey ?? null;
  }

  wander(c: SoilCreature): { point: THREE.Vector3; seconds: number } {
    const n = c.nest !== null ? this.byId(c.nest) : undefined;
    const seconds = this.rng.range(this.t.WanderMin, this.t.WanderMax);
    if (!n) return { point: c.pos.clone(), seconds };
    if (c.queen) {
      const q = this.queenHall(n);
      const r = n.chamber.spec.halls[1]?.[3] ?? 1;
      const a = this.rng.range(-Math.PI, Math.PI);
      return { point: new THREE.Vector3(q.x + Math.cos(a) * r * 0.3, q.y - r * 0.55, q.z + Math.sin(a) * r * 0.3), seconds };
    }
    return { point: this.spotIn(n), seconds };
  }

  step(c: SoilCreature, to: THREE.Vector3, dt: number): void {
    bugStep(this.world, c.pos, to, this.speed(c), this.t.DigSpeed, dt);
  }

  biteScale(c: SoilCreature): number {
    return c.kind === 'ant' ? this.t.AntBite : 1;
  }

  speed(c: SoilCreature): number {
    const base = c.kind === 'ant' ? this.t.AntSpeed : c.kind === 'beetle' ? this.sc.BeetleSpeed : this.sc.GrubSpeed;
    return base * (c.queen ? this.t.QueenSpeed : 1);
  }

  // ---------------------------------------------------------------- update
  /** World time. */
  update(dt: number, network: LimbNetwork): void {
    if (!this.initialized) {
      this.initialized = true;
      if (this.nests.length === 0) for (const k of NEST_KINDS) this.place(k);
    }
    if (dt <= 0) return;
    for (const n of [...this.nests]) {
      if (n.cleared) {
        n.regrowIn -= dt;
        if (n.regrowIn <= 0) {
          if (this.place(n.kind)) {
            this.nests.splice(this.nests.indexOf(n), 1); // its dug-out chamber stays as an empty cave
            this.version++;
            this.onEvent(`A new ${NEST_NAME[n.kind]} has started somewhere under the forest`);
          } else n.regrowIn = this.t.SpawnSeconds; // no room now: try again later
        }
        continue;
      }
      const members = this.members(n);
      const live = members.filter((c) => c.alive);
      if (!n.queenDead && !live.some((c) => c.queen)) {
        n.queenDead = true;
        n.version++;
        this.version++;
        this.onEvent(`The ${QUEEN_NAME[n.kind]} is dead - the ${NEST_NAME[n.kind]} stops breeding`);
      }
      if (!n.queenDead) {
        const bugs = live.filter((c) => !c.queen).length;
        if (bugs < this.maxMembers(n.kind)) {
          n.spawnIn -= dt;
          if (n.spawnIn <= 0) {
            n.spawnIn = this.t.SpawnSeconds;
            this.spawnBug(n);
          }
        } else n.spawnIn = this.t.SpawnSeconds;
      }
      n.preyIn -= dt;
      if (n.preyIn <= 0) {
        n.preyIn = PREY_SECONDS;
        const near = network.nearestRootPoint(this.mainHall(n), this.t.HuntRadius);
        n.prey = near ? { point: near.point.clone(), limb: near.limb } : null;
      }
      if (n.queenDead && live.length === 0 && this.dugM3(n) >= this.t.ClearDigM3) {
        n.cleared = true;
        n.regrowIn = this.t.RegrowDays * this.daySeconds();
        n.version++;
        this.version++;
        this.onEvent(`${NEST_NAME[n.kind]} destroyed - no more ${BUG_NAME[n.kind].toLowerCase()}s come from it`);
      }
    }
  }

  // ---------------------------------------------------------------- save
  toSave(): NestSave {
    return {
      next: this.next,
      gen: this.gen,
      nests: this.nests.map((n) => ({
        id: n.id,
        kind: n.kind,
        chamber: n.chamber.id,
        queenDead: n.queenDead,
        cleared: n.cleared,
        regrowIn: Math.round(n.regrowIn),
        top: n.top ? [n.top.x, n.top.y, n.top.z].map((v) => Math.round(v * 1000) / 1000) : null,
      })),
    };
  }

  /** Call after the dirt volume is restored (the chambers come from there). */
  restore(s: NestSave | undefined): void {
    if (!s || !Array.isArray(s.nests)) return;
    this.initialized = true;
    for (const c of this.soil.list) if (c.nest !== null) c.alive = false;
    this.nests.length = 0;
    this.next = Math.max(1, s.next | 0);
    this.gen = Math.max(0, s.gen | 0);
    for (const r of s.nests) {
      const chamber = this.dirt.chambers.get(r.chamber);
      if (!chamber || !NEST_KINDS.includes(r.kind)) continue;
      const n: Nest = {
        id: r.id,
        kind: r.kind,
        chamber,
        top: r.top ? v3(r.top) : null,
        queenDead: !!r.queenDead,
        cleared: !!r.cleared,
        regrowIn: Number(r.regrowIn) || 0,
        spawnIn: this.t.SpawnSeconds,
        prey: null,
        preyIn: 0,
        version: 0,
      };
      this.nests.push(n);
      this.next = Math.max(this.next, n.id + 1);
      this.fill(n);
    }
    this.version++;
  }
}
