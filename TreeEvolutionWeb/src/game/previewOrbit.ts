// Camera state of the evolution screen's 3D preview (Advanced Tree Evolution part 5): turn (yaw),
// tilt (pitch) and zoom. Dragging turns and tilts it; pinch / wheel zoom it (clamped); while nobody
// touches it, it turns slowly on its own, picking up again SpinResumeSeconds after the last touch.
// Pure (no three.js): world/treePreview.ts places the camera from yaw / pitch / zoom.
import type { PreviewTuning } from '../data/formTypes';

const DEG = Math.PI / 180;

export class PreviewOrbit {
  /** Radians. */
  yaw = 0;
  /** Radians (positive = camera above the look-at point). */
  pitch: number;
  /** Multiplies the framing distance. */
  zoom = 1;
  private idle: number;
  private holding = false;

  constructor(private t: PreviewTuning) {
    this.pitch = t.StartPitchDeg * DEG;
    this.idle = t.SpinResumeSeconds; // spins from the start
  }

  /** True while the auto-spin is turning it. */
  get spinning(): boolean {
    return !this.holding && this.idle >= this.t.SpinResumeSeconds;
  }

  /** A finger / mouse is down on the preview (stops the spin until released + the resume delay). */
  hold(down: boolean): void {
    this.holding = down;
    this.idle = 0;
  }

  /** Drag by (dx, dy) screen pixels: right turns the tree right, down tilts the camera up. */
  drag(dx: number, dy: number): void {
    this.idle = 0;
    this.yaw -= dx * this.t.DragDegPerPixel * DEG;
    this.pitch = Math.min(Math.max(this.pitch + dy * this.t.DragDegPerPixel * DEG, this.t.PitchMinDeg * DEG), this.t.PitchMaxDeg * DEG);
  }

  /** Multiplies the zoom (pinch: new finger gap ÷ old → pass old ÷ new so spreading zooms in). */
  zoomBy(factor: number): void {
    if (!(factor > 0) || !Number.isFinite(factor)) return;
    this.idle = 0;
    this.zoom = Math.min(Math.max(this.zoom * factor, this.t.ZoomMin), this.t.ZoomMax);
  }

  /** Mouse wheel: positive deltaY (scroll down) zooms out. */
  wheel(deltaY: number): void {
    if (deltaY === 0) return;
    this.zoomBy(deltaY > 0 ? 1 + this.t.WheelZoomPerNotch : 1 / (1 + this.t.WheelZoomPerNotch));
  }

  /** Back to the starting angle and zoom (keeps the turn so it does not jump). */
  resetView(): void {
    this.pitch = this.t.StartPitchDeg * DEG;
    this.zoom = 1;
  }

  /** Real seconds. */
  update(dt: number): void {
    if (this.holding) return;
    this.idle += dt;
    if (this.spinning) this.yaw += this.t.AutoSpinDegPerSecond * DEG * dt;
  }
}
