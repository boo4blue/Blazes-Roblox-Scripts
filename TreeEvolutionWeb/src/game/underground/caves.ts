// Natural caves (underground system phase 4, user 2026-12-06: "caves that connect the surface and the
// underground"). Count caves, each a dirt chamber (dirtVolume.ts, open to the sky and drawn from above too) with a
// round mouth on the ground DistanceMin..Max m from the trunk: a short shaft straight down (EntryDepth), a ramp
// sloping down at RampSlopeDeg to a big main hall HallDepth under the mouth, and a smaller side hall off it joined
// by a tunnel. Halls stay above bedrock (roots can reach every floor), clear of the trunk, rocks / dead roots /
// water pockets, ponds and props on the surface, other chambers (Spacing) and the root area edge. Roots dig into
// caves like any chamber; bugs and roots use their air as open space. The terrain gets a hole at each mouth
// (world/underground/caveView.ts sets it). The ramp heads away from the trunk. Placed on the first update, after the
// nests have placed theirs (caves are bigger and further out, so they fit round the nests), unless a save restored
// them. Saved: cave records (the chambers are saved by the dirt volume).
// Numbers: growthTuning.json Caves.
import * as THREE from 'three';
import type { CaveTuning } from '../../data/growthTypes';
import { SeededRandom } from '../../world/random';
import type { UndergroundField } from '../../world/underground/undergroundField';
import type { Chamber, ChamberSpec, DirtVolume } from './dirtVolume';

const PLACE_ATTEMPTS = 150;
const FLOOR_CLEARANCE = 0.4; // m of soil kept between a hall's floor and bedrock
const TRUNK_CLEARANCE = 3; // m between the trunk and any cave air
const DEG = Math.PI / 180;

export interface Cave {
  id: number;
  name: string;
  chamber: Chamber;
  /** Centre of the mouth, on the ground. */
  mouth: THREE.Vector3;
  radius: number;
}

export interface CaveSave {
  next: number;
  caves: { id: number; chamber: string; mouth: number[]; radius: number }[];
}

/** Something on the surface a mouth must keep clear of: (x, z, radius). */
export type SurfaceBlock = { x: number; z: number; r: number };

const v3 = (a: ArrayLike<number>) => new THREE.Vector3(a[0], a[1], a[2]);
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** The air shapes of one cave (pure): mouth at m (on the ground), ramp heading `ang` (radians, in x/z). */
export function layoutCave(
  m: THREE.Vector3,
  ang: number,
  side: 1 | -1,
  floorY: number,
  ground: (x: number, z: number) => number,
  t: CaveTuning,
  id: number,
  seed: number,
): ChamberSpec {
  const dir = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang));
  const entryTop = m.clone().setY(m.y + t.MouthRadius); // the shaft pokes out of the ground: a clean round mouth
  const entry = m.clone().setY(m.y - t.EntryDepth);
  const hallY = Math.max(m.y - t.HallDepth, floorY + FLOOR_CLEARANCE + t.HallRadius);
  const drop = Math.max(0.5, entry.y - hallY);
  const run = drop / Math.tan(t.RampSlopeDeg * DEG);
  const hall = entry.clone().addScaledVector(dir, run).setY(hallY);
  const sideDir = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), side * t.SideTurnDeg * DEG);
  const sideHall = hall.clone().addScaledVector(sideDir, t.SideHallOffset + t.HallRadius * 0.5);
  sideHall.y = Math.max(hall.y - 0.4, floorY + FLOOR_CLEARANCE + t.SideHallRadius);
  const halls: [number, number, number, number][] = [
    [hall.x, hall.y, hall.z, t.HallRadius],
    [sideHall.x, sideHall.y, sideHall.z, t.SideHallRadius],
  ];
  const tube = (a: THREE.Vector3, b: THREE.Vector3, r: number): [number, number, number, number, number, number, number] => [a.x, a.y, a.z, b.x, b.y, b.z, r];
  const tubes = [tube(entryTop, entry, t.MouthRadius), tube(entry, hall, t.RampRadius), tube(hall, sideHall, t.TunnelRadius)];
  // Box round every air shape, plus Pad of dirt; its top above the highest ground over it (open to the sky there).
  const lo = new THREE.Vector3(Infinity, Infinity, Infinity);
  const hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  const grow = (x: number, y: number, z: number, r: number) => {
    lo.min(new THREE.Vector3(x - r, y - r, z - r));
    hi.max(new THREE.Vector3(x + r, y + r, z + r));
  };
  for (const h of halls) grow(h[0], h[1], h[2], h[3] + t.Pad);
  for (const tb of tubes) {
    grow(tb[0], tb[1], tb[2], tb[6] + t.Pad);
    grow(tb[3], tb[4], tb[5], tb[6] + t.Pad);
  }
  let top = hi.y;
  for (let x = lo.x; x <= hi.x + 0.01; x += 1) for (let z = lo.z; z <= hi.z + 0.01; z += 1) top = Math.max(top, ground(x, z) + t.Pad);
  hi.y = top;
  return {
    id: `cave-${id}`,
    min: [lo.x, lo.y, lo.z],
    size: [hi.x - lo.x, hi.y - lo.y, hi.z - lo.z],
    halls,
    tubes,
    seed,
    openToSky: true,
    skySink: t.SkySink,
    surface: true,
  };
}

export class CaveSystem {
  readonly caves: Cave[] = [];
  /** Bumped when caves are added / restored (view). */
  version = 0;
  private next = 1;
  private initialized = false;

  constructor(
    private readonly t: CaveTuning,
    private readonly field: UndergroundField,
    private readonly dirt: DirtVolume,
    private readonly ground: (x: number, z: number) => number,
    /** Props / ponds on the surface the mouths keep clear of. */
    private readonly blocks: () => SurfaceBlock[] = () => [],
  ) {}

  /** Places the caves the first time (not after a restore). Call after the nests' first update. */
  update(): void {
    if (this.initialized) return;
    this.initialized = true;
    for (let k = 0; k < this.t.Count; k++) this.place();
  }

  /** The cave whose chamber holds p, else null. */
  caveAt(p: THREE.Vector3): Cave | null {
    for (const c of this.caves) if (c.chamber.contains(p)) return c;
    return null;
  }

  /** HUD line, e.g. "Cave 1 · 4.2 m under its mouth · mouth 6.0 m away". */
  describe(c: Cave, p: THREE.Vector3): string {
    const under = Math.max(0, c.mouth.y - p.y);
    const away = Math.hypot(p.x - c.mouth.x, p.z - c.mouth.z);
    return `${c.name} · ${under.toFixed(1)} m under its mouth · mouth ${away.toFixed(1)} m away`;
  }

  /** Mouths for the terrain holes: (x, z, radius, ground height). */
  mouths(): { x: number; z: number; r: number; y: number }[] {
    return this.caves.map((c) => ({ x: c.mouth.x, z: c.mouth.z, r: c.radius, y: c.mouth.y }));
  }

  private place(): Cave | null {
    const t = this.t;
    const rng = new SeededRandom((t.Seed ^ Math.imul(this.next, 0x9e3779b1)) >>> 0);
    const o = this.field.origin;
    for (let a = 0; a < PLACE_ATTEMPTS; a++) {
      const ang = rng.range(-Math.PI, Math.PI);
      const dist = rng.range(t.DistanceMin, t.DistanceMax);
      const x = o.x + Math.cos(ang) * dist;
      const z = o.z + Math.sin(ang) * dist;
      const m = new THREE.Vector3(x, this.ground(x, z), z);
      if (!this.mouthClear(m)) continue;
      const heading = ang + rng.range(-1, 1) * t.OutwardSpreadDeg * DEG; // away from the trunk
      const side = rng.next() < 0.5 ? 1 : -1;
      const id = this.next;
      const spec = layoutCave(m, heading, side, this.field.areaFloorY, this.ground, t, id, (t.Seed + id * 7919) >>> 0);
      if (!this.fits(spec)) continue;
      this.next++;
      const cave: Cave = { id, name: `Cave ${id}`, chamber: this.dirt.add(spec), mouth: m, radius: t.MouthRadius };
      this.caves.push(cave);
      this.version++;
      return cave;
    }
    this.next++;
    return null;
  }

  /** Flat enough, and clear of props, ponds and other mouths. */
  private mouthClear(m: THREE.Vector3): boolean {
    const r = this.t.MouthRadius;
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const y = this.ground(m.x + Math.cos(a) * r * 1.3, m.z + Math.sin(a) * r * 1.3);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    if (hi - lo > this.t.MouthMaxRise) return false;
    for (const b of this.blocks()) if (Math.hypot(b.x - m.x, b.z - m.z) < b.r + r + this.t.PropClearance) return false;
    return true;
  }

  private fits(spec: ChamberSpec): boolean {
    const o = this.field.origin;
    const half = this.field.t.RootAreaHalfExtent;
    const lo = v3(spec.min);
    const hi = lo.clone().add(v3(spec.size));
    if (lo.x < o.x - half || lo.z < o.z - half || hi.x > o.x + half || hi.z > o.z + half) return false;
    const balls: [number, number, number, number][] = [...spec.halls];
    for (const tb of spec.tubes ?? []) for (let k = 0; k <= 4; k++) balls.push([tb[0] + (tb[3] - tb[0]) * (k / 4), tb[1] + (tb[4] - tb[1]) * (k / 4), tb[2] + (tb[5] - tb[2]) * (k / 4), tb[6]]);
    for (const b of balls) {
      if (b[1] - b[3] < this.field.areaFloorY + 0.2) return false; // roots reach every floor
      if (Math.hypot(b[0] - o.x, b[2] - o.z) < b[3] + TRUNK_CLEARANCE) return false;
      if (b[1] - b[3] > this.ground(b[0], b[2])) continue; // out in the air (the top of the entry shaft)
      for (const s of this.field.obstacleSpheres(v3(b), b[3] + 0.6, [])) if (Math.hypot(s.x - b[0], s.y - b[1], s.z - b[2]) < s.r + b[3] + 0.4) return false;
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

  // ---------------------------------------------------------------- save
  toSave(): CaveSave {
    return { next: this.next, caves: this.caves.map((c) => ({ id: c.id, chamber: c.chamber.id, mouth: [r3(c.mouth.x), r3(c.mouth.y), r3(c.mouth.z)], radius: c.radius })) };
  }

  /** Call after the dirt volume is restored (the chambers come from there). A save without caves (older saves)
   *  leaves them to be placed on the first update. */
  restore(s: CaveSave | undefined): void {
    if (!s || !Array.isArray(s.caves)) return;
    this.initialized = true;
    this.caves.length = 0;
    this.next = Math.max(1, s.next | 0);
    for (const r of s.caves) {
      const chamber = this.dirt.chambers.get(r.chamber);
      if (!chamber || !Array.isArray(r.mouth)) continue;
      this.caves.push({ id: r.id, name: `Cave ${r.id}`, chamber, mouth: v3(r.mouth), radius: Number(r.radius) || this.t.MouthRadius });
      this.next = Math.max(this.next, r.id + 1);
    }
    this.version++;
  }
}
