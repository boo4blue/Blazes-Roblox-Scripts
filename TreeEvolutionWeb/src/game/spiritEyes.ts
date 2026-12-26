// Spirit Eyes (user 2026-12-06): while the player steers the Spirit Servant and the skill is on, every monster
// (wild or tamed) and resource object within range gets a name label. A monster's colour compares its level with
// hers (or with the body she holds): red when it is StrongerBy levels or more above, green when WeakerBy or
// more below, yellow between. Tamed ones also carry a tag (tamed / <Boss>'s crew / her servant). Unlocked by the
// 'eyes' upgrade in her menu; each level above 1 adds RangePerLevel m. A toggle with no cost. Numbers:
// spiritEyesTuning.json. Screen labels: ui/spiritEyesLabels.ts.
import { RESOURCE_IDS } from '../core/resourceLedger';
import type { SpiritEyesTuning } from '../data/spiritEyesTypes';
import type { Interactable } from './interactable';

export type EyesTone = 'stronger' | 'even' | 'weaker';

export interface EyesMark {
  it: Interactable;
  kind: 'creature' | 'resource';
  /** "Mire Toad Lv 4 · tamed · 23 m" / "Berry Bush · Nutrients 3.0 / 5 · 12 m" */
  text: string;
  color: string;
  distance: number;
}

export interface SpiritEyesHost {
  /** Level of the 'eyes' upgrade (0 = not bought). */
  upgradeLevel(): number;
  /** Her level, or the level of the body she holds. */
  viewerLevel(): number;
  /** Where she (or the body she holds) is; null when she is not in the world. */
  where(): { x: number; z: number } | null;
  /** Every object (creatures and resource objects among them). */
  all(): readonly Interactable[];
  /** The body she holds (never labelled). */
  holding(): Interactable | null;
  /** '' for a wild one, else "tamed" / "<Boss>'s crew" / "her servant". */
  tag(it: Interactable): string;
}

export interface SpiritEyesSave {
  on: boolean;
}

/** Strength colour of a monster of `level` seen by a viewer of `viewer`. */
export function toneFor(level: number, viewer: number, t: Pick<SpiritEyesTuning, 'StrongerBy' | 'WeakerBy'>): EyesTone {
  const d = level - viewer;
  if (d >= t.StrongerBy) return 'stronger';
  if (d <= -t.WeakerBy) return 'weaker';
  return 'even';
}

/** m she sees at this upgrade level (0 = locked). */
export function eyesRange(upgradeLevel: number, t: Pick<SpiritEyesTuning, 'BaseRange' | 'RangePerLevel'>): number {
  return upgradeLevel >= 1 ? t.BaseRange + t.RangePerLevel * (upgradeLevel - 1) : 0;
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toFixed(1);

export class SpiritEyes {
  private on = false;

  constructor(
    private h: SpiritEyesHost,
    readonly t: SpiritEyesTuning,
  ) {}

  get unlocked(): boolean {
    return this.h.upgradeLevel() >= 1;
  }

  /** On, and unlocked (a locked skill never shows labels). */
  get active(): boolean {
    return this.on && this.unlocked;
  }

  range(): number {
    return eyesRange(this.h.upgradeLevel(), this.t);
  }

  /** '' when it can be toggled. */
  block(): string {
    return this.unlocked ? '' : 'Buy Spirit Eyes in her menu (Upgrades)';
  }

  /** The button's detail text. */
  detail(): string {
    const why = this.block();
    if (why) return why;
    return this.on ? `On · ${this.range().toFixed(0)} m · tap to turn off` : `Off · sees ${this.range().toFixed(0)} m`;
  }

  /** Turns it on / off; the toast text. */
  toggle(): string {
    const why = this.block();
    if (why) return why;
    this.on = !this.on;
    return this.on ? `Spirit Eyes on: ${this.range().toFixed(0)} m` : 'Spirit Eyes off';
  }

  tone(level: number): EyesTone {
    return toneFor(level, this.h.viewerLevel(), this.t);
  }

  color(tone: EyesTone): string {
    const c = this.t.Colors;
    return tone === 'stronger' ? c.Stronger : tone === 'weaker' ? c.Weaker : c.Even;
  }

  /** What she sees now, nearest first (empty when off or not in the world). */
  scan(): EyesMark[] {
    if (!this.active) return [];
    const p = this.h.where();
    if (!p) return [];
    const range = this.range();
    const held = this.h.holding();
    const creatures: EyesMark[] = [];
    const resources: EyesMark[] = [];
    for (const it of this.h.all()) {
      if (it === held || !it.isAvailable()) continue;
      const d = it.horizontalDistanceFrom(p.x, p.z);
      if (d > range) continue;
      const name = it.definition?.DisplayName ?? it.id;
      if (it.isCreatureForm()) {
        if (it.getHealth() <= 0) continue;
        const lv = it.getLevel();
        const tag = this.h.tag(it);
        creatures.push({ it, kind: 'creature', text: `${name} Lv ${lv}${tag ? ` · ${tag}` : ''} · ${d.toFixed(0)} m`, color: this.color(this.tone(lv)), distance: d });
        continue;
      }
      const kinds = RESOURCE_IDS.filter((r) => it.capacity(r) > 0);
      if (!kinds.length || kinds.every((r) => it.amount(r) <= 0)) continue;
      const amounts = kinds.map((r) => `${r === 'NatureEnergy' ? 'Nature Energy' : r} ${fmt(it.amount(r))} / ${fmt(it.capacity(r))}`).join(' · ');
      resources.push({ it, kind: 'resource', text: `${name} · ${amounts} · ${d.toFixed(0)} m`, color: this.t.Colors.Resource, distance: d });
    }
    const near = (a: EyesMark, b: EyesMark) => a.distance - b.distance || a.it.index - b.it.index;
    return [...creatures.sort(near).slice(0, this.t.MaxCreatureLabels), ...resources.sort(near).slice(0, this.t.MaxResourceLabels)];
  }

  toSave(): SpiritEyesSave {
    return { on: this.on };
  }

  restore(s: SpiritEyesSave | undefined): void {
    this.on = !!s?.on;
  }
}
