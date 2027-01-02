// Mistveil's mist banks: mist lies in the valleys (spots lower than the ground ValleyRing m around
// them by ValleyBelow m), deepest first and spread apart; if the ridge has too few valleys the rest
// wrap its foot. Spots only - softMist.ts draws them. Numbers in worldTuning.json (Landmarks.Mistveil.Mist).
import type { LandmarksTuning } from '../../data/worldTypes';
import { areaDistance, type Area } from './areas';
import type { MistSpot } from './softMist';
import type { Land } from './worldHeight';
import { areaPoint, rngFor } from './landmarks/place';

const RING_SAMPLES = 8;
const SPREAD = 0.7; // spots stay this many sheet sizes apart (smallest size)
const FOOT: [number, number] = [0.8, 1.0]; // fallback ring (elliptical distance) round the ridge's foot

export function valleyMist(m: LandmarksTuning['Mistveil']['Mist'], a: Area, land: Land, seed: number): MistSpot[] {
  const found: { x: number; z: number; y: number; dip: number }[] = [];
  const reach = Math.max(a.rx, a.rz);
  for (let x = a.cx - reach; x <= a.cx + reach; x += m.SearchStep) {
    for (let z = a.cz - reach; z <= a.cz + reach; z += m.SearchStep) {
      if (areaDistance(a, x, z) > 1) continue;
      const y = land.height(x, z);
      let ring = 0;
      for (let k = 0; k < RING_SAMPLES; k++) {
        const ang = (k / RING_SAMPLES) * Math.PI * 2;
        ring += land.height(x + Math.cos(ang) * m.ValleyRing, z + Math.sin(ang) * m.ValleyRing);
      }
      const dip = ring / RING_SAMPLES - y;
      if (dip >= m.ValleyBelow) found.push({ x, z, y, dip });
    }
  }
  found.sort((p, q) => q.dip - p.dip);
  const rng = rngFor(seed, 11);
  const gap = m.Size[0] * SPREAD;
  const out: MistSpot[] = [];
  const far = (x: number, z: number) => out.every((s) => Math.hypot(s.x - x, s.z - z) >= gap);
  for (const f of found) {
    if (out.length >= m.Sheets) break;
    if (far(f.x, f.z)) out.push({ x: f.x, y: f.y, z: f.z, size: rng.range(m.Size[0], m.Size[1]) });
  }
  for (let n = 0; out.length < m.Sheets && n < m.Sheets * 30; n++) {
    const ang = rng.range(0, Math.PI * 2);
    const d = rng.range(FOOT[0], FOOT[1]);
    const [x, z] = areaPoint(a, Math.cos(ang) * d, Math.sin(ang) * d);
    if (far(x, z)) out.push({ x, y: land.height(x, z), z, size: rng.range(m.Size[0], m.Size[1]) });
  }
  return out;
}
