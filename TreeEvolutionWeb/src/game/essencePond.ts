// Essence ponds: Life Essence dripped from a branch over the water stays in the pond (no limit).
// Creatures that drink there use it up very slowly (pondDrinking.ts). One entry per water disc of the
// world (the Still Pond and the Spring), in the order the C++ core lists them.
import type { EssenceTuning } from '../data/essenceTypes';

export interface PondDisc {
  x: number;
  z: number;
  radius: number;
}

export interface EssencePond extends PondDisc {
  index: number;
  essence: number;
  /** Creatures drinking here right now (refreshed every frame by pondDrinking). */
  drinkers: number;
}

export type PondSave = number[];

export class EssencePonds {
  readonly ponds: EssencePond[];

  constructor(
    private t: EssenceTuning,
    discs: PondDisc[],
  ) {
    this.ponds = discs.map((d, index) => ({ ...d, index, essence: 0, drinkers: 0 }));
  }

  private get p() {
    return this.t.Pond;
  }

  /** The pond whose water is under (x, z), or null. */
  under(x: number, z: number): EssencePond | null {
    return this.ponds.find((p) => Math.hypot(x - p.x, z - p.z) <= p.radius) ?? null;
  }

  /** The pond nearest to (x, z) by centre (for matching a pond object to its water). */
  nearest(x: number, z: number): EssencePond | null {
    let best: EssencePond | null = null;
    let bestD = Infinity;
    for (const p of this.ponds) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  /** Nearest pond holding essence whose edge is within maxDist of (x, z) (Infinity = any distance). */
  nearestWithEssence(x: number, z: number, maxDist = Infinity): EssencePond | null {
    let best: EssencePond | null = null;
    let bestD = maxDist;
    for (const p of this.ponds) {
      if (p.essence <= 0) continue;
      const d = Math.max(0, Math.hypot(x - p.x, z - p.z) - p.radius);
      if (d <= bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  /** The drinking spot on a pond's shore facing (x, z). */
  shore(p: EssencePond, x: number, z: number): { x: number; z: number } {
    let dx = x - p.x;
    let dz = z - p.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) {
      dx = 1;
      dz = 0;
    } else {
      dx /= len;
      dz /= len;
    }
    const r = p.radius + this.p.EdgeGap;
    return { x: p.x + dx * r, z: p.z + dz * r };
  }

  /** Adds essence (a drip). */
  add(p: EssencePond, amount: number): void {
    if (amount > 0) p.essence += amount;
  }

  /** Takes up to `amount`; returns what was taken. */
  take(p: EssencePond, amount: number): number {
    const got = Math.min(Math.max(amount, 0), p.essence);
    p.essence -= got;
    if (p.essence < 1e-9) p.essence = 0;
    return got;
  }

  /** 0..1 glow strength. */
  glow(p: EssencePond): number {
    return p.essence <= 0 ? 0 : Math.min(1, 0.25 + (0.75 * p.essence) / this.p.GlowFullEssence);
  }

  toSave(): PondSave {
    return this.ponds.map((p) => p.essence);
  }

  restore(s: PondSave | undefined): void {
    if (!Array.isArray(s)) return;
    this.ponds.forEach((p, i) => {
      const v = s[i];
      p.essence = typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0;
    });
  }
}

/** Essence pond line for a card: one number, no limit. */
export function pondEssenceText(essence: number): string {
  return essence >= 100 ? essence.toFixed(1) : essence.toFixed(2);
}
