// Port of UTreeCameraComponent: crown-eye / canopy camera, smoothed on real time, with focus
// framing that steers the selected object to (FocusScreenX, FocusScreenY) on screen.
import * as THREE from 'three';
import { angleDeltaDeg, dragToLookDegrees, normalizeAngleDeg, smoothingAlpha } from '../core/lookMath';
import type { CameraTuning } from '../data/types';
import { Render } from '../config/webTuning';
import { UE_TO_M } from '../wasm/coreBridge';

export type CameraMode = 'eye' | 'canopy';

const DEG = Math.PI / 180;
const MAX_REAL_DT = 0.1;

/** Unreal yaw/pitch (degrees) -> unit direction in three space (see coreBridge axis swap). */
export function directionFromYawPitch(yawDeg: number, pitchDeg: number, out = new THREE.Vector3()): THREE.Vector3 {
  const y = yawDeg * DEG;
  const p = pitchDeg * DEG;
  return out.set(Math.cos(p) * Math.cos(y), Math.sin(p), Math.cos(p) * Math.sin(y));
}

export function yawPitchFromDirection(d: THREE.Vector3): [number, number] {
  const len = d.length() || 1;
  return [Math.atan2(d.z, d.x) / DEG, Math.asin(Math.min(Math.max(d.y / len, -1), 1)) / DEG];
}

/** Unreal horizontal FOV at the 16:9 reference -> three.js vertical FOV (degrees). */
export function verticalFov(horizontalDeg: number): number {
  return (2 * Math.atan(Math.tan((horizontalDeg * DEG) / 2) / Render.referenceAspect)) / DEG;
}

const smoothStep = (t: number) => {
  const x = Math.min(Math.max(t, 0), 1);
  return x * x * (3 - 2 * x);
};

export class CameraRig {
  mode: CameraMode = 'eye';
  sensitivity: number;
  invertY = false;
  private targetYaw: number;
  private targetPitch: number;
  private yaw: number;
  private pitch: number;
  private modeBlend = 0;
  private hasFocus = false;
  private readonly focusPoint = new THREE.Vector3();
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    private t: CameraTuning,
    private base: THREE.Vector3, // sapling root (three space)
    private crownTopLocal: THREE.Vector3,
  ) {
    this.sensitivity = t.DefaultSensitivity;
    this.targetYaw = this.yaw = t.StartYaw;
    this.targetPitch = t.StartPitch;
    this.clampTargetPitch();
    this.pitch = this.targetPitch;
    this.apply(0);
  }

  /** Saved camera orientation (yaw, pitch, mode). */
  get state(): { yaw: number; pitch: number; mode: CameraMode } {
    return { yaw: this.targetYaw, pitch: this.targetPitch, mode: this.mode };
  }

  restore(s: { yaw: number; pitch: number; mode: CameraMode }): void {
    this.mode = s.mode === 'canopy' ? 'canopy' : 'eye';
    this.modeBlend = this.mode === 'canopy' ? 1 : 0;
    this.targetYaw = this.yaw = normalizeAngleDeg(s.yaw);
    this.targetPitch = s.pitch;
    this.clampTargetPitch();
    this.pitch = this.targetPitch;
    this.apply(0);
  }

  addLookDrag(dx: number, dy: number, viewportHeight: number): void {
    const [dYaw, dPitch] = dragToLookDegrees(dx, dy, viewportHeight, {
      degreesPerScreenHeight: this.t.DegreesPerScreenHeight,
      sensitivity: this.sensitivity,
      invertY: this.invertY,
    });
    this.hasFocus = false; // the player looked around: stop steering toward the selection
    this.targetYaw = normalizeAngleDeg(this.targetYaw + dYaw);
    this.targetPitch += dPitch;
    this.clampTargetPitch();
  }

  setSensitivity(v: number): void {
    this.sensitivity = Math.min(Math.max(v, this.t.MinSensitivity), this.t.MaxSensitivity);
  }

  toggleMode(): void {
    this.mode = this.mode === 'eye' ? 'canopy' : 'eye';
    this.clampTargetPitch();
  }

  focusOn(p: [number, number, number]): void {
    this.hasFocus = true;
    this.focusPoint.set(...p);
  }

  updateFocusPoint(p: [number, number, number]): void {
    if (this.hasFocus) this.focusPoint.set(...p);
  }

  clearFocus(): void {
    this.hasFocus = false;
  }

  private clampTargetPitch(): void {
    const canopy = this.mode === 'canopy';
    const min = canopy ? this.t.CanopyMinPitch : this.t.EyeMinPitch;
    const max = canopy ? this.t.CanopyMaxPitch : this.t.EyeMaxPitch;
    this.targetPitch = Math.min(Math.max(this.targetPitch, min), max);
  }

  private pose(mode: CameraMode, yaw: number, pitch: number, out: THREE.Vector3): number {
    if (mode === 'eye') {
      // Pull back horizontally so the crown's own leaves frame the bottom of the view.
      const flat = directionFromYawPitch(yaw, 0, this.tmpB);
      out.copy(this.base).add(this.crownTopLocal);
      out.y += this.t.EyeHeightAboveCrown * UE_TO_M;
      out.addScaledVector(flat, -this.t.EyePullBack * UE_TO_M);
      return verticalFov(this.t.EyeFieldOfView);
    }
    const fwd = directionFromYawPitch(yaw, pitch, this.tmpB);
    out.copy(this.base);
    out.y += this.t.CanopyPivotHeight * UE_TO_M;
    out.addScaledVector(fwd, -this.t.CanopyDistance * UE_TO_M);
    return verticalFov(this.t.CanopyFieldOfView);
  }

  private updateFocusTarget(): void {
    // Angular offset between the screen centre and the framing point, measured with the live
    // projection (valid for any aspect ratio).
    const cam = this.camera;
    cam.updateMatrixWorld();
    const centre = this.tmpA.set(0, 0, 0.5).unproject(cam).sub(cam.position);
    const [cYaw, cPitch] = yawPitchFromDirection(centre);
    const frame = this.tmpA.set(this.t.FocusScreenX * 2 - 1, -(this.t.FocusScreenY * 2 - 1), 0.5).unproject(cam).sub(cam.position);
    const [fYaw, fPitch] = yawPitchFromDirection(frame);
    const offsetYaw = angleDeltaDeg(cYaw, fYaw);
    const offsetPitch = fPitch - cPitch;
    const [toYaw, toPitch] = yawPitchFromDirection(this.tmpA.copy(this.focusPoint).sub(cam.position));
    this.targetYaw = normalizeAngleDeg(toYaw - offsetYaw);
    this.targetPitch = toPitch - offsetPitch;
    this.clampTargetPitch();
  }

  /** Real (undilated) time: the camera stays smooth while the world is in slow motion. */
  update(rawRealDt: number): void {
    const dt = Math.min(Math.max(rawRealDt, 0), MAX_REAL_DT);
    if (this.hasFocus) this.updateFocusTarget();
    const a = smoothingAlpha(dt, this.hasFocus ? this.t.FocusSmoothing : this.t.RotationSmoothing);
    this.yaw = normalizeAngleDeg(this.yaw + angleDeltaDeg(this.yaw, this.targetYaw) * a);
    this.pitch += (this.targetPitch - this.pitch) * a;
    const modeTarget = this.mode === 'canopy' ? 1 : 0;
    this.modeBlend += (modeTarget - this.modeBlend) * smoothingAlpha(dt, this.t.ModeTransitionSmoothing);
    this.apply(smoothStep(this.modeBlend));
  }

  private apply(blend: number): void {
    const eye = new THREE.Vector3();
    const canopy = new THREE.Vector3();
    const eyeFov = this.pose('eye', this.yaw, this.pitch, eye);
    const canopyFov = this.pose('canopy', this.yaw, this.pitch, canopy);
    this.camera.position.lerpVectors(eye, canopy, blend);
    const dir = directionFromYawPitch(this.yaw, this.pitch, this.tmpA);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.camera.position.clone().add(dir));
    const fov = eyeFov + (canopyFov - eyeFov) * blend;
    if (Math.abs(this.camera.fov - fov) > 1e-4) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
