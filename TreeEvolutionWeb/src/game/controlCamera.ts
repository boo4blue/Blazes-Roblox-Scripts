// Camera while controlling a root or branch: follows just behind the growing tip, looking along
// its heading; right-side drags orbit the view around the tip. Every change of perspective (tree
// view -> tip, tip -> another tip, tip -> tree view) is a timed glide from the current pose, with a
// short darkening "dive" when it crosses the surface. Real time, so it stays smooth while the world
// is slowed.
import * as THREE from 'three';
import type { ControlCameraTuning } from '../data/growthTypes';
import { dragToLookDegrees, smoothingAlpha } from '../core/lookMath';
import { headingDirection } from './growth/growthSteering';
import type { Limb } from './growth/limb';

const MAX_DT = 0.1;
const UP = new THREE.Vector3(0, 1, 0);

const smooth = (x: number) => {
  const t = Math.min(Math.max(x, 0), 1);
  return t * t * (3 - 2 * t);
};

interface Glide {
  fromPos: THREE.Vector3;
  fromQuat: THREE.Quaternion;
  fromFov: number;
  fromUnder: boolean;
  elapsed: number;
}

export class ControlCamera {
  /** Darkening overlay 0..1 (UI draws it). */
  fade = 0;
  private glide: Glide | null = null;
  private lookYaw = 0;
  private lookPitch = 0;
  private targetLookYaw = 0;
  private targetLookPitch = 0;
  private readonly pos = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private hasPose = false;
  private readonly m = new THREE.Matrix4();
  private readonly tmp = new THREE.Vector3();

  constructor(
    private camera: THREE.PerspectiveCamera,
    private t: ControlCameraTuning,
    private ground: (x: number, z: number) => number,
  ) {}

  get gliding(): boolean {
    return this.glide !== null;
  }

  /** Starts a glide from wherever the camera is now (to a tip, or back to the tree view). */
  beginGlide(): void {
    const c = this.camera;
    this.glide = {
      fromPos: c.position.clone(),
      fromQuat: c.quaternion.clone(),
      fromFov: c.fov,
      fromUnder: c.position.y < this.ground(c.position.x, c.position.z),
      elapsed: 0,
    };
    this.hasPose = false;
  }

  resetLook(): void {
    this.lookYaw = this.lookPitch = this.targetLookYaw = this.targetLookPitch = 0;
  }

  addLookDrag(dx: number, dy: number, viewportHeight: number, degreesPerScreenHeight: number, sensitivity: number, invertY: boolean): void {
    const [dYaw, dPitch] = dragToLookDegrees(dx, dy, viewportHeight, { degreesPerScreenHeight, sensitivity, invertY });
    const yr = this.t.LookYawRangeDeg;
    const pr = this.t.LookPitchRangeDeg;
    this.targetLookYaw = Math.min(Math.max(this.targetLookYaw + dYaw, -yr), yr);
    this.targetLookPitch = Math.min(Math.max(this.targetLookPitch + dPitch, -pr), pr);
  }

  /** Desired follow pose for a limb tip (written into pos / quat). */
  private followPose(limb: Limb, outPos: THREE.Vector3, outQuat: THREE.Quaternion): void {
    const t = this.t;
    const tip = limb.tip();
    const isRoot = limb.kind === 'root';
    const yaw = limb.yaw + this.lookYaw;
    const pitch = Math.min(Math.max(limb.pitch * 0.6 + this.lookPitch, -80), 80);
    const dir = headingDirection(yaw, pitch, this.tmp);
    const dist = isRoot ? t.FollowDistance : t.BranchFollowDistance;
    const height = isRoot ? t.FollowHeight : t.BranchFollowHeight;
    outPos.copy(tip).addScaledVector(dir, -dist);
    outPos.y += height;
    const g = this.ground(outPos.x, outPos.z);
    if (isRoot) outPos.y = Math.min(outPos.y, g - t.RootCameraBelowSurface);
    else outPos.y = Math.max(outPos.y, g + t.BranchCameraAboveGround);
    const look = tip.clone().addScaledVector(dir, t.LookAhead);
    this.m.lookAt(outPos, look, UP);
    outQuat.setFromRotationMatrix(this.m);
  }

  /**
   * Real time. limb: the controlled limb, or null when returning to the tree view (then the
   * camera already holds the tree-view pose written by CameraRig this frame).
   * Returns true while a glide is still running.
   */
  update(rawDt: number, limb: Limb | null): boolean {
    const dt = Math.min(Math.max(rawDt, 0), MAX_DT);
    const t = this.t;
    const c = this.camera;
    const la = smoothingAlpha(dt, t.LookSmoothing);
    this.lookYaw += (this.targetLookYaw - this.lookYaw) * la;
    this.lookPitch += (this.targetLookPitch - this.lookPitch) * la;
    const targetPos = new THREE.Vector3();
    const targetQuat = new THREE.Quaternion();
    let targetFov: number;
    if (limb) {
      this.followPose(limb, targetPos, targetQuat);
      targetFov = t.ControlFieldOfView;
      if (!this.hasPose || this.glide) {
        this.pos.copy(targetPos);
        this.quat.copy(targetQuat);
        this.hasPose = true;
      } else {
        const a = smoothingAlpha(dt, t.FollowSmoothing);
        this.pos.lerp(targetPos, a);
        this.quat.slerp(targetQuat, a);
      }
      targetPos.copy(this.pos);
      targetQuat.copy(this.quat);
    } else {
      targetPos.copy(c.position);
      targetQuat.copy(c.quaternion);
      targetFov = c.fov;
    }
    this.fade = 0;
    if (this.glide) {
      const g = this.glide;
      g.elapsed += dt;
      const k = smooth(g.elapsed / t.GlideSeconds);
      c.position.lerpVectors(g.fromPos, targetPos, k);
      c.quaternion.slerpQuaternions(g.fromQuat, targetQuat, k);
      c.fov = g.fromFov + (targetFov - g.fromFov) * k;
      const toUnder = targetPos.y < this.ground(targetPos.x, targetPos.z);
      if (toUnder !== g.fromUnder) this.fade = t.DiveFadePeak * Math.sin(Math.PI * Math.min(g.elapsed / t.GlideSeconds, 1));
      if (g.elapsed >= t.GlideSeconds) this.glide = null;
    } else {
      c.position.copy(targetPos);
      c.quaternion.copy(targetQuat);
      c.fov = targetFov;
    }
    c.updateProjectionMatrix();
    return this.glide !== null;
  }
}
