// Screen pixel -> the point on the ground under it (Step 6: tapping a spot for an order). Marches the
// camera ray in small steps until it passes below the terrain, then refines by bisection.
import * as THREE from 'three';

const STEP = 0.25; // m between samples along the ray
const REFINE = 12; // bisection steps once the ground is crossed

export function groundAtScreen(
  camera: THREE.PerspectiveCamera,
  x: number,
  y: number,
  width: number,
  height: number,
  ground: (x: number, z: number) => number,
  maxDistance: number,
): { x: number; z: number } | null {
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2((x / width) * 2 - 1, -(y / height) * 2 + 1), camera);
  const o = ray.ray.origin;
  const d = ray.ray.direction;
  const above = (t: number) => o.y + d.y * t - ground(o.x + d.x * t, o.z + d.z * t);
  if (above(0) < 0) return null; // camera below ground (control view)
  let prev = 0;
  for (let t = STEP; t <= maxDistance; t += STEP) {
    if (above(t) > 0) {
      prev = t;
      continue;
    }
    let lo = prev;
    let hi = t;
    for (let i = 0; i < REFINE; i++) {
      const mid = (lo + hi) / 2;
      if (above(mid) > 0) lo = mid;
      else hi = mid;
    }
    return { x: o.x + d.x * hi, z: o.z + d.z * hi };
  }
  return null;
}
