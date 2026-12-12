// The tree's own effects: skills (Razor Leaves flying from the canopy or a tip to the target, Morning
// Mist rolling out around the trunk, the Drowse Spores cloud), root / branch tip actions (thorns for
// Impale, vines for Wrap, shards for Break…), glow pulses running down roots that drink from water /
// crystals, and vines coiling around wrapped creatures. Recipes and timings come from fxTuning.json;
// game code only reports what happened and where. Real time.
import type { FxTuning } from '../../data/fxTypes';
import type { EmitOptions } from './particlePool';

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

/** A lasting skill area: id (a Zones key), centre on the ground, radius (0 = the zone's own). */
export interface FxZone extends Point3 {
  id: string;
  radius: number;
}

export interface TreeFxHost {
  emit(recipe: string, x: number, y: number, z: number, o?: EmitOptions): number;
  zones(): FxZone[];
  /** Roots / branches connected to something: a stable key and the path, base first, tip last. */
  connected(): { key: number; points: readonly Point3[] }[];
  /** Creatures a root holds wrapped: a stable key and where they are. */
  wrapped(): (Point3 & { key: number })[];
}

interface Flight extends Point3 {
  at: number; // real time it lands
  recipes: string[];
}

/** The point `d` metres from the tip along a path (base first), clamped to the base. */
export function alongFromTip(points: readonly Point3[], d: number): Point3 {
  let left = Math.max(0, d);
  for (let i = points.length - 1; i > 0; i--) {
    const a = points[i];
    const b = points[i - 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (left <= len && len > 0) {
      const k = left / len;
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k };
    }
    left -= len;
  }
  return points[0];
}

function pathLength(points: readonly Point3[]): number {
  let sum = 0;
  for (let i = 1; i < points.length; i++) sum += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y, points[i].z - points[i - 1].z);
  return sum;
}

export class TreeFx {
  private now = 0;
  private timers = new Map<string, number>(); // key -> real time of the next emission
  private flights: Flight[] = [];
  private pulse = new Map<number, number>(); // connected key -> metres the glow has run from the tip

  constructor(
    private t: FxTuning,
    private host: TreeFxHost,
  ) {}

  private emitAll(list: string[], x: number, y: number, z: number, o?: EmitOptions): void {
    for (const r of list) this.host.emit(r, x, y, z, o);
  }

  /** A skill cast from `from`; `to` is the target for one that flies (Razor Leaves). */
  skill(id: string, from: Point3, to: Point3 | null): void {
    const k = this.t.Skills[id];
    if (!k) return;
    this.emitAll(k.Burst, from.x, from.y, from.z);
    if (!to || !k.Projectile.length) return;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 1e-3) {
      this.emitAll(k.Impact, to.x, to.y, to.z);
      return;
    }
    // Recipe speeds are around 1: scaled so the projectile covers the distance in FlightSeconds.
    const o: EmitOptions = { dirX: dx / dist, dirY: dy / dist, dirZ: dz / dist, speedScale: dist / k.FlightSeconds };
    this.emitAll(k.Projectile, from.x, from.y, from.z, o);
    this.flights.push({ at: this.now + k.FlightSeconds, recipes: k.Impact, x: to.x, y: to.y, z: to.z });
  }

  /** A root / branch tip action that succeeded, at the tip. */
  action(id: string, at: Point3): void {
    const list = this.t.Actions[id];
    if (list) this.emitAll(list, at.x, at.y, at.z);
  }

  /** `true` once every `seconds` per key. */
  private every(key: string, seconds: number): boolean {
    const next = this.timers.get(key) ?? 0;
    if (this.now < next) return false;
    this.timers.set(key, this.now + seconds);
    return true;
  }

  update(realDt: number): void {
    this.now += realDt;
    // Projectiles that have landed.
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i];
      if (this.now < f.at) continue;
      this.emitAll(f.recipes, f.x, f.y, f.z);
      this.flights.splice(i, 1);
    }
    // Lasting areas.
    for (const zone of this.host.zones()) {
      const z = this.t.Zones[zone.id];
      if (!z || !this.every(`zone:${zone.id}`, z.Seconds)) continue;
      const radius = zone.radius > 0 ? zone.radius : z.Radius;
      for (const name of z.Recipes) {
        const r = this.t.Recipes[name];
        this.host.emit(name, zone.x, zone.y + z.Lift, zone.z, { radiusScale: r && r.Radius > 0 ? radius / r.Radius : 1 });
      }
    }
    // Glow running down connected roots, tip to base, round and round.
    const p = this.t.Pulse;
    const live = new Set<number>();
    for (const c of this.host.connected()) {
      live.add(c.key);
      const len = pathLength(c.points);
      if (len <= 0) continue;
      const d = ((this.pulse.get(c.key) ?? 0) + p.Speed * realDt) % len;
      this.pulse.set(c.key, d);
      if (this.every(`pulse:${c.key}`, p.Seconds)) {
        const at = alongFromTip(c.points, d);
        this.host.emit(p.Recipe, at.x, at.y, at.z);
      }
    }
    for (const key of [...this.pulse.keys()]) if (!live.has(key)) this.pulse.delete(key);
    // Vines around wrapped creatures.
    for (const w of this.host.wrapped()) if (this.every(`wrap:${w.key}`, this.t.Wrap.Seconds)) this.host.emit(this.t.Wrap.Recipe, w.x, w.y, w.z);
  }

  get flightCount(): number {
    return this.flights.length;
  }
}
