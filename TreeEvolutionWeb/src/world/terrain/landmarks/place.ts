// Placing landmark pieces in an area: area-local fractions of its radii to world x / z, and seeded
// scatter inside a ring of the area (elliptical distance From[0]..From[1]) that passes a test.
import type { Area } from '../areas';
import { SeededRandom } from '../../random';

/** (fx, fz) as fractions of the area's radii along its own axes -> world (x, z). */
export function areaPoint(a: Area, fx: number, fz: number): [number, number] {
  const lx = fx * a.rx;
  const lz = fz * a.rz;
  return [a.cx + lx * a.cos - lz * a.sin, a.cz + lx * a.sin + lz * a.cos];
}

const TRIES_PER_SPOT = 30;

/** Up to count spots with elliptical distance in [from[0], from[1]] that accept() lets through. */
export function scatterInArea(a: Area, count: number, rng: SeededRandom, from: [number, number], accept: (x: number, z: number) => boolean): [number, number][] {
  const out: [number, number][] = [];
  for (let n = 0; n < count * TRIES_PER_SPOT && out.length < count; n++) {
    const ang = rng.range(0, Math.PI * 2);
    // Even over the ring's area.
    const d = Math.sqrt(rng.range(from[0] * from[0], from[1] * from[1]));
    const [x, z] = areaPoint(a, Math.cos(ang) * d, Math.sin(ang) * d);
    if (accept(x, z)) out.push([x, z]);
  }
  return out;
}

export function rngFor(seed: number, salt: number): SeededRandom {
  return new SeededRandom(((seed * 7919) ^ salt) >>> 0);
}
