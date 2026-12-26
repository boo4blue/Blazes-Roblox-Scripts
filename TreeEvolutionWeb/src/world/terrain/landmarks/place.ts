// Placing landmark pieces in an area: area-local fractions of its radii to world x / z, and seeded
// scatter inside a ring of the area (elliptical distance From[0]..From[1]) that passes a test, and the
// wind bend that leans trees all one way.
import * as THREE from 'three';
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

/** A shear that leans what stands on the ground toward windDeg (degrees, as atan2(z, x)) by `lean` m per m of height. */
export function windBend(windDeg: number, lean: number): THREE.Matrix4 {
  const wind = (windDeg * Math.PI) / 180;
  const toWind = new THREE.Matrix4().makeRotationY(-wind);
  const fromWind = new THREE.Matrix4().makeRotationY(wind);
  const shear = new THREE.Matrix4().makeShear(0, 0, lean, 0, 0, 0); // x += lean · y
  return toWind.multiply(shear).multiply(fromWind);
}

/** Is the ground at (x, z) at least minNy flat (normal's y), from slopes over ±step m? */
export function flatEnough(height: (x: number, z: number) => number, x: number, z: number, minNy: number, step = 1.5): boolean {
  const gx = (height(x + step, z) - height(x - step, z)) / (2 * step);
  const gz = (height(x, z + step) - height(x, z - step)) / (2 * step);
  return 1 / Math.hypot(gx, 1, gz) >= minNy;
}
