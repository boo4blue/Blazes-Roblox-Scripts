// Step 6b: camera while possessing a creature or sharing its sight. Two views: "behind" (third person,
// behind and above the creature) and "eye" (out of its eyes). Right-side drags look around; joystick
// left / right turns the view while possessing. Entering and leaving are timed glides from the current
// pose, like the limb control camera. Real time, so it stays smooth whatever the world speed.
import * as THREE from 'three';
import type { PossessionTuning } from '../data/beastTypes';
import { dragToLookDegrees, smoothingAlpha } from '../core/lookMath';
import { headingDirection } from './growth/growthSteering';
import { clearOccluder, setOccluder } from '../render/occluder';
import { CanopyCamera } from '../config/webTuning';
import { pullOutOfCrowns, type Crown } from './canopyAvoid';

export type ViewMode = 'behind' | 'eye';

const MAX_DT = 0.1;
const UP = new THREE.Vector3(0, 1, 0);
const LOOK_AHEAD = 2; // m: the behind camera aims this far past the creature

const smooth = (x: number) => {
  const t = Math.min(Math.max(x, 0), 1);
  return t * t * (3 - 2 * t);
};

const sp = (s: CameraSpace, p: THREE.Vector3) => s.air(p.x, p.y, p.z);

/** Open-space test of the walk space (game/underground/walkSpace.ts). */
export interface CameraSpace {
  air(x: number, y: number, z: number): boolean;
  isUnder(x: number, y: number, z: number): boolean;
}

export class PossessionCamera {
  private glide: { fromPos: THREE.Vector3; fromQuat: THREE.Quaternion; fromFov: number; elapsed: number } | null = null;
  private yaw = 0; // degrees, same convention as creature headings: atan2(z, x)
  private pitch = 0;
  private targetYaw = 0;
  private targetPitch = 0;
  private readonly pos = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private hasPose = false;
  private readonly focus = new THREE.Vector3();
  private scale = 1; // smoothed body-size scale of the follow distances
  private readonly m = new THREE.Matrix4();
  private readonly dir = new THREE.Vector3();
  private readonly probe = new THREE.Vector3();
  /** The walk space (connected underground phase 2): with a body down in the dug spaces the camera is not
   *  held above the ground but pulled in toward it until it is in open space. Null = always over the ground. */
  space: CameraSpace | null = null;
  /** Tree crowns within a box around the camera line (game/canopyAvoid.ts); the behind camera above ground is
   *  pulled in toward the creature so it never sits inside one. Null = no crown check. */
  crowns: ((minX: number, maxX: number, minZ: number, maxZ: number) => Crown[]) | null = null;

  constructor(
    private camera: THREE.PerspectiveCamera,
    private t: PossessionTuning['Camera'],
    private ground: (x: number, z: number) => number,
  ) {}

  /** Starts a glide from wherever the camera is now. */
  beginGlide(): void {
    const c = this.camera;
    this.glide = { fromPos: c.position.clone(), fromQuat: c.quaternion.clone(), fromFov: c.fov, elapsed: 0 };
    this.hasPose = false;
  }

  /** Looks the way the creature faces (radians, atan2(z, x)). */
  resetLook(headingRad: number): void {
    this.yaw = this.targetYaw = (headingRad * 180) / Math.PI;
    this.pitch = this.targetPitch = 0;
  }

  /** Where the view points (degrees): the joystick moves the creature relative to it. */
  get viewYaw(): number {
    return this.targetYaw;
  }

  /** Where the view points up (+) / down (-), degrees: the Spirit Servant flies along it. */
  get viewPitch(): number {
    return this.targetPitch;
  }

  private turnBy(dYaw: number, dPitch: number): void {
    let y = this.targetYaw + dYaw;
    y -= Math.round(y / 360) * 360;
    this.yaw += y - this.targetYaw - dYaw; // keep the smoothed value on the same side of the wrap
    this.targetYaw = y;
    const pr = this.t.PitchRangeDeg;
    this.targetPitch = Math.min(Math.max(this.targetPitch + dPitch, -pr), pr);
  }

  addLookDrag(dx: number, dy: number, viewportHeight: number, degreesPerScreenHeight: number, sensitivity: number, invertY: boolean): void {
    const [dYaw, dPitch] = dragToLookDegrees(dx, dy, viewportHeight, { degreesPerScreenHeight, sensitivity, invertY });
    this.turnBy(dYaw, dPitch);
  }

  /** Joystick left / right, -1..1. */
  turn(amount: number, dt: number): void {
    if (amount !== 0) this.turnBy(Math.min(Math.max(amount, -1), 1) * this.t.TurnRateDeg * dt, 0);
  }

  private followPose(target: THREE.Vector3, view: ViewMode, outPos: THREE.Vector3, outQuat: THREE.Quaternion): void {
    const t = this.t;
    const dir = headingDirection(this.yaw, this.pitch, this.dir);
    let look: THREE.Vector3;
    const k = this.scale;
    if (view === 'eye') {
      outPos.set(target.x + Math.cos((this.yaw * Math.PI) / 180) * t.EyeForward * k, target.y + t.EyeHeight * k, target.z + Math.sin((this.yaw * Math.PI) / 180) * t.EyeForward * k);
      look = outPos.clone().add(dir);
    } else {
      const pivot = new THREE.Vector3(target.x, target.y + t.LookHeight * k, target.z);
      outPos.copy(pivot).addScaledVector(dir, -t.BehindDistance * k);
      outPos.y += (t.BehindHeight - t.LookHeight) * k;
      if (this.space?.isUnder(target.x, target.y, target.z)) this.pullIn(sp(this.space, pivot) ? pivot : target, outPos);
      else if (this.crowns) {
        const crowns = this.crowns(Math.min(pivot.x, outPos.x) - CanopyCamera.reach, Math.max(pivot.x, outPos.x) + CanopyCamera.reach, Math.min(pivot.z, outPos.z) - CanopyCamera.reach, Math.max(pivot.z, outPos.z) + CanopyCamera.reach);
        pullOutOfCrowns(pivot, outPos, crowns);
      }
      look = pivot.addScaledVector(dir, LOOK_AHEAD * k);
    }
    if (!this.space?.isUnder(target.x, target.y, target.z)) outPos.y = Math.max(outPos.y, this.ground(outPos.x, outPos.z) + t.AboveGround);
    this.m.lookAt(outPos, look, UP);
    outQuat.setFromRotationMatrix(this.m);
  }

  /** Underground: from the pivot (or the body itself when the pivot is in the dirt) out toward pos, the farthest point still in open space, UnderMargin nearer. */
  private pullIn(pivot: THREE.Vector3, pos: THREE.Vector3): void {
    const space = this.space!;
    const t = this.t;
    const len = pivot.distanceTo(pos);
    let free = 0;
    for (let i = 1; i <= t.UnderSteps; i++) {
      const d = (len * i) / t.UnderSteps;
      this.probe.copy(pivot).lerp(pos, d / Math.max(len, 1e-6));
      if (!space.air(this.probe.x, this.probe.y, this.probe.z)) break;
      free = d;
    }
    const keep = Math.max(0, free - t.UnderMargin);
    pos.lerpVectors(pivot, pos, len > 1e-6 ? keep / len : 0);
  }

  /**
   * Real time. target: the creature's position, or null when returning to the tree view (the camera
   * then already holds the tree-view pose CameraRig wrote this frame). True while a glide runs.
   */
  update(rawDt: number, target: THREE.Vector3 | null, view: ViewMode, selectRadius = 0, shrink = 1): boolean {
    const dt = Math.min(Math.max(rawDt, 0), MAX_DT);
    const t = this.t;
    const c = this.camera;
    const la = smoothingAlpha(dt, t.LookSmoothing);
    this.yaw += (this.targetYaw - this.yaw) * la;
    this.pitch += (this.targetPitch - this.pitch) * la;
    const toPos = new THREE.Vector3();
    const toQuat = new THREE.Quaternion();
    let toFov: number;
    if (target) {
      const want = sizeScale(selectRadius, t.SizeReference, t.MaxSizeScale) * shrink;
      this.scale = !this.hasPose || this.glide ? want : this.scale + (want - this.scale) * smoothingAlpha(dt, t.FollowSmoothing);
      this.followPose(target, view, toPos, toQuat);
      toFov = t.FieldOfView;
      if (!this.hasPose || this.glide) {
        this.pos.copy(toPos);
        this.quat.copy(toQuat);
        this.hasPose = true;
      } else {
        const a = smoothingAlpha(dt, t.FollowSmoothing);
        this.pos.lerp(toPos, a);
        this.quat.slerp(toQuat, a);
      }
      toPos.copy(this.pos);
      toQuat.copy(this.quat);
    } else {
      toPos.copy(c.position);
      toQuat.copy(c.quaternion);
      toFov = c.fov;
    }
    if (this.glide) {
      const g = this.glide;
      g.elapsed += dt;
      const k = smooth(g.elapsed / t.GlideSeconds);
      c.position.lerpVectors(g.fromPos, toPos, k);
      c.quaternion.slerpQuaternions(g.fromQuat, toQuat, k);
      c.fov = g.fromFov + (toFov - g.fromFov) * k;
      if (g.elapsed >= t.GlideSeconds) this.glide = null;
    } else {
      c.position.copy(toPos);
      c.quaternion.copy(toQuat);
      c.fov = toFov;
    }
    c.updateProjectionMatrix();
    if (target && view === 'behind') setOccluder(c.position, this.focus.set(target.x, target.y + t.LookHeight * this.scale, target.z));
    else clearOccluder();
    return this.glide !== null;
  }
}

/** Follow-distance scale for a body of this select radius (m): 1 up to the reference, then in proportion. */
export function sizeScale(selectRadius: number, reference: number, max: number): number {
  if (!(selectRadius > 0) || !(reference > 0)) return 1;
  return Math.min(Math.max(selectRadius / reference, 1), Math.max(max, 1));
}
