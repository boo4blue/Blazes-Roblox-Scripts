// New Hope City's street plan (Phase D, step 1): pure, seeded math from cityTuning.json, so it can be tested
// without three.js. A grid of blocks separated by streets, with wide avenues (the centre one crossing itself at
// the big scramble crossing); every block is a raised sidewalk ring around its lots, split by a narrow back alley;
// lots get towers near the centre, low shops and mid-rise blocks further out. The main buildings (convenience
// store, ramen shop, Hunter Association) take a lot on their block's face towards the city centre, with a door
// on that face. Also places the signs, street lamps, vending machines and the gate out to the world map.
// All coordinates are city-local (the city centre is 0, 0); cityScene.ts puts the city at CITY.Origin.
import type { CityTuning, MainBuildingId } from '../../data/cityTypes';

export type Face = 'n' | 's' | 'e' | 'w'; // n = +z, s = -z, e = +x, w = -x

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface Building extends Rect {
  h: number;
  kind: 'tower' | 'shop' | 'main';
  face: Face; // the side that faces its street
  facade: number; // index into Look.Facades
  seed: number;
  main?: MainBuildingId;
}

export interface Block extends Rect {
  bx: number;
  bz: number;
}

export interface Sign {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  face: Face;
  vertical: boolean;
  design: number; // which word / colour (cityScene builds the atlas)
  main?: MainBuildingId;
}

export interface Door {
  id: MainBuildingId;
  x: number;
  z: number;
  face: Face;
}

export interface Gap {
  start: number; // m: where the road gap starts along its axis
  width: number;
}

export interface CityLayout {
  halfX: number;
  halfZ: number;
  gapsX: Gap[]; // roads running along z, by their x span
  gapsZ: Gap[]; // roads running along x
  blocks: Block[];
  buildings: Building[];
  signs: Sign[];
  lamps: { x: number; z: number }[];
  vending: { x: number; z: number; face: Face; color: number }[];
  doors: Door[];
  gate: { x: number; z: number };
  /** The scramble crossing (the centre avenue × avenue intersection). */
  crossing: Rect;
}

/** Small seeded generator (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SEED = 0x4e5c17; // fixed: the city is the same in every save

function gaps(blocks: number, block: number, street: number, avenue: number, avenues: number[]): { gaps: Gap[]; half: number } {
  const widths: number[] = [];
  for (let i = 0; i <= blocks; i++) widths.push(avenues.includes(i) ? avenue : street);
  const total = widths.reduce((s, w) => s + w, 0) + blocks * block;
  let at = -total / 2;
  const out: Gap[] = [];
  for (let i = 0; i <= blocks; i++) {
    out.push({ start: at, width: widths[i] });
    at += widths[i] + block;
  }
  return { gaps: out, half: total / 2 };
}

const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;

/** The face of a rect centred at (cx, cz) that looks most towards the city centre. */
export function faceTowardCentre(cx: number, cz: number): Face {
  if (Math.abs(cx) >= Math.abs(cz)) return cx > 0 ? 'w' : 'e';
  return cz > 0 ? 's' : 'n';
}

export const FACE_DIR: Record<Face, [number, number]> = { n: [0, 1], s: [0, -1], e: [1, 0], w: [-1, 0] };

export function buildCityLayout(t: CityTuning): CityLayout {
  const G = t.Grid;
  const H = t.Heights;
  const r = rng(SEED);
  const P = t.Props;
  const gx = gaps(G.BlocksX, G.BlockSize, G.StreetWidth, G.AvenueWidth, G.Avenues);
  const gz = gaps(G.BlocksZ, G.BlockSize, G.StreetWidth, G.AvenueWidth, G.Avenues);
  const maxR = Math.hypot(gx.half, gz.half);
  const blocks: Block[] = [];
  const buildings: Building[] = [];
  const doors: Door[] = [];
  for (let bx = 0; bx < G.BlocksX; bx++) {
    for (let bz = 0; bz < G.BlocksZ; bz++) {
      const x0 = gx.gaps[bx].start + gx.gaps[bx].width;
      const z0 = gz.gaps[bz].start + gz.gaps[bz].width;
      const block: Block = { bx, bz, x0, z0, x1: x0 + G.BlockSize, z1: z0 + G.BlockSize };
      blocks.push(block);
      const inner: Rect = { x0: x0 + G.Sidewalk, z0: z0 + G.Sidewalk, x1: block.x1 - G.Sidewalk, z1: block.z1 - G.Sidewalk };
      const mains = t.MainBuildings.filter((m) => m.Block[0] === bx && m.Block[1] === bz);
      const mainRects: Building[] = mains.map((m) => {
        const face = faceTowardCentre((x0 + block.x1) / 2, (z0 + block.z1) / 2);
        const midX = (inner.x0 + inner.x1) / 2;
        const midZ = (inner.z0 + inner.z1) / 2;
        let rect: Rect;
        if (face === 'w') rect = { x0: inner.x0, x1: inner.x0 + m.Depth, z0: midZ - m.Width / 2, z1: midZ + m.Width / 2 };
        else if (face === 'e') rect = { x0: inner.x1 - m.Depth, x1: inner.x1, z0: midZ - m.Width / 2, z1: midZ + m.Width / 2 };
        else if (face === 's') rect = { z0: inner.z0, z1: inner.z0 + m.Depth, x0: midX - m.Width / 2, x1: midX + m.Width / 2 };
        else rect = { z0: inner.z1 - m.Depth, z1: inner.z1, x0: midX - m.Width / 2, x1: midX + m.Width / 2 };
        const [dx, dz] = FACE_DIR[face];
        const cx = (rect.x0 + rect.x1) / 2;
        const cz = (rect.z0 + rect.z1) / 2;
        const doorX = dx ? (dx > 0 ? rect.x1 : rect.x0) + dx * P.MainDoorOut : cx;
        const doorZ = dz ? (dz > 0 ? rect.z1 : rect.z0) + dz * P.MainDoorOut : cz;
        doors.push({ id: m.Id, x: doorX, z: doorZ, face });
        return { ...rect, h: m.Height, kind: 'main', face, facade: 0, seed: Math.floor(r() * 1e9), main: m.Id };
      });
      buildings.push(...mainRects);
      // The alley splits the block in two halves; each half's lots face the outer street on its side.
      const alongX = r() < 0.5; // lots run along x (halves are north / south)
      const halves: { rect: Rect; face: Face }[] = [];
      if (alongX) {
        const mid = (inner.z0 + inner.z1) / 2;
        halves.push({ rect: { ...inner, z1: mid - G.AlleyWidth / 2 }, face: 's' }, { rect: { ...inner, z0: mid + G.AlleyWidth / 2 }, face: 'n' });
      } else {
        const mid = (inner.x0 + inner.x1) / 2;
        halves.push({ rect: { ...inner, x1: mid - G.AlleyWidth / 2 }, face: 'w' }, { rect: { ...inner, x0: mid + G.AlleyWidth / 2 }, face: 'e' });
      }
      for (const half of halves) {
        const runX = half.face === 'n' || half.face === 's';
        const a0 = runX ? half.rect.x0 : half.rect.z0;
        const a1 = runX ? half.rect.x1 : half.rect.z1;
        const cuts: number[] = [a0];
        let at = a0;
        while (a1 - at > G.LotMax) {
          at += G.LotMin + r() * (G.LotMax - G.LotMin);
          if (a1 - at < G.LotMin) break;
          cuts.push(at);
        }
        cuts.push(a1);
        for (let i = 0; i + 1 < cuts.length; i++) {
          const lot: Rect = runX ? { x0: cuts[i], x1: cuts[i + 1], z0: half.rect.z0, z1: half.rect.z1 } : { z0: cuts[i], z1: cuts[i + 1], x0: half.rect.x0, x1: half.rect.x1 };
          const rect: Rect = { x0: lot.x0 + G.LotGap, z0: lot.z0 + G.LotGap, x1: lot.x1 - G.LotGap, z1: lot.z1 - G.LotGap };
          if (mainRects.some((m) => overlaps(m, rect))) continue;
          const cx = (rect.x0 + rect.x1) / 2;
          const cz = (rect.z0 + rect.z1) / 2;
          const d = Math.min(1, Math.hypot(cx, cz) / maxR);
          const shop = r() < H.ShopChance;
          let h: number;
          if (shop) h = H.ShopMin + r() * (H.ShopMax - H.ShopMin);
          else {
            const lo = H.CentreMin + (H.EdgeMin - H.CentreMin) * d;
            const hi = H.CentreMax + (H.EdgeMax - H.CentreMax) * d;
            h = lo + r() * (hi - lo);
          }
          buildings.push({ ...rect, h, kind: shop ? 'shop' : 'tower', face: half.face, facade: Math.floor(r() * t.Look.Facades.length), seed: Math.floor(r() * 1e9) });
        }
      }
    }
  }

  // Signs: a vertical banner on a front corner of taller buildings, a shop sign over the ground floor; the main
  // buildings get a big sign of their own.
  const N = t.Neon;
  const SG = t.Signs;
  const signs: Sign[] = [];
  const designs = N.Words.length * N.Colors.length;
  for (const b of buildings) {
    const [dx, dz] = FACE_DIR[b.face];
    const runX = dx === 0;
    const frontX = dx > 0 ? b.x1 : dx < 0 ? b.x0 : 0;
    const frontZ = dz > 0 ? b.z1 : dz < 0 ? b.z0 : 0;
    const span = runX ? b.x1 - b.x0 : b.z1 - b.z0;
    const at = (u: number, out: number) => (runX ? { x: b.x0 + u * (b.x1 - b.x0), z: frontZ + dz * out } : { x: frontX + dx * out, z: b.z0 + u * (b.z1 - b.z0) });
    if (b.main) {
      const m = t.MainBuildings.find((q) => q.Id === b.main)!;
      const p = at(0.5, SG.FaceGap);
      signs.push({ ...p, y: Math.min(b.h - SG.Main.TopGap - SG.Main.Height / 2, SG.Shop.Y + SG.Main.AboveShop), w: span * SG.Main.Fill, h: SG.Main.Height, face: b.face, vertical: false, design: 0, main: m.Id });
      continue;
    }
    if (signs.length >= N.MaxSigns) continue;
    const V = SG.Vertical;
    if (b.h >= V.MinBuilding && r() < N.VerticalChance) {
      const p = at(r() < 0.5 ? V.CornerInset : 1 - V.CornerInset, SG.StandOff);
      const top = Math.min(b.h - V.RoofGap, V.Height / 2 + V.LowestTop + r() * V.TopSpread);
      signs.push({ ...p, y: top, w: V.Width, h: V.Height, face: b.face, vertical: true, design: Math.floor(r() * designs) });
    }
    if (signs.length < N.MaxSigns && r() < N.ShopSignChance) {
      const p = at(0.5, SG.FaceGap);
      signs.push({ ...p, y: Math.min(SG.Shop.Y, b.h - SG.Shop.Height), w: Math.min(SG.Shop.MaxWidth, span * SG.Shop.Fill), h: SG.Shop.Height, face: b.face, vertical: false, design: Math.floor(r() * designs) });
    }
  }

  // Lamps along every block's curb; a vending machine by some building fronts.
  const S = t.Street;
  const lamps: { x: number; z: number }[] = [];
  const curb = P.Curb;
  for (const b of blocks) {
    for (let x = b.x0 + S.LampSpacing / 2; x < b.x1; x += S.LampSpacing) lamps.push({ x, z: b.z0 + curb }, { x, z: b.z1 - curb });
    for (let z = b.z0 + S.LampSpacing / 2; z < b.z1; z += S.LampSpacing) lamps.push({ x: b.x0 + curb, z }, { x: b.x1 - curb, z });
  }
  const vending: CityLayout['vending'] = [];
  for (const b of buildings) {
    if (b.main || r() >= S.VendingChance) continue;
    const [dx, dz] = FACE_DIR[b.face];
    const u = P.VendingSpan[0] + r() * (P.VendingSpan[1] - P.VendingSpan[0]);
    const x = dx ? (dx > 0 ? b.x1 + P.VendingOut : b.x0 - P.VendingOut) : b.x0 + u * (b.x1 - b.x0);
    const z = dz ? (dz > 0 ? b.z1 + P.VendingOut : b.z0 - P.VendingOut) : b.z0 + u * (b.z1 - b.z0);
    vending.push({ x, z, face: b.face, color: Math.floor(r() * t.Look.Vending.length) });
  }

  const ca = gx.gaps[G.Avenues[0] ?? Math.floor(G.BlocksX / 2)];
  const cb = gz.gaps[G.Avenues[0] ?? Math.floor(G.BlocksZ / 2)];
  return {
    halfX: gx.half,
    halfZ: gz.half,
    gapsX: gx.gaps,
    gapsZ: gz.gaps,
    blocks,
    buildings,
    signs,
    lamps,
    vending,
    doors,
    gate: { x: 0, z: -gz.half - t.Gate.OutFromEdge },
    crossing: { x0: ca.start, x1: ca.start + ca.width, z0: cb.start, z1: cb.start + cb.width },
  };
}

/** Ground height at a city-local point: the raised sidewalk on blocks, the road (0) elsewhere. */
export function cityGround(l: CityLayout, t: CityTuning, x: number, z: number): number {
  for (const b of l.blocks) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return t.Grid.SidewalkHeight;
  return 0;
}

/** Pushes a city-local point (a body of `radius`) out of buildings and keeps it inside the city (+ its gate). */
export function cityCollide(l: CityLayout, t: CityTuning, x: number, z: number, radius: number): { x: number; z: number } {
  for (const b of l.buildings) {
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
  const edgeX = l.halfX;
  const edgeZ = l.halfZ;
  x = Math.max(-edgeX, Math.min(edgeX, x));
  const southLimit = Math.abs(x) <= t.Grid.AvenueWidth ? -edgeZ - t.Gate.OutFromEdge - t.Gate.RearmDistance : -edgeZ; // the gate road
  z = Math.max(southLimit, Math.min(edgeZ, z));
  return { x, z };
}
