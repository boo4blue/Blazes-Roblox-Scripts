// Port of UTreeCameraComponent: crown-eye / canopy camera, smoothed on real time, with focus
// framing that steers the selected object to (FocusScreenX, FocusScreenY) on screen.
import * as THREE from 'three';
import { angleDeltaDeg, dragToLookDegrees, normalizeAngleDeg, smoothingAlpha } from '../core/lookMath';
import type { CameraTuning } from '../data/types';
import { lookInvertY, Render } from '../config/webTuning';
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
  // Advanced Tree Evolution part 4: the camera follows the tree's size, and a cinematic can take over.
  private sizeScale = 1;
  private targetSizeScale = 1;
  private readonly targetCrownTop = new THREE.Vector3();
  private sizeSmoothing = 0;
  private cinematic: { position: THREE.Vector3; lookAt: THREE.Vector3 } | null = null;
  private cinematicBlend = 0;
  private cinematicSmoothing = 0;
  private lastShot: { position: THREE.Vector3; lookAt: THREE.Vector3 } | null = null;

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    private t: CameraTuning,
    private base: THREE.Vector3, // sapling root (three space)
    private crownTopLocal: THREE.Vector3,
  ) {
    this.targetCrownTop.copy(crownTopLocal);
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
      invertY: lookInvertY(this.invertY), // drag up = look down (DragLook)
    });
    this.hasFocus = false; // the player looked around: stop steering toward the selection
    this.targetYaw = normalizeAngleDeg(this.targetYaw + dYaw);
    this.targetPitch += dPitch;
    this.clampTargetPitch();
  }

  /**
   * The tree changed size: eye height follows the new crown and the eye / canopy distances scale by
   * `scale`, eased with time constant `smoothing` (0 = at once, e.g. on load).
   */
  setTreeSize(crownTopLocal: THREE.Vector3, scale: number, smoothing: number): void {
    this.targetCrownTop.copy(crownTopLocal);
    this.targetSizeScale = scale;
    this.sizeSmoothing = smoothing;
    if (smoothing <= 0) {
      this.crownTopLocal.copy(crownTopLocal);
      this.sizeScale = scale;
      this.apply(this.mode === 'canopy' ? 1 : 0);
    }
  }

  get treeSizeScale(): number {
    return this.sizeScale;
  }

  /** A cinematic shot (position, look-at) the camera blends to; null blends back to play. */
  setCinematic(shot: { position: THREE.Vector3; lookAt: THREE.Vector3 } | null, smoothing: number): void {
    this.cinematic = shot ? { position: shot.position.clone(), lookAt: shot.lookAt.clone() } : null;
    this.cinematicSmoothing = smoothing;
  }

  get inCinematic(): boolean {
    return this.cinematic !== null || this.cinematicBlend > 1e-3;
  }

  /** Current yaw (degrees), for a cinematic to start from where the player looks. */
  get currentYaw(): number {
    return this.yaw;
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
      out.y += this.t.EyeHeightAboveCrown * UE_TO_M * this.sizeScale;
      out.addScaledVector(flat, -this.t.EyePullBack * UE_TO_M * this.sizeScale);
      return verticalFov(this.t.EyeFieldOfView);
    }
    const fwd = directionFromYawPitch(yaw, pitch, this.tmpB);
    out.copy(this.base);
    out.y += this.t.CanopyPivotHeight * UE_TO_M * this.sizeScale;
    out.addScaledVector(fwd, -this.t.CanopyDistance * UE_TO_M * this.sizeScale);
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
    const sa = smoothingAlpha(dt, this.sizeSmoothing);
    this.sizeScale += (this.targetSizeScale - this.sizeScale) * sa;
    this.crownTopLocal.lerp(this.targetCrownTop, sa);
    this.cinematicBlend += ((this.cinematic ? 1 : 0) - this.cinematicBlend) * smoothingAlpha(dt, this.cinematicSmoothing);
    if (!this.cinematic && this.cinematicBlend < 1e-3) this.cinematicBlend = 0;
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
    const look = this.camera.position.clone().add(dir);
    let fov = eyeFov + (canopyFov - eyeFov) * blend;
    const c = this.cinematicBlend;
    if (c > 0 && this.cinematic) this.lastShot = { position: this.cinematic.position.clone(), lookAt: this.cinematic.lookAt.clone() };
    if (c > 0 && this.lastShot) {
      // Blend both the place and the point looked at, so the turn into / out of the shot is smooth.
      this.camera.position.lerp(this.lastShot.position, c);
      look.lerp(this.lastShot.lookAt, c);
      fov += (canopyFov - fov) * c;
    }
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(look);
    if (Math.abs(this.camera.fov - fov) > 1e-4) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
