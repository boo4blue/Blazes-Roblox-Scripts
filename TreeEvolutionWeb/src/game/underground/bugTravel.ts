// How nest bugs move underground (underground system phase 3, user 2026-12-06: "the bugs can use those tunnels to
// get to my roots from their base"; picked: tunnels + slow digging). Open space is a chamber's air (dirtVolume.ts)
// or a root tunnel (tunnelNetwork.ts). Each step:
//   1. in a root tunnel (not a chamber's air): follow the tunnel — walk at full speed to the neighbouring tunnel node
//      nearest the target, if it is nearer than the bug is now (greedy: a tunnel that leads away is not followed).
//      Tunnels come first because they are thin: straight steps would drift out through the wall;
//   2. else, if the straight step towards the target lands in open space, take it at full speed;
//   3. else dig straight on through the dirt at digSpeed × speed (bugs leave no tunnel behind).
// Pure; soilCreatures.ts calls it through the nest brain (nests.ts).
import * as THREE from 'three';
import type { DirtVolume } from './dirtVolume';
import type { TunnelNetwork } from './tunnelNetwork';

export interface BugWorld {
  tunnels: TunnelNetwork;
  dirt: DirtVolume;
}

/** How far past a tunnel wall still counts as inside (bugs are small). */
const WALL_MARGIN = 0.03;
/** Nodes nearer than this are reached (move on to the next one). */
const NODE_REACHED = 0.03;

export function isOpen(w: BugWorld, p: THREE.Vector3): boolean {
  return w.dirt.isAir(p) || w.tunnels.openAt(p, WALL_MARGIN);
}

export type BugMove = 'open' | 'tunnel' | 'dig' | 'none';

/** Moves `pos` (in place) towards `target`; returns how it moved. */
export function bugStep(w: BugWorld, pos: THREE.Vector3, target: THREE.Vector3, speed: number, digSpeed: number, dt: number): BugMove {
  const to = target.clone().sub(pos);
  const d = to.length();
  if (d < 1e-6 || speed <= 0 || dt <= 0) return 'none';
  const n = w.dirt.isAir(pos) ? null : w.tunnels.nearest(pos);
  if (n && n.depth + WALL_MARGIN > 0) {
    const nodes = n.path.nodes;
    let best: THREE.Vector3 | null = null;
    let bestD = d - 1e-3;
    for (const k of [n.index - 2, n.index - 1, n.index, n.index + 1]) {
      if (k < 0 || k >= nodes.length || !(n.path.radii[k] > 0)) continue;
      const q = nodes[k];
      if (q.distanceTo(pos) < NODE_REACHED) continue;
      const qd = q.distanceTo(target);
      if (qd < bestD) {
        bestD = qd;
        best = q;
      }
    }
    if (best) {
      const toNode = best.clone().sub(pos);
      const nd = toNode.length();
      pos.addScaledVector(toNode, Math.min(speed * dt, nd) / nd);
      return 'tunnel';
    }
  }
  const next = pos.clone().addScaledVector(to, Math.min(speed * dt, d) / d);
  if (isOpen(w, next)) {
    pos.copy(next);
    return 'open';
  }
  pos.addScaledVector(to, Math.min(speed * digSpeed * dt, d) / d);
  return 'dig';
}
