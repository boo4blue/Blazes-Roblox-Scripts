// Real strands of a combined pile (user 2026-12-12: "it starts from where the branches actually are, and they go over to
// your main branch and go around it"). Every member that is not being steered grows for real: from its own tip over to
// the nearest point of the limb you steer (the host), then coiling up along it to its tip and following it as it grows.
// This file only works out where each member should grow next; limbControl feeds that to LimbNetwork.step (`toward`).
// Numbers: growthTuning.json `Combine` (CoilTwistPerMetre, CoilStep, AttachDistance, CoilGap).
import * as THREE from 'three';
import type { CombineTuning } from '../../data/growthTypes';
import type { Limb } from './limb';

/** One member's place on the host: `s` m along it, and its own angle round it (members spread evenly). */
export interface FollowState {
  host: Limb;
  s: number;
  phase: number;
}

/** Point and unit direction `s` m along the limb's path. */
export function pathAt(l: Limb, s: number, outP: THREE.Vector3, outD: THREE.Vector3): void {
  const pts = l.points;
  let left = Math.max(s, 0);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const seg = a.distanceTo(b);
    if (seg < 1e-9) continue;
    if (left <= seg || i === pts.length - 1) {
      const f = Math.min(left / seg, 1);
      outP.copy(a).lerp(b, f);
      outD.copy(b).sub(a).divideScalar(seg);
      return;
    }
    left -= seg;
  }
  outP.copy(pts[pts.length - 1]);
  outD.set(0, 1, 0);
}

/** m along `l` of its path point closest to `p`. */
export function closestAlong(l: Limb, p: THREE.Vector3): number {
  const pts = l.points;
  const seg = new THREE.Line3();
  const q = new THREE.Vector3();
  let best = Infinity;
  let bestS = 0;
  let along = 0;
  for (let i = 1; i < pts.length; i++) {
    seg.set(pts[i - 1], pts[i]);
    const len = seg.distance();
    const f = len > 1e-9 ? seg.closestPointToPointParameter(p, true) : 0;
    seg.at(f, q);
    const d = q.distanceToSquared(p);
    if (d < best) {
      best = d;
      bestS = along + f * len;
    }
    along += len;
  }
  return bestS;
}

const up = new THREE.Vector3(0, 1, 0);
const side = new THREE.Vector3(1, 0, 0);
const u = new THREE.Vector3();
const v = new THREE.Vector3();
const dir = new THREE.Vector3();

/**
 * Where `member` sits on the coil round `host`, `s` m along it: the host's path plus an offset of (the host's drawn
 * radius there + the member's radius × (1 + CoilGap)) at angle phase + CoilTwistPerMetre × s. `hostShare` is the part
 * of the host's thick extra radius that is drawn (the rest is the real strands).
 */
export function coilPoint(c: CombineTuning, st: FollowState, member: Limb, hostShare: number, out: THREE.Vector3): THREE.Vector3 {
  const host = st.host;
  pathAt(host, st.s, out, dir);
  u.crossVectors(dir, Math.abs(dir.y) > 0.9 ? side : up).normalize();
  v.crossVectors(dir, u);
  const len = host.length;
  const r = host.radiusAt(len > 0 ? st.s / len : 1, hostShare) + member.tipRadius() * (1 + c.CoilGap);
  const a = st.phase + c.CoilTwistPerMetre * st.s;
  return out.addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r);
}

/** Starts (or restarts, after a new host) a member's coil at the host's point nearest the member's tip. */
export function startFollow(host: Limb, member: Limb, slot: number, slots: number): FollowState {
  return { host, s: closestAlong(host, member.tip()), phase: (slot / Math.max(slots, 1)) * Math.PI * 2 };
}

/**
 * This frame's target for a member: the coil point, moved further along the host each time the member reaches it.
 * null when the member has caught up with the host's tip (nothing to grow toward until the host grows).
 */
export function followTarget(c: CombineTuning, st: FollowState, member: Limb, hostShare: number): THREE.Vector3 | null {
  const tip = member.tip();
  const p = new THREE.Vector3();
  for (let i = 0; i < 16; i++) {
    coilPoint(c, st, member, hostShare, p);
    if (p.distanceTo(tip) > c.AttachDistance) return p;
    const end = st.host.length;
    if (st.s >= end - 1e-6) return null;
    st.s = Math.min(end, st.s + c.CoilStep);
  }
  return p;
}
