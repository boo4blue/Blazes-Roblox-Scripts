// Turns game events into visuals: ability bursts, trails and body motions, hit / heal numbers and
// flashes, and effects on creatures in a state (drowsy, stunned, asleep, underground, soaring).
// Recipes and timings come from fxTuning.json; game code only reports what happened.
import type { AbilityDef, AbilityId } from '../../data/beastTypes';
import type { FxTuning } from '../../data/fxTypes';
import type { Interactable } from '../../game/interactable';
import type { NumberKind } from '../../ui/floatingNumbers';
import type { EmitOptions } from './particlePool';

export interface FxBody {
  root: { position: { x: number; y: number; z: number } };
  playMotion(def: FxTuning['Motions'][string], dx?: number, dz?: number): void;
  flash(color: [number, number, number], seconds: number, strength: number): void;
}

export interface FxHost {
  emit(recipe: string, x: number, y: number, z: number, o?: EmitOptions): number;
  number(text: string, kind: NumberKind, x: number, y: number, z: number): void;
  body(it: Interactable): FxBody | null;
  /** Living creatures in the world (not away). */
  creatures(): Interactable[];
  abilities(it: Interactable): AbilityDef[];
  isActive(it: Interactable, id: AbilityId): boolean;
  drowsy(it: Interactable): boolean;
  stunned(it: Interactable): boolean;
  underground(it: Interactable): boolean;
  soaring(it: Interactable): boolean;
}

interface Pending {
  it: Interactable;
  damage: number;
  heal: number;
  since: number; // real time of the first part
}

type StateId = keyof FxTuning['States'];

const HEAD_LIFT = 0.2; // m above the selection centre for stars / z's
const INFO_LIFT = 0.35; // m above the centre for state words
const STACK_LIFT = 0.25; // m: a heal shown with a hit goes above its number

/** "1.3", or two decimals for small numbers. */
export function fmtAmount(n: number): string {
  return n >= 0.995 ? n.toFixed(1) : n.toFixed(2);
}

export class FxDirector {
  private now = 0;
  private pending = new Map<number, Pending>();
  private timers = new Map<string, number>(); // `${index}:${what}` -> real time of the next emission
  private underground = new Set<number>();
  private stunnedSet = new Set<number>();

  constructor(
    private t: FxTuning,
    private host: FxHost,
  ) {}

  /** Hooks a creature's hurt / healed events. */
  attach(it: Interactable): void {
    it.events.hurt = (dealt, killed) => this.hurt(it, dealt, killed);
    it.events.healed = (amount) => this.healed(it, amount);
  }

  private emitAll(list: string[], x: number, y: number, z: number, o?: EmitOptions): void {
    for (const r of list) this.host.emit(r, x, y, z, o);
  }

  private feet(it: Interactable): { x: number; y: number; z: number } | null {
    const b = this.host.body(it);
    return b ? { x: b.root.position.x, y: b.root.position.y, z: b.root.position.z } : null;
  }

  /** An ability used by `it`, centred on (x, y, z) (the target for Kick). */
  ability(def: AbilityDef, it: Interactable, x: number, y: number, z: number, radius: number): void {
    const a = this.t.Abilities[def.Id];
    if (!a) return;
    const scale = { radiusScale: def.FxRadius > 0 ? radius / def.FxRadius : 1 };
    this.emitAll(a.Burst, x, y, z, scale);
    const f = this.feet(it);
    if (!f) return;
    this.emitAll(a.User, f.x, f.y, f.z, { dirX: x - f.x, dirZ: z - f.z });
    const m = a.Motion ? this.t.Motions[a.Motion] : null;
    if (m) this.host.body(it)?.playMotion(m, x - f.x, z - f.z);
  }

  hurt(it: Interactable, dealt: number, killed: boolean): void {
    const [x, y, z] = it.focusPoint();
    this.emitAll(this.t.Events.hit, x, y, z);
    const b = this.host.body(it);
    const hf = this.t.HitFlash;
    b?.flash(hf.Damage, hf.Seconds, hf.Strength);
    if (!killed) b?.playMotion(this.t.Motions.flinch);
    this.part(it).damage += dealt;
    if (killed) {
      this.emitAll(this.t.Events.kill, x, y, z);
      this.flush(it.index);
    }
  }

  healed(it: Interactable, amount: number): void {
    this.part(it).heal += amount;
  }

  private part(it: Interactable): Pending {
    let p = this.pending.get(it.index);
    if (!p) {
      p = { it, damage: 0, heal: 0, since: this.now };
      this.pending.set(it.index, p);
    }
    return p;
  }

  /** Shows the summed number(s) for one creature. */
  private flush(index: number): void {
    const p = this.pending.get(index);
    if (!p) return;
    this.pending.delete(index);
    const [x, y, z] = p.it.focusPoint();
    if (p.damage > 0) this.host.number(`−${fmtAmount(p.damage)}`, 'damage', x, y, z);
    if (p.heal >= this.t.Numbers.MinHeal) {
      this.host.number(`+${fmtAmount(p.heal)}`, 'heal', x, y + (p.damage > 0 ? STACK_LIFT : 0), z);
      this.emitAll(this.t.Events.heal, x, y, z);
      const hf = this.t.HitFlash;
      this.host.body(p.it)?.flash(hf.Heal, hf.Seconds, hf.Strength);
    }
  }

  /** `true` once every `seconds` per key. */
  private every(key: string, seconds: number): boolean {
    const next = this.timers.get(key) ?? 0;
    if (this.now < next) return false;
    this.timers.set(key, this.now + seconds);
    return true;
  }

  private state(it: Interactable, id: StateId, x: number, y: number, z: number): void {
    const s = this.t.States[id];
    if (this.every(`${it.index}:${id}`, s.Seconds)) this.host.emit(s.Recipe, x, y, z);
  }

  /** Real time: numbers due, trails, states and transitions (coming out of the ground, stunned). */
  update(realDt: number): void {
    this.now += realDt;
    for (const [i, p] of this.pending) if (this.now - p.since >= this.t.Numbers.MergeSeconds) this.flush(i);
    for (const it of this.host.creatures()) {
      const f = this.feet(it);
      if (!f) continue;
      const [cx, cy, cz] = it.focusPoint();
      // Trails of abilities in effect.
      for (const def of this.host.abilities(it)) {
        const a = this.t.Abilities[def.Id];
        if (!a?.Trail.length || !this.host.isActive(it, def.Id)) continue;
        if (this.every(`${it.index}:trail:${def.Id}`, a.TrailSeconds)) this.emitAll(a.Trail, f.x, f.y, f.z);
      }
      // Underground, and coming out.
      const under = this.host.underground(it);
      if (under) {
        this.underground.add(it.index);
        this.state(it, 'underground', f.x, f.y, f.z);
      } else if (this.underground.delete(it.index)) {
        this.emitAll(this.t.Events.emerge, f.x, f.y, f.z);
        this.host.body(it)?.playMotion(this.t.Motions.emerge);
      }
      if (this.host.soaring(it)) this.state(it, 'soaring', cx, cy, cz);
      const drowsy = this.host.drowsy(it);
      const stunned = this.host.stunned(it);
      if (stunned && !this.stunnedSet.has(it.index)) {
        this.stunnedSet.add(it.index);
        this.host.number(drowsy ? 'Asleep' : 'Stunned', 'info', cx, cy + INFO_LIFT, cz);
      } else if (!stunned) this.stunnedSet.delete(it.index);
      if (stunned) this.state(it, drowsy ? 'asleep' : 'stunned', cx, cy + HEAD_LIFT, cz);
      else if (drowsy) this.state(it, 'drowsy', cx, cy, cz);
    }
  }

  get pendingCount(): number {
    return this.pending.size;
  }
}
