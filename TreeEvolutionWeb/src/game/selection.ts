// Tap -> object under the finger (port of TreeSelectionTrace): an exact ray test against each
// object's selection sphere first, then a fatter "sweep" so small or moving things are easy to hit.
import * as THREE from 'three';
import type { Interactable } from './interactable';

export interface Pickable {
  interactable: Interactable;
}

/** Distance along the ray to the sphere's entry point, or -1 if missed. */
export function raySphereEntry(origin: THREE.Vector3, dir: THREE.Vector3, centre: THREE.Vector3, radius: number): number {
  const ox = origin.x - centre.x;
  const oy = origin.y - centre.y;
  const oz = origin.z - centre.z;
  const b = ox * dir.x + oy * dir.y + oz * dir.z;
  const c = ox * ox + oy * oy + oz * oz - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return -1;
  const s = Math.sqrt(disc);
  const t0 = -b - s;
  if (t0 >= 0) return t0;
  const t1 = -b + s;
  return t1 >= 0 ? 0 : -1; // ray starts inside the sphere
}

export function pickAlongRay(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  candidates: Interactable[],
  maxDistance: number,
  sweepRadius: number,
): Interactable | null {
  const centre = new THREE.Vector3();
  const nearest = (extra: number): Interactable | null => {
    let best: Interactable | null = null;
    let bestT = maxDistance;
    for (const it of candidates) {
      if (!it.isAvailable()) continue;
      centre.set(...it.focusPoint());
      const t = raySphereEntry(origin, dir, centre, it.selectRadius + extra);
      if (t >= 0 && t <= bestT) {
        bestT = t;
        best = it;
      }
    }
    return best;
  };
  return nearest(0) ?? (sweepRadius > 0 ? nearest(sweepRadius) : null);
}

/** Screen pixel (relative to the canvas) -> world ray -> object. */
export function pickAtScreen(
  camera: THREE.PerspectiveCamera,
  x: number,
  y: number,
  width: number,
  height: number,
  candidates: Interactable[],
  maxDistance: number,
  sweepRadius: number,
): Interactable | null {
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2((x / width) * 2 - 1, -(y / height) * 2 + 1), camera);
  return pickAlongRay(ray.ray.origin, ray.ray.direction, candidates, maxDistance, sweepRadius);
}
