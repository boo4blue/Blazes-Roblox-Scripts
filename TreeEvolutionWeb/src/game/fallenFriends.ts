// Mortal friends: a friend killed by a creature leaves its body for BodyDays in-game days (the tree
// cannot absorb it). Within that time it can be revived where it lies for ReviveEssence Life Essence
// (in root reach, like Feed). It comes back at full health, LevelLossFraction of its levels lower (at
// least 1, never below Lv 1), still friendly, and weakened for WeakDays (WeakFactor health and
// attack). If the body fades first, the creature later respawns at home as a new wild one (app.ts
// forgets the bond then). World time throughout.
import type { FallenTuning } from '../data/beastTypes';
import type { Interactable } from './interactable';

export interface FallenHost {
  byIndex(i: number): Interactable | undefined;
  now(): number;
  /** World seconds in one in-game day (day + night). */
  daySeconds(): number;
  essence: { has(n: number): boolean; spend(n: number): boolean };
  inReach(it: Interactable): boolean;
  notify(text: string): void;
}

interface Fallen {
  level: number;
  until: number; // world time the body fades
  held: boolean; // the remains timeout has been set to `until`
}

export interface FallenSave {
  /** Fallen friends: level when it died, world seconds until the body fades. */
  f: Record<string, { lv: number; left: number }>;
  /** Weakened friends: world seconds left. */
  w: Record<string, number>;
}

export class FallenFriends {
  private fallen = new Map<number, Fallen>();
  private weak = new Map<number, number>(); // index -> world time the weakness ends

  constructor(
    private t: FallenTuning,
    private host: FallenHost,
  ) {}

  /** Weakened max health and blocks absorbing a fallen friend's body. Call once per creature. */
  attach(it: Interactable): void {
    it.healthScale = () => (this.isWeak(it) ? this.t.WeakFactor : 1);
    it.locked = () => (this.isFallen(it) ? 'A fallen friend: revive it instead' : '');
  }

  isFallen(it: Interactable): boolean {
    return this.fallen.has(it.index) && !it.isConsumed() && !it.isCreatureForm();
  }

  isWeak(it: Interactable): boolean {
    return (this.weak.get(it.index) ?? -1) > this.host.now();
  }

  /** Attack multiplier (weakened after a revive). */
  attackScale(it: Interactable): number {
    return this.isWeak(it) ? this.t.WeakFactor : 1;
  }

  /** Level after a revive. */
  revivedLevel(level: number): number {
    const lost = Math.max(1, Math.round(level * this.t.LevelLossFraction));
    return Math.max(1, level - lost);
  }

  private dayLength(): number {
    return Math.max(1, this.host.daySeconds());
  }

  /** A friend just died at `level` (call from its died event, while it is still friendly). */
  died(it: Interactable, level: number): void {
    this.weak.delete(it.index);
    this.fallen.set(it.index, { level, until: this.host.now() + this.t.BodyDays * this.dayLength(), held: false });
    const name = it.definition?.DisplayName ?? 'creature';
    this.host.notify(`Your ${name} Lv ${level} has fallen! Revive it with Life Essence within ${this.t.BodyDays} days`);
  }

  /** '' when it can be revived now, otherwise why not. */
  reviveBlock(it: Interactable): string {
    if (!this.isFallen(it)) return 'Only a fallen friend';
    if (!this.host.inReach(it)) return 'Out of root reach';
    if (!this.host.essence.has(this.t.ReviveEssence)) return `Needs ${this.t.ReviveEssence} Life Essence`;
    return '';
  }

  /** Button text. */
  reviveDetail(it: Interactable): string {
    const f = this.fallen.get(it.index);
    const lv = f ? this.revivedLevel(f.level) : 1;
    return `Back at Lv ${lv}, weakened ${this.t.WeakDays} days · ${this.t.ReviveEssence} Essence`;
  }

  revive(it: Interactable): { ok: boolean; message: string } {
    const why = this.reviveBlock(it);
    if (why) return { ok: false, message: why };
    const f = this.fallen.get(it.index)!;
    const lv = this.revivedLevel(f.level);
    this.host.essence.spend(this.t.ReviveEssence);
    this.fallen.delete(it.index);
    if (this.t.WeakDays > 0) this.weak.set(it.index, this.host.now() + this.t.WeakDays * this.dayLength());
    it.revive(lv); // full health of the weakened max
    const name = it.definition?.DisplayName ?? 'creature';
    return { ok: true, message: `Your ${name} lives again · Lv ${lv} · weakened for ${this.t.WeakDays} days` };
  }

  /** World time: keeps bodies around, notices bodies that faded and weakness that wore off. */
  tick(): void {
    const now = this.host.now();
    for (const [i, f] of this.fallen) {
      const it = this.host.byIndex(i);
      if (!it || it.isCreatureForm()) {
        this.fallen.delete(i);
        continue;
      }
      if (it.isConsumed()) {
        this.fallen.delete(i);
        this.host.notify(`The body of your ${it.definition?.DisplayName ?? 'creature'} returned to the soil`);
        continue;
      }
      if (!f.held) {
        it.holdRemains(f.until - now);
        f.held = true;
      }
    }
    for (const [i, until] of this.weak) {
      if (until > now) continue;
      this.weak.delete(i);
      const it = this.host.byIndex(i);
      if (it?.isCreatureForm()) this.host.notify(`Your ${it.definition?.DisplayName ?? 'creature'} has its strength back`);
    }
  }

  private days(seconds: number): string {
    return (Math.max(0, seconds) / this.dayLength()).toFixed(1);
  }

  /** Card line ('' = nothing to say). */
  note(it: Interactable): string {
    const f = this.fallen.get(it.index);
    if (f && this.isFallen(it)) return `Fallen friend · was Lv ${f.level} · body fades in ${this.days(f.until - this.host.now())} days`;
    if (this.isWeak(it)) {
      const pct = Math.round((1 - this.t.WeakFactor) * 100);
      return `Weakened (−${pct}% health and attack) · ${this.days(this.weak.get(it.index)! - this.host.now())} days left`;
    }
    return '';
  }

  /** A creature that came back as a new one (respawned) starts over. */
  forget(it: Interactable): void {
    this.fallen.delete(it.index);
    this.weak.delete(it.index);
  }

  toSave(): FallenSave {
    const now = this.host.now();
    const out: FallenSave = { f: {}, w: {} };
    for (const [i, f] of this.fallen) out.f[i] = { lv: f.level, left: Math.max(0, f.until - now) };
    for (const [i, until] of this.weak) if (until > now) out.w[i] = until - now;
    return out;
  }

  restore(s: FallenSave | undefined): void {
    this.fallen.clear();
    this.weak.clear();
    if (!s) return;
    const now = this.host.now();
    for (const [k, v] of Object.entries(s.f ?? {})) {
      const i = Number(k);
      if (!Number.isInteger(i) || !v || !Number.isFinite(v.lv) || !Number.isFinite(v.left)) continue;
      this.fallen.set(i, { level: Math.max(1, Math.round(v.lv)), until: now + Math.max(0, v.left), held: false });
    }
    for (const [k, left] of Object.entries(s.w ?? {})) {
      const i = Number(k);
      if (Number.isInteger(i) && Number.isFinite(left) && left > 0) this.weak.set(i, now + left);
    }
  }
}
