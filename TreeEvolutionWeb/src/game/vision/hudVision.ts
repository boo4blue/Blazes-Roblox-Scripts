// HUD Vision glasses (phase B): which creature or villager the side menu is about. Only while the glasses are
// worn. A tap on a target opens its menu (and keeps it: looking elsewhere does not replace it). Keeping a target
// in the middle of the screen for LookSeconds opens its menu too. The menu closes when the target goes past
// MaxDistance, disappears, or the glasses come off. Closing with × does not reopen while you keep looking at the
// same target. Minimize collapses it to an arrow (ui/visionMenu.ts). Pure state; the app picks targets.
import type { VisionTuning } from '../../data/itemTypes';

export type VisionRef = { kind: 'creature'; index: number } | { kind: 'villager' };

export const visionKey = (r: VisionRef | null): string => (!r ? '' : r.kind === 'creature' ? `c${r.index}` : 'v');

export class HudVision {
  target: VisionRef | null = null;
  /** Opened by a tap (looking does not replace it). */
  byTap = false;
  minimized = false;
  tab = 'info';
  private lookKey = '';
  private lookTime = 0;

  constructor(private v: VisionTuning) {}

  get open(): boolean {
    return !!this.target;
  }

  /** A tap with the glasses on: opens that target's menu. False when nothing was hit (the tap is not used). */
  tap(ref: VisionRef | null): boolean {
    if (!ref) return false;
    this.show(ref, true);
    return true;
  }

  private show(ref: VisionRef, byTap: boolean): void {
    if (visionKey(ref) === visionKey(this.target)) {
      this.minimized = false;
      this.byTap = this.byTap || byTap;
      return;
    }
    this.target = ref;
    this.byTap = byTap;
    this.minimized = false;
    this.tab = 'info';
  }

  /**
   * Real time, each frame.
   * @param centre what sits in the middle of the screen (null = nothing)
   * @param distanceOf m from the player to a target, null when it is gone
   */
  update(dt: number, worn: boolean, centre: VisionRef | null, distanceOf: (r: VisionRef) => number | null): void {
    if (!worn) {
      this.close();
      this.lookKey = '';
      return;
    }
    if (this.target) {
      const d = distanceOf(this.target);
      if (d === null || d > this.v.MaxDistance) this.close();
    }
    const ck = visionKey(centre);
    if (ck && ck === this.lookKey) this.lookTime += dt;
    else {
      this.lookKey = ck;
      this.lookTime = ck ? dt : 0; // this frame counts too
    }
    if (!centre || this.lookTime < this.v.LookSeconds) return;
    if (this.target && (this.byTap || visionKey(this.target) === ck)) return;
    const d = distanceOf(centre);
    if (d !== null && d <= this.v.MaxDistance) this.show(centre, false);
  }

  close(): void {
    this.target = null;
    this.byTap = false;
    this.minimized = false;
    this.lookTime = -Infinity; // no reopening until you look away and back
  }

  minimize(): void {
    if (this.target) this.minimized = true;
  }

  expand(): void {
    this.minimized = false;
  }

  setTab(id: string): void {
    this.tab = id;
  }
}
