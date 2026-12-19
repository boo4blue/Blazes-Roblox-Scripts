// Area banners (web only, open world step C): decides when "Entering <Area>" shows. The camera must stay in
// a named area for EnterSeconds before it counts as entered (so a ragged border does not flicker), and the
// same area is not announced again within RepeatSeconds. The plain forest and the clearing are never
// announced. Pure: the HUD (ui/areaBanner.ts) draws it.
import type { BannerTuning } from '../data/worldTypes';

export class AreaBannerWatch {
  private current: string | null = null;
  private candidate: string | null = null;
  private held = 0;
  private time = 0;
  private shown = new Map<string, number>();

  constructor(private t: BannerTuning) {}

  /** Area the camera is counted in now (null = none). */
  get area(): string | null {
    return this.current;
  }

  /** id: the area under the camera this frame. Returns the area to announce now, or null. */
  update(id: string | null, dt: number): string | null {
    this.time += dt;
    if (id !== this.candidate) {
      this.candidate = id;
      this.held = 0;
    } else this.held += dt;
    if (this.candidate === this.current || this.held < this.t.EnterSeconds) return null;
    this.current = this.candidate;
    if (!this.current) return null;
    const last = this.shown.get(this.current);
    if (last !== undefined && this.time - last < this.t.RepeatSeconds) return null;
    this.shown.set(this.current, this.time);
    return this.current;
  }
}
