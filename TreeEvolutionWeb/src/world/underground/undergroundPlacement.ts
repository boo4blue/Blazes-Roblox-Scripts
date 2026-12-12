// Where the generated buried things go (user 2026-12-06: "make sure the underground makes sense"). The soil has three
// layers below the surface (Underground.Layers): topsoil (dark, loose: old bones, buried seeds and dead roots of
// trees long gone lie here, roughly level), subsoil (clay: water collects in pockets under the lowest ground, where
// rain runs to) and the deep stony layer (rocks; mineral veins run along the rocks and mana crystals grow in pockets
// on the flanks of the deepest ones, half sunk into the stone). The first water pocket, rock (cracked), mineral vein
// and seed stay close to the trunk and shallow so the starting roots find something quickly; the first vein sits on
// the first rock. Seeded: the same layout every visit (the layout version in the save guards older layouts).
import * as THREE from 'three';
import type { UndergroundTuning } from '../../data/growthTypes';
import { SeededRandom } from '../random';
import type { BuriedKind, BuriedObject } from './undergroundField';

const SPACING = 0.35; // m of soil kept between generated objects
const PLACE_ATTEMPTS = 60;
const STARTER_MIN = 1.9; // the starter objects sit this far from the trunk...
const STARTER_MAX = 3.4;
const STARTER_DEPTH_MAX = 1.1; // ...and no deeper than this under the soil
const DEAD_ROOT_POINTS = 7;
const AREA_MARGIN = 0.8;

export interface PlacementContext {
  t: UndergroundTuning;
  origin: THREE.Vector3;
  ground: (x: number, z: number) => number;
  floorY: number;
  objects: BuriedObject[];
  make: (kind: BuriedKind, pos: THREE.Vector3, radius: number, rng: SeededRandom) => BuriedObject;
}

/** Depth band [top, bottom] in metres below the root ceiling (ground - MinDepth). */
type Band = [number, number];

export class BuriedPlacer {
  private readonly rng: SeededRandom;

  constructor(private c: PlacementContext) {
    this.rng = new SeededRandom(c.t.Seed);
  }

  /** Fills c.objects. */
  run(): void {
    const t = this.c.t;
    const L = t.Layers;
    const r = (min: number, max: number) => this.rng.range(min, max);
    const deep: Band = [L.TopsoilDepth * 0.5, t.MaxDepth];
    this.placeLoose('rock', t.Rocks, () => r(t.RockRadiusMin, t.RockRadiusMax), deep, true);
    this.placeOnRocks('mineral', t.Minerals, t.MineralRadius, L.MineralOnRockChance, L.TopsoilDepth * 0.5, [L.TopsoilDepth, L.SubsoilDepth + 1], true);
    this.placeOnRocks('crystal', t.ManaCrystals, t.CrystalRadius, L.CrystalOnRockChance, L.SubsoilDepth * 0.7, [L.SubsoilDepth, t.MaxDepth], false);
    this.placeWater(t.WaterPockets, () => r(t.WaterRadiusMin, t.WaterRadiusMax), [L.WaterTop, L.SubsoilDepth]);
    this.placeLoose('seed', t.BuriedSeeds, () => t.SeedRadius, [0, L.TopsoilDepth], true);
    this.placeLoose('bone', t.Bones, () => t.BoneRadius, [L.BoneTop, L.TopsoilDepth], false);
    this.placeDeadRoots();
  }

  // ---- Points

  private ceiling(x: number, z: number): number {
    return this.c.ground(x, z) - this.c.t.MinDepth;
  }

  /** A point at a random spot of the clearing (or near the trunk for a starter) inside the depth band. */
  private point(radius: number, band: Band, starter: boolean, xz?: [number, number]): THREE.Vector3 {
    const [x, z] = xz ?? this.spot(radius, starter);
    const top = this.ceiling(x, z) - radius - 0.1;
    const bottom = this.c.floorY + radius + 0.2;
    const b0 = starter ? 0 : band[0];
    const b1 = starter ? Math.min(band[1], STARTER_DEPTH_MAX) : band[1];
    const hi = Math.max(bottom, top - b0);
    const lo = Math.max(bottom, top - Math.max(b0, b1));
    return new THREE.Vector3(x, this.rng.range(lo, hi), z);
  }

  private spot(radius: number, starter: boolean): [number, number] {
    const { t, origin } = this.c;
    const a = this.rng.range(0, Math.PI * 2);
    const maxR = t.AreaHalfExtent - AREA_MARGIN - radius;
    const d = starter ? this.rng.range(STARTER_MIN, STARTER_MAX) + radius : t.TrunkKeepOut + radius + Math.sqrt(this.rng.next()) * (maxR - t.TrunkKeepOut - radius);
    return [origin.x + Math.cos(a) * d, origin.z + Math.sin(a) * d];
  }

  private fits(p: THREE.Vector3, radius: number, host: BuriedObject | null = null): boolean {
    const { t, origin } = this.c;
    if (Math.hypot(p.x - origin.x, p.z - origin.z) < t.TrunkKeepOut + radius) return false;
    return this.c.objects.every((o) => {
      if (o === host) return true;
      if (o.path) return o.path.every((q) => q.distanceTo(p) > o.radius + radius + SPACING);
      return o.pos.distanceTo(p) > o.radius + radius + SPACING;
    });
  }

  private add(kind: BuriedKind, p: THREE.Vector3, radius: number, starter: boolean): BuriedObject {
    const o = this.c.make(kind, p, radius, this.rng);
    if (starter && kind === 'rock') {
      o.cracked = true;
      o.label = 'cracked rock';
    }
    this.c.objects.push(o);
    return o;
  }

  // ---- Kinds

  private placeLoose(kind: BuriedKind, count: number, radius: () => number, band: Band, firstIsStarter: boolean): void {
    for (let i = 0; i < count; i++) {
      const rad = radius();
      const starter = firstIsStarter && i === 0;
      for (let a = 0; a < PLACE_ATTEMPTS; a++) {
        const p = this.point(rad, band, starter);
        if (!this.fits(p, rad)) continue;
        this.add(kind, p, rad, starter);
        break;
      }
    }
  }

  /** Water gathers under the lowest ground: of a few random spots, the lowest one is used. */
  private placeWater(count: number, radius: () => number, band: Band): void {
    const samples = Math.max(1, Math.round(this.c.t.Layers.WaterLowGroundSamples));
    for (let i = 0; i < count; i++) {
      const rad = radius();
      const starter = i === 0;
      for (let a = 0; a < PLACE_ATTEMPTS; a++) {
        let best: [number, number] = this.spot(rad, starter);
        if (!starter) {
          for (let s = 1; s < samples; s++) {
            const q = this.spot(rad, false);
            if (this.c.ground(q[0], q[1]) < this.c.ground(best[0], best[1])) best = q;
          }
        }
        const p = this.point(rad, band, starter, best);
        if (!this.fits(p, rad)) continue;
        this.add('water', p, rad, starter);
        break;
      }
    }
  }

  /**
   * Veins and crystals grow on a rock's flank (partly sunk into it), on rocks at least `minHostDepth` under the soil
   * (the deepest first for crystals); with `chance` missing or no room, loose in their band instead.
   */
  private placeOnRocks(kind: BuriedKind, count: number, radius: number, chance: number, minHostDepth: number, band: Band, firstIsStarter: boolean): void {
    const L = this.c.t.Layers;
    const depthOf = (o: BuriedObject) => this.ceiling(o.pos.x, o.pos.z) - o.pos.y;
    const rocks = this.c.objects.filter((o) => o.kind === 'rock' && depthOf(o) >= minHostDepth);
    if (kind === 'crystal') rocks.sort((a, b) => depthOf(b) - depthOf(a));
    const used = new Set<BuriedObject>();
    for (let i = 0; i < count; i++) {
      const starter = firstIsStarter && i === 0;
      let done = false;
      const hosts = starter ? this.c.objects.filter((o) => o.kind === 'rock' && o.cracked).slice(0, 1) : this.rng.next() < chance ? rocks.filter((o) => !used.has(o)) : [];
      for (const host of hosts) {
        for (let a = 0; a < 12 && !done; a++) {
          // A spot on the rock's side (not under it): sideways, slightly up or down.
          const yaw = this.rng.range(0, Math.PI * 2);
          const tilt = this.rng.range(-0.5, 0.6);
          const d = host.radius + radius * (1 - L.EmbedFraction);
          const p = new THREE.Vector3(Math.cos(yaw) * Math.cos(tilt), Math.sin(tilt), Math.sin(yaw) * Math.cos(tilt)).multiplyScalar(d).add(host.pos);
          if (p.y > this.ceiling(p.x, p.z) - radius || p.y < this.c.floorY + radius) continue;
          if (!this.fits(p, radius, host)) continue;
          this.add(kind, p, radius, starter);
          used.add(host);
          done = true;
        }
        if (done) break;
      }
      for (let a = 0; a < PLACE_ATTEMPTS && !done; a++) {
        const p = this.point(radius, band, starter);
        if (!this.fits(p, radius)) continue;
        this.add(kind, p, radius, starter);
        done = true;
      }
    }
  }

  /** Old roots of trees long gone: in the topsoil, running roughly level and sloping gently down. */
  private placeDeadRoots(): void {
    const { t, origin } = this.c;
    const L = t.Layers;
    for (let i = 0; i < t.DeadRoots; i++) {
      for (let a = 0; a < PLACE_ATTEMPTS; a++) {
        const start = this.point(t.DeadRootRadius, [L.BoneTop, L.TopsoilDepth * 0.8], false);
        let yaw = this.rng.range(0, Math.PI * 2);
        let pitch = this.rng.range(-L.DeadRootPitchMax, 0);
        const path = [start];
        const step = t.DeadRootLength / (DEAD_ROOT_POINTS - 1);
        for (let k = 1; k < DEAD_ROOT_POINTS; k++) {
          yaw += this.rng.range(-0.35, 0.35);
          pitch = Math.min(Math.max(pitch + this.rng.range(-0.12, 0.08), -L.DeadRootPitchMax * 2), L.DeadRootPitchMax * 0.5);
          const prev = path[k - 1];
          path.push(new THREE.Vector3(prev.x + Math.cos(pitch) * Math.cos(yaw) * step, prev.y + Math.sin(pitch) * step, prev.z + Math.cos(pitch) * Math.sin(yaw) * step));
        }
        const inside = path.every(
          (q) =>
            Math.abs(q.x - origin.x) < t.AreaHalfExtent - AREA_MARGIN &&
            Math.abs(q.z - origin.z) < t.AreaHalfExtent - AREA_MARGIN &&
            q.y < this.ceiling(q.x, q.z) - t.DeadRootRadius &&
            q.y > this.c.floorY + t.DeadRootRadius,
        );
        if (!inside || !path.every((q) => this.fits(q, t.DeadRootRadius))) continue;
        const o = this.c.make('deadroot', path[Math.floor(DEAD_ROOT_POINTS / 2)].clone(), t.DeadRootRadius, this.rng);
        o.path = path;
        this.c.objects.push(o);
        break;
      }
    }
  }
}
