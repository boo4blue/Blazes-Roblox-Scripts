// Phase D step 2 (user 2026-12-13: entering a building "loads its own room"): pure room layout. A room is a box
// centred on its own local origin: the entrance wall (with the lit exit door) is at z = -Depth / 2, the floor at
// y = 0. Its furniture is a list of boxes (Prop) from the room's own file (convenienceStore.ts, ramenShop.ts,
// hunterAssociation.ts); solid props push the human out, like the city's buildings.
import type { CityTuning, MainBuildingId, RoomTuning } from '../../../data/cityTypes';
import { konbiniProps } from './convenienceStore';
import { ramenProps } from './ramenShop';
import { hunterProps } from './hunterAssociation';

export interface Prop {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y0: number;
  y1: number;
  color: string;
  solid: boolean;
  glow?: boolean; // unlit, bright (fridge glass, lanterns, ring lights)
  name?: string;
}

export interface Spot {
  x: number;
  z: number;
}

export function roomOf(t: CityTuning, id: MainBuildingId): RoomTuning {
  return t.Rooms.List.find((r) => r.Id === id)!;
}

/** The exit door's trigger, just inside the entrance wall. */
export function roomExit(t: CityTuning, room: RoomTuning): Spot {
  return { x: 0, z: -room.Depth / 2 + t.Rooms.WallInset + t.Rooms.ExitTrigger };
}

/** Where the human appears: ArriveIn from the entrance wall, facing into the room (+z). */
export function roomArrive(t: CityTuning, room: RoomTuning): Spot & { heading: number } {
  return { x: 0, z: -room.Depth / 2 + t.Rooms.ArriveIn, heading: Math.PI / 2 };
}

export function roomProps(t: CityTuning, id: MainBuildingId): Prop[] {
  const room = roomOf(t, id);
  if (id === 'konbini') return konbiniProps(t, room);
  if (id === 'ramen') return ramenProps(t, room);
  return hunterProps(t, room);
}

/** Pushes a room-local point (a body of `radius`) out of solid props and keeps it inside the walls. */
export function roomCollide(t: CityTuning, room: RoomTuning, props: Prop[], x: number, z: number, radius: number): Spot {
  for (const b of props) {
    if (!b.solid) continue;
    if (x <= b.x0 - radius || x >= b.x1 + radius || z <= b.z0 - radius || z >= b.z1 + radius) continue;
    const left = x - (b.x0 - radius);
    const right = b.x1 + radius - x;
    const back = z - (b.z0 - radius);
    const front = b.z1 + radius - z;
    const m = Math.min(left, right, back, front);
    if (m === left) x = b.x0 - radius;
    else if (m === right) x = b.x1 + radius;
    else if (m === back) z = b.z0 - radius;
    else z = b.z1 + radius;
  }
  const hx = room.Width / 2 - t.Rooms.WallInset;
  const hz = room.Depth / 2 - t.Rooms.WallInset;
  return { x: Math.max(-hx, Math.min(hx, x)), z: Math.max(-hz, Math.min(hz, z)) };
}

/** A box prop from a centre, a size and a floor height. */
export function box(cx: number, cz: number, size: [number, number, number], color: string, solid: boolean, y0 = 0, extra: Partial<Prop> = {}): Prop {
  const [w, h, d] = size;
  return { x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2, y0, y1: y0 + h, color, solid, ...extra };
}
