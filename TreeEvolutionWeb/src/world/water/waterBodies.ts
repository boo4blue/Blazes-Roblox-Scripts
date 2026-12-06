// Open-world water (web only, step C part 2), pure: where the water is. The lake fills the lowest ground of
// one area's basin to Lake.LevelAboveFloor; the stream walks downhill from the Glowdeep cave mouth (each step
// takes the lowest of a fan of directions ahead) until it would climb, reaches the hollow round the clearing,
// or hits MaxLength. world/water/waterView.ts draws both; near() answers "is there water within reach".
import type { WaterTuning } from '../../data/worldTypes';
import { areaDistance, type Area } from '../terrain/areas';

export interface Lake {
  name: string;
  area: Area;
  x: number; // disc centre (the area's centre)
  z: number;
  radius: number; // disc that holds the water (terrain hides the parts above the level)
  level: number; // water height (m)
  floor: { x: number; z: number; y: number }; // lowest ground found
}

export interface Stream {
  name: string;
  /** Path points [x, y (ground), z], from the cave mouth down. */
  points: [number, number, number][];
  width: number;
  length: number;
}

export interface WaterNear {
  name: string;
  kind: 'lake' | 'stream';
}

const FAN = 5; // directions tried per stream step
const SHORE_SAMPLES = 8; // points round a creature tested for lake water

export function planLake(t: WaterTuning, areas: Area[], ground: (x: number, z: number) => number): Lake | null {
  const a = areas.find((it) => it.t.Id === t.Lake.Area);
  if (!a) return null;
  const r = Math.max(a.t.Radius[0], a.t.Radius[1]);
  const step = t.Lake.SearchStep;
  let best = { x: a.cx, z: a.cz, y: ground(a.cx, a.cz) };
  for (let x = a.cx - r; x <= a.cx + r; x += step)
    for (let z = a.cz - r; z <= a.cz + r; z += step) {
      if (areaDistance(a, x, z) > 1) continue;
      const y = ground(x, z);
      if (y < best.y) best = { x, z, y };
    }
  return { name: t.Lake.Name, area: a, x: a.cx, z: a.cz, radius: r, level: best.y + t.Lake.LevelAboveFloor, floor: best };
}

/** mouth: the cave mouth and its outward direction (toward the clearing). hollowEnd: the stream stops this close to the centre. */
export function planStream(
  t: WaterTuning,
  mouth: { x: number; z: number; ux: number; uz: number },
  ground: (x: number, z: number) => number,
  hollowEnd: number,
): Stream {
  const s = t.Stream;
  let x = mouth.x + mouth.ux * s.StartOut;
  let z = mouth.z + mouth.uz * s.StartOut;
  let hx = mouth.ux;
  let hz = mouth.uz;
  const points: [number, number, number][] = [[x, ground(x, z), z]];
  let length = 0;
  const turn = (s.TurnDeg * Math.PI) / 180;
  while (length + s.Step <= s.MaxLength + 1e-9 && Math.hypot(x, z) > hollowEnd) {
    const here = ground(x, z);
    let bx = 0;
    let bz = 0;
    let by = Infinity;
    for (let i = 0; i < FAN; i++) {
      const ang = -turn + (2 * turn * i) / (FAN - 1);
      const c = Math.cos(ang);
      const sn = Math.sin(ang);
      const dx = hx * c - hz * sn;
      const dz = hx * sn + hz * c;
      const y = ground(x + dx * s.Step, z + dz * s.Step);
      if (y < by) {
        by = y;
        bx = dx;
        bz = dz;
      }
    }
    if (by > here + s.StopRise) break;
    x += bx * s.Step;
    z += bz * s.Step;
    hx = bx;
    hz = bz;
    length += s.Step;
    points.push([x, by, z]);
  }
  return { name: s.Name, points, width: s.Width, length };
}

/** Lake water at (x, z): inside its area and the ground below the level. */
export function lakeWaterAt(l: Lake, ground: (x: number, z: number) => number, x: number, z: number): boolean {
  return Math.hypot(x - l.x, z - l.z) <= l.radius && areaDistance(l.area, x, z) <= 1 && ground(x, z) < l.level;
}

/** Distance (m) from (x, z) to the stream's centre line. */
export function streamDistance(s: Stream, x: number, z: number): number {
  let best = Infinity;
  const p = s.points;
  for (let i = 0; i + 1 < p.length; i++) {
    const ax = p[i][0];
    const az = p[i][2];
    const dx = p[i + 1][0] - ax;
    const dz = p[i + 1][2] - az;
    const len2 = dx * dx + dz * dz;
    const k = len2 > 0 ? Math.min(Math.max(((x - ax) * dx + (z - az) * dz) / len2, 0), 1) : 0;
    best = Math.min(best, Math.hypot(x - ax - dx * k, z - az - dz * k));
  }
  if (p.length === 1) best = Math.hypot(x - p[0][0], z - p[0][2]);
  return best;
}

export class WaterBodies {
  constructor(
    readonly lake: Lake | null,
    readonly stream: Stream | null,
    private ground: (x: number, z: number) => number,
  ) {}

  /** Water within `reach` m of (x, z) (the lake's shore or the stream's bank), or null. */
  near(x: number, z: number, reach: number): WaterNear | null {
    const l = this.lake;
    if (l && Math.hypot(x - l.x, z - l.z) <= l.radius + reach) {
      if (lakeWaterAt(l, this.ground, x, z)) return { name: l.name, kind: 'lake' };
      for (let i = 0; i < SHORE_SAMPLES; i++) {
        const a = (i / SHORE_SAMPLES) * Math.PI * 2;
        if (lakeWaterAt(l, this.ground, x + Math.cos(a) * reach, z + Math.sin(a) * reach)) return { name: l.name, kind: 'lake' };
      }
    }
    const s = this.stream;
    if (s && streamDistance(s, x, z) <= s.width / 2 + reach) return { name: s.name, kind: 'stream' };
    return null;
  }
}
