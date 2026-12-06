// Camera while controlling a root or branch: follows just behind the growing tip, looking where the
// player aims (an absolute view yaw / pitch). Right-side drags and joystick left / right turn the view;
// growing turns the limb toward it (aim), so the tip goes where you look. Every change of perspective (tree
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
  private viewYaw = 0;
  private viewPitch = 0;
  private targetViewYaw = 0;
  private targetViewPitch = 0;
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

  /** Looks along the limb's heading (a new limb is taken over). */
  resetLook(limb: Limb): void {
    this.viewYaw = this.targetViewYaw = limb.yaw;
    this.viewPitch = this.targetViewPitch = this.clampPitch(limb.pitch);
  }

  private clampPitch(p: number): number {
    const pr = this.t.LookPitchRangeDeg;
    return Math.min(Math.max(p, -pr), pr);
  }

  private turnBy(dYaw: number, dPitch: number): void {
    let y = this.targetViewYaw + dYaw;
    y -= Math.round(y / 360) * 360;
    // Keep the smoothed value on the same side of the wrap so it never spins the long way.
    this.viewYaw += y - this.targetViewYaw - dYaw;
    this.targetViewYaw = y;
    this.targetViewPitch = this.clampPitch(this.targetViewPitch + dPitch);
  }

  addLookDrag(dx: number, dy: number, viewportHeight: number, degreesPerScreenHeight: number, sensitivity: number, invertY: boolean): void {
    const [dYaw, dPitch] = dragToLookDegrees(dx, dy, viewportHeight, { degreesPerScreenHeight, sensitivity, invertY });
    this.turnBy(dYaw, dPitch);
  }

  /** Joystick left / right (and the desktop tilt keys) turn the view at the limb's turn rates. */
  turnView(turn: number, vertical: number, dt: number, yawRateDeg: number, pitchRateDeg: number): void {
    const c = (v: number) => Math.min(Math.max(v, -1), 1);
    if (turn === 0 && vertical === 0) return;
    this.turnBy(c(turn) * yawRateDeg * dt, c(vertical) * pitchRateDeg * dt);
  }

  /** Turns the view to look along (yaw, pitch) (auto-grow faces its target). */
  setView(yaw: number, pitch: number): void {
    this.turnBy(yaw - this.targetViewYaw - Math.round((yaw - this.targetViewYaw) / 360) * 360, this.clampPitch(pitch) - this.targetViewPitch);
  }

  /** Where the player aims (degrees): the limb grows toward it. */
  get aim(): { yaw: number; pitch: number } {
    return { yaw: this.targetViewYaw, pitch: this.targetViewPitch };
  }

  /** Desired follow pose for a limb tip (written into pos / quat). */
  private followPose(limb: Limb, outPos: THREE.Vector3, outQuat: THREE.Quaternion): void {
    const t = this.t;
    const tip = limb.tip();
    // A root out of the soil (user 2026-12-06) is followed like a branch, above the ground.
    const isRoot = limb.kind === 'root' && tip.y < this.ground(tip.x, tip.z);
    const dir = headingDirection(this.viewYaw, this.viewPitch, this.tmp);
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
    this.viewYaw += (this.targetViewYaw - this.viewYaw) * la;
    this.viewPitch += (this.targetViewPitch - this.viewPitch) * la;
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
