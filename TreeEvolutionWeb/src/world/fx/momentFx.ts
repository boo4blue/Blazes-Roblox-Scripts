// Effects for object-card actions (Analyze scan, Protect leaves + leaves circling a protected creature)
// and one-off moments (a creature levelling up, befriending, reviving, brewing essence, spending skill
// points). Recipes come from fxTuning.json (Cards, Shield, Moments); game code only reports what
// happened and where. Real time.
import type { FxTuning } from '../../data/fxTypes';
import type { NumberKind } from '../../ui/floatingNumbers';
import type { Point3 } from './treeFx';

const WORD_LIFT = 0.45; // m above the creature's centre for the "Lv N" word

export interface MomentFxHost {
  emit(recipe: string, x: number, y: number, z: number): number;
  number(text: string, kind: NumberKind, x: number, y: number, z: number): void;
  /** Creatures the tree is protecting right now: a stable key and where they are. */
  shielded(): (Point3 & { key: number })[];
}

export class MomentFx {
  private now = 0;
  private next = new Map<number, number>(); // shielded key -> real time of the next emission

  constructor(
    private t: FxTuning,
    private host: MomentFxHost,
  ) {}

  private emitAll(list: string[] | undefined, at: Point3): void {
    if (list) for (const r of list) this.host.emit(r, at.x, at.y, at.z);
  }

  /** An object-card action that succeeded (analyze, protect…), at the object. */
  card(id: string, at: Point3): void {
    this.emitAll(this.t.Cards[id], at);
  }

  /** A one-off moment (befriend, revive, brew, skill_spend…). */
  moment(id: string, at: Point3): void {
    this.emitAll(this.t.Moments[id], at);
  }

  /** A creature reached `level`: the level_up moment and a "Lv N" word above it. */
  levelUp(at: Point3, level: number): void {
    this.moment('level_up', at);
    this.host.number(`Lv ${level}`, 'info', at.x, at.y + WORD_LIFT, at.z);
  }

  update(realDt: number): void {
    this.now += realDt;
    const live = new Set<number>();
    for (const s of this.host.shielded()) {
      live.add(s.key);
      if (this.now < (this.next.get(s.key) ?? 0)) continue;
      this.next.set(s.key, this.now + this.t.Shield.Seconds);
      for (const r of this.t.Shield.Recipes) this.host.emit(r, s.x, s.y, s.z);
    }
    for (const key of [...this.next.keys()]) if (!live.has(key)) this.next.delete(key);
  }
}
