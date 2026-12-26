// Creatures underground (connected underground phase 3, user 2026-12-07: "anything underground and above is
// connected ... go in the tunnels and stuff if its big enough or your small enough"; all bodies: possessed,
// wild animals, monsters). One per Creature (world/creature.ts), over the walk space (game/underground/walkSpace.ts):
//  - its body is a capsule from its model: radius RadiusShare × half its narrower footprint side, height
//    HeightShare × its model height (measured once per size);
//  - walking (driven, or a wild hop) goes through WalkSpace.step: over an opening it fits it drops in, then it
//    walks the dug spaces it fits; a big body does not fit a root tunnel and walks over the hole;
//  - flying bodies (driven) use the same space with their hover height added to the body;
//  - a wild walker is curious about openings near it (EnterChance), stays StaySeconds, then heads out: climbing out
//    under an opening, else toward where it came in; after MaxSeconds it scrambles out there (QUIRK).
//  - wild flyers sometimes visit a cave mouth near home and hover down inside it (VisitChance).
// Numbers: growthTuning.json CreatureUnder.
import * as THREE from 'three';
import type { CreatureUnderTuning } from '../data/growthTypes';
import type { WalkStep } from '../game/underground/walkSpace';

/** The walk space as creatures use it (WalkSpace in the game). */
export interface CreatureWalk {
  ground(x: number, z: number): number;
  opening(x: number, z: number): boolean;
  air(x: number, y: number, z: number): boolean;
  isUnder(x: number, y: number, z: number): boolean;
  fits(x: number, feetY: number, z: number, radius: number, height: number): boolean;
  floor(x: number, z: number, fromY: number): { y: number; under: boolean; solid: boolean };
  step(feet: THREE.Vector3, x: number, z: number, radius: number, height: number): WalkStep;
  climbOut(feet: THREE.Vector3, radius: number, height: number): WalkStep | null;
}

/** What CreatureWorld.under hands the creatures. */
export interface UnderWorld {
  readonly t: CreatureUnderTuning;
  readonly walk: CreatureWalk;
  /** Cave mouths (x, z, radius). */
  mouths(): { x: number; z: number; r: number }[];
}

const OPENING_GRID = 0.5; // m between the points searched for an opening

export class CreatureUnder {
  /** Down in the dug spaces. */
  under = false;
  /** Feet height while under (NaN on the surface). */
  y = NaN;
  /** World s under the ground so far. */
  time = 0;
  /** Where it went in (x, z on the surface), for heading back out. */
  entry: { x: number; z: number } | null = null;
  /** Wild flyer: the cave spot it is visiting and until when (world s left). */
  visit: { spot: THREE.Vector3; left: number; orbit: number } | null = null;
  private visitCheck = 0;
  private size: { r: number; h: number; scale: number } | null = null;
  private readonly feetV = new THREE.Vector3();
  private readonly box = new THREE.Box3();

  constructor(
    private readonly root: THREE.Object3D,
    private readonly world: () => UnderWorld | undefined,
  ) {}

  get space(): UnderWorld | undefined {
    return this.world();
  }

  /** Its body (m): radius and height, from the model (measured again when its scale changes). */
  body(): { r: number; h: number } {
    const w = this.world();
    const s = this.root.scale.x;
    if (this.size && this.size.scale === s) return this.size;
    const rot = this.root.rotation.y;
    this.root.rotation.y = 0;
    this.root.updateMatrixWorld(true);
    this.box.setFromObject(this.root);
    this.root.rotation.y = rot;
    this.root.updateMatrixWorld(true);
    const sz = this.box.getSize(new THREE.Vector3());
    const rs = w?.t.RadiusShare ?? 1;
    const hs = w?.t.HeightShare ?? 1;
    this.size = { r: Math.max(0.03, (Math.min(sz.x, sz.z) / 2) * rs), h: Math.max(0.1, sz.y * hs), scale: s };
    return this.size;
  }

  /** Feet height at (_x, _z): under → its dug floor, else `ground` (the ground there). */
  feet(_x: number, _z: number, ground: number): number {
    return this.under ? this.y : ground;
  }

  /** Back on the surface (respawned, moved home). */
  reset(): void {
    this.under = false;
    this.y = NaN;
    this.time = 0;
    this.entry = null;
    this.visit = null;
  }

  /** Re-reads where it is (a restored save, a teleport): under if its feet are below the surface. */
  sync(x: number, y: number, z: number): void {
    const w = this.world()?.walk;
    this.under = !!w && w.isUnder(x, y, z);
    this.y = this.under ? y : NaN;
    if (!this.under) this.time = 0;
  }

  /** World time passes (counts the time under). */
  tick(dt: number): void {
    this.time = this.under ? this.time + dt : 0;
  }

  /** A move from (x0, z0) to (x, z) with `extra` m more of body on top (a flyer's hover): where it ends up, or null
   *  when it is refused. No walk space: the ground, as before. */
  step(x0: number, z0: number, x: number, z: number, extra = 0): { x: number; y: number; z: number; under: boolean } | null {
    const w = this.world()?.walk;
    if (!w) return { x, y: NaN, z, under: false };
    const b = this.body();
    const feet = this.feetV.set(x0, this.under ? this.y : w.ground(x0, z0), z0);
    const s = w.step(feet, x, z, b.r, b.h + extra);
    if (s.blocked) return null;
    return s;
  }

  /** Takes a step's result. */
  apply(s: { x: number; y: number; z: number; under: boolean }, x0: number, z0: number): void {
    if (s.under && !this.under) this.entry = { x: x0, z: z0 };
    this.under = s.under;
    this.y = s.under ? s.y : NaN;
    if (!s.under) {
      this.entry = null;
      this.time = 0;
    }
  }

  /** Where it can climb out from here (onto an opening's rim), or null. */
  climbSpot(x: number, z: number, extra = 0): WalkStep | null {
    const w = this.world()?.walk;
    if (!w || !this.under) return null;
    const b = this.body();
    return w.climbOut(this.feetV.set(x, this.y, z), b.r, b.h + extra);
  }

  /** An opening within SeekRadius it would fit down (its centre on the ground), or null. */
  openingNear(x: number, z: number, rand: () => number): { x: number; z: number } | null {
    const u = this.world();
    if (!u) return null;
    const R = u.t.SeekRadius;
    const b = this.body();
    const found: { x: number; z: number }[] = [];
    for (const m of u.mouths()) if (Math.hypot(m.x - x, m.z - z) <= R + m.r && m.r > b.r) found.push({ x: m.x, z: m.z });
    for (let dx = -R; dx <= R; dx += OPENING_GRID)
      for (let dz = -R; dz <= R; dz += OPENING_GRID) {
        const px = x + dx;
        const pz = z + dz;
        if (dx * dx + dz * dz > R * R || !u.walk.opening(px, pz)) continue;
        const f = u.walk.floor(px, pz, u.walk.ground(px, pz));
        if (f.under && !f.solid && u.walk.fits(px, f.y, pz, b.r, b.h)) found.push({ x: px, z: pz });
      }
    return found.length ? found[Math.floor(rand() * found.length) % found.length] : null;
  }

  /** Wild flyer: counts down the visit, and maybe starts one at a cave mouth within SeekRadius of home. */
  tickVisit(dt: number, home: THREE.Vector3, hover: number, rand: () => number): void {
    const u = this.world();
    if (!u) return;
    if (this.visit) {
      this.visit.left -= dt;
      if (this.visit.left <= 0) this.visit = null;
      return;
    }
    this.visitCheck += dt;
    if (this.visitCheck < u.t.VisitCheckSeconds) return;
    this.visitCheck = 0;
    if (rand() >= u.t.VisitChance) return;
    // Only mouths its body fits down (a boss-sized flyer does not visit a small cave).
    const b = this.body();
    const mouths = u.mouths().filter((m) => m.r > b.r && Math.hypot(m.x - home.x, m.z - home.z) <= u.t.SeekRadius + m.r);
    if (!mouths.length) return;
    const m = mouths[Math.floor(rand() * mouths.length) % mouths.length];
    // Straight down the mouth: halfway between the cave floor and the ground, at least `hover` over the floor;
    // the cave has to be tall enough for its body there.
    const g = u.walk.ground(m.x, m.z);
    const f = u.walk.floor(m.x, m.z, g);
    if (!f.under || f.solid) return;
    const y = Math.max(f.y + hover, (f.y + g) / 2);
    if (!u.walk.fits(m.x, y, m.z, b.r, b.h)) return;
    this.visit = { spot: new THREE.Vector3(m.x, y, m.z), left: u.t.VisitSeconds, orbit: Math.min(u.t.VisitOrbit, m.r * 0.6) };
  }

  /** Is the point open (sky or dug space)? True without a walk space. */
  air(p: THREE.Vector3): boolean {
    const w = this.world()?.walk;
    return !w || w.air(p.x, p.y, p.z);
  }
}
