// Mini world map (web only, Phase C): typed and validated worldMapTuning.json.
// The map is its own scene; its coordinates sit around Origin, far outside the forest (WORLD.Walk.Radius),
// so no forest system ever sees the human while they are on the map.
import raw from './worldMapTuning.json';

export type MapAreaId = 'forest' | 'new_hope';

export interface MapArea {
  Id: MapAreaId;
  Name: string;
  Centre: [number, number]; // m from the map origin
  Size: number; // m across the landmark
  GateOffset: [number, number]; // m from Centre to the area's gate ring (on the road side)
  Enterable: boolean; // false: the gate only tells you it opens later
  Note: string;
  Color: string;
}

export interface ForestGateTuning {
  Distance: number; // m from the trunk
  AngleDeg: number; // direction from the trunk (0 = +x, 90 = +z)
  TriggerRadius: number; // m: standing this close to a gate's centre goes through it
  RearmDistance: number; // m: after arriving you must be this far from the gate before it works again
  ArchWidth: number;
  ArchHeight: number;
  PostRadius: number;
  Color: string;
  PulsePerSecond: number; // radians
}

export interface MapLook {
  GroundColor: string;
  EdgeColor: string;
  RoadColor: string;
  RoadWidth: number;
  SkyColor: string;
  FogNear: number;
  FogFar: number;
  LabelHeight: number; // m above an area's centre
  LabelScale: number; // m wide
  GateRingRadius: number;
}

export interface WorldMapTuning {
  Origin: [number, number];
  Radius: number; // m: the walkable map disc
  SpeedMultiplier: number; // × the human's speed on the map
  ArriveOffset: number; // m from a gate you appear at (towards the map centre / the trunk)
  ForestGate: ForestGateTuning;
  Areas: MapArea[];
  Look: MapLook;
  BannerSeconds: number;
}

export function validateWorldMapTuning(t: WorldMapTuning): WorldMapTuning {
  const fail = (m: string): never => {
    throw new Error(`worldMapTuning.json: ${m}`);
  };
  if (!(t.Radius > 0)) fail('Radius must be > 0');
  if (!(t.SpeedMultiplier > 0)) fail('SpeedMultiplier must be > 0');
  const g = t.ForestGate;
  if (!(g.TriggerRadius > 0) || !(g.RearmDistance > g.TriggerRadius)) fail('ForestGate: RearmDistance must exceed TriggerRadius > 0');
  if (!(t.ArriveOffset > g.TriggerRadius)) fail('ArriveOffset must exceed ForestGate.TriggerRadius');
  if (!t.Areas.some((a) => a.Id === 'forest' && a.Enterable)) fail('an enterable "forest" area is required');
  for (const a of t.Areas) {
    const gx = a.Centre[0] + a.GateOffset[0];
    const gz = a.Centre[1] + a.GateOffset[1];
    if (Math.hypot(gx, gz) > t.Radius) fail(`${a.Id}: gate outside the map`);
  }
  return t;
}

export const WORLD_MAP: WorldMapTuning = validateWorldMapTuning(raw as WorldMapTuning);
