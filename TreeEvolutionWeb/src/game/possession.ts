// Step 6b: Possession and Shared Sight (beast powers). Possession lets the player drive one friendly
// creature (move, eat fruit, drink at a pond, attack); Shared Sight only looks through its eyes while
// its own AI keeps going. Both cost Mana every second: more for stronger creatures and the farther the
// creature is from the trunk. You snap back to the tree when the Mana runs out, when the creature is
// lost (it died, left, stopped being friendly) and, for Possession, when it is badly hurt: a possessed
// creature can be hurt (its friend guard is off), but a hit never takes it below SnapHealthFraction,
// so you always return before it would die, and it flees.
// Only one link at a time: return to the tree before possessing or watching another creature.
// Pure logic: the camera, HUD and input live in possessionMode.ts.
import { isAreaFlyer } from '../data/areaLifeTypes';
import type { PossessionTuning, PowerId } from '../data/beastTypes';
import type { IconName } from '../data/types';
import type { DriveInput } from '../world/creature';
import type { Interactable } from './interactable';

export type LinkKind = 'possess' | 'sight';
export type EndReason = 'return' | 'mana' | 'hurt' | 'lost';
/** 'eat' | 'drink' | 'attack', or a creature ability id (Step 6c). */
export type PossessActionId = string;

export const LINK_POWER: Record<LinkKind, PowerId> = { possess: 'possession', sight: 'shared_sight' };

const MOTH_ID = 'animal_glowmoth';
const MOVE_STOPS_DRINKING = 0.2; // joystick strength that walks away from the pond
const LOW_MANA_SECONDS = 5; // warn when the Mana lasts less than this

/** Mana per second for a link to a creature of `level` that is `distance` m from the trunk. */
export function linkDrain(t: PossessionTuning, kind: LinkKind, level: number, distance: number): number {
  const lv = Math.max(1, level);
  const base = kind === 'possess' ? t.DrainBase + t.DrainPerLevel * lv : t.SightDrainBase + t.SightDrainPerLevel * lv;
  return base * (1 + t.DrainPerMetre * Math.max(0, distance));
}

export interface PossessAction {
  id: PossessActionId;
  label: string;
  detail: string;
  icon: IconName;
  enabled: boolean;
}

/** Something a possessed creature can eat / drink from / attack right now. */
export interface FoodNear {
  label: string;
  eat(): void;
}
export interface PondNear {
  label: string;
  essence: number;
  /** Open water (lake / stream): no essence; drinking refills Stamina and Mana instead. */
  water?: boolean;
  /** Drinks for dt world seconds; false when it holds no essence. */
  sip(dt: number): boolean;
}
export interface SeenThing {
  label: string;
  x: number;
  z: number;
}

export interface PossessionHost {
  mana(): number;
  /** Takes `amount` Mana; false (nothing taken) when there is not enough. */
  spendMana(amount: number): boolean;
  hasPower(id: PowerId): boolean;
  isFriendly(it: Interactable): boolean;
  trunk(): { x: number; z: number };
  /** Where the creature is, or null when it has no body in the world. */
  where(it: Interactable): { x: number; y: number; z: number } | null;
  foodNear(it: Interactable, x: number, z: number, reach: number): FoodNear | null;
  pondNear(it: Interactable, x: number, z: number, reach: number): PondNear | null;
  preyNear(it: Interactable, x: number, z: number, reach: number): Interactable | null;
  /** One strike (respects cd.nextStrike); true when the prey died. */
  strike(it: Interactable, prey: Interactable, cd: { nextStrike: number }): boolean;
  /** Damage one strike deals to the prey (before its defence). */
  attackDamage(it: Interactable, prey: Interactable): number;
  /** Other things around (creatures, plants, rocks, ponds) for the Shared Sight label. */
  around(it: Interactable): SeenThing[];
  now(): number;
  /** Step 6c: buttons for the creature's abilities. */
  abilityActions?(it: Interactable): PossessAction[];
  /** Step 6c: uses one; returns a toast message ('' for none). */
  useAbility?(it: Interactable, id: string): string;
  /** Step 6c: its own Stamina / Mana line. */
  energyText?(it: Interactable): string;
}

export function creatureName(it: Interactable): string {
  const lv = it.getLevel();
  return `${it.definition?.DisplayName ?? 'creature'}${lv > 0 ? ` Lv ${lv}` : ''}`;
}

export class Possession {
  private link: { kind: LinkKind; it: Interactable } | null = null;
  private moveX = 0;
  private moveZ = 0;
  private cd = { nextStrike: 0 };
  /** True while the possessed creature drinks at a pond (Drink until you move or tap Stop). */
  drinking = false;
  /** Called after every end (Return, out of Mana, hurt, lost). */
  onEnd: (reason: EndReason, kind: LinkKind, it: Interactable) => void = () => {};

  constructor(
    readonly t: PossessionTuning,
    private h: PossessionHost,
  ) {}

  get active(): { kind: LinkKind; it: Interactable } | null {
    return this.link;
  }

  /** True for the creature the player drives (it can be hurt, see floor()). */
  isHost(it: Interactable): boolean {
    return this.link?.kind === 'possess' && this.link.it === it;
  }

  isMoth(it: Interactable): boolean {
    return it.id === MOTH_ID || isAreaFlyer(it.id);
  }

  /** m from the trunk (0 when it has no body). */
  distance(it: Interactable): number {
    const p = this.h.where(it);
    if (!p) return 0;
    const tr = this.h.trunk();
    return Math.hypot(p.x - tr.x, p.z - tr.z);
  }

  drainFor(kind: LinkKind, it: Interactable): number {
    return linkDrain(this.t, kind, it.getLevel(), this.distance(it));
  }

  /** Mana per second right now (0 when nothing is linked). */
  rate(): number {
    return this.link ? this.drainFor(this.link.kind, this.link.it) : 0;
  }

  private snapHealth(it: Interactable): number {
    return this.t.SnapHealthFraction * it.maxHealth();
  }

  /** '' when the link can start, otherwise why not. */
  block(kind: LinkKind, it: Interactable): string {
    const power = LINK_POWER[kind];
    if (!this.h.hasPower(power)) return kind === 'possess' ? 'Needs the Possession power' : 'Needs the Shared Sight power';
    if (!it.isCreatureForm() || !it.isAvailable() || !this.h.where(it)) return 'Only living creatures';
    if (it.away) return 'Away on an adventure';
    if (!this.h.isFriendly(it)) return 'Only friendly creatures';
    if (this.link) return 'Return to the tree first';
    if (kind === 'possess' && it.getHealth() <= this.snapHealth(it)) return 'Too hurt: heal it first';
    const need = this.drainFor(kind, it) * this.t.StartSeconds;
    if (this.h.mana() < need) return `Needs ${need.toFixed(1)} Mana`;
    return '';
  }

  start(kind: LinkKind, it: Interactable): string {
    const why = this.block(kind, it);
    if (why) return why;
    this.link = { kind, it };
    this.moveX = this.moveZ = 0;
    this.drinking = false;
    this.cd.nextStrike = 0;
    return '';
  }

  end(reason: EndReason): void {
    const l = this.link;
    if (!l) return;
    this.link = null;
    this.moveX = this.moveZ = 0;
    this.drinking = false;
    this.onEnd(reason, l.kind, l.it);
  }

  /** World direction the player pushes the possessed creature (length 0..1). */
  setMove(x: number, z: number): void {
    this.moveX = x;
    this.moveZ = z;
    if (this.drinking && Math.hypot(x, z) > MOVE_STOPS_DRINKING) this.drinking = false;
  }

  /** CreatureWorld.drive: player input for the possessed creature, null for every other one. */
  drive(it: Interactable): DriveInput | null {
    if (!this.isHost(it)) return null;
    const moth = this.isMoth(it);
    return { x: this.moveX, z: this.moveZ, speed: moth ? this.t.MothSpeed : this.t.HareSpeed, hover: this.t.MothHoverHeight, hopHz: this.t.HopHz };
  }

  /** Interactable.floor for the possessed creature: a hit stops here and sends you back. */
  floor(it: Interactable): number {
    return this.isHost(it) ? this.snapHealth(it) : 0;
  }

  /** World time: Mana drain, snap-back rules, drinking. */
  tick(worldDt: number): void {
    const l = this.link;
    if (!l) return;
    const it = l.it;
    if (!it.isCreatureForm() || !it.isAvailable() || it.away || !this.h.isFriendly(it) || !this.h.where(it)) {
      this.end('lost');
      return;
    }
    const cost = this.rate() * Math.max(worldDt, 0);
    if (cost > 0 && !this.h.spendMana(cost)) {
      this.end('mana');
      return;
    }
    if (l.kind === 'possess' && it.getHealth() <= this.snapHealth(it) + 1e-9) {
      this.end('hurt');
      return;
    }
    if (this.drinking) {
      const p = this.h.where(it)!;
      const pond = this.h.pondNear(it, p.x, p.z, this.t.ActionReach);
      if (!pond || !pond.sip(worldDt)) this.drinking = false;
    }
  }

  /** The action buttons while possessing (empty for Shared Sight). */
  actions(): PossessAction[] {
    const l = this.link;
    if (!l || l.kind !== 'possess') return [];
    const it = l.it;
    const p = this.h.where(it);
    if (!p) return [];
    const r = this.t.ActionReach;
    const food = this.h.foodNear(it, p.x, p.z, r);
    const pond = this.h.pondNear(it, p.x, p.z, r);
    const prey = this.h.preyNear(it, p.x, p.z, r);
    const wait = Math.max(0, this.cd.nextStrike - this.h.now());
    return [
      { id: 'eat', label: 'Eat', detail: food ? food.label : 'No fruit in reach', icon: 'Harvest', enabled: !!food },
      this.drinking
        ? { id: 'drink', label: 'Stop drinking', detail: pond ? (pond.water ? `${pond.label} · refills ST / MP` : `${pond.label} · essence ${pond.essence.toFixed(1)}`) : '', icon: 'Close', enabled: true }
        : {
            id: 'drink',
            label: 'Drink',
            detail: !pond ? 'No water in reach' : pond.water ? `${pond.label} · refills ST / MP` : pond.essence > 0 ? `${pond.label} · essence ${pond.essence.toFixed(1)}` : `${pond.label} holds no essence`,
            icon: 'Water',
            enabled: !!pond && (pond.water || pond.essence > 0),
          },
      {
        id: 'attack',
        label: 'Attack',
        detail: prey ? `${creatureName(prey)} · ${this.h.attackDamage(it, prey).toFixed(1)} dmg${wait > 0 ? ` · ${wait.toFixed(1)} s` : ''}` : 'No wild creature in reach',
        icon: 'Attack',
        enabled: !!prey && wait <= 0,
      },
      ...(this.h.abilityActions?.(it) ?? []),
    ];
  }

  /** Runs an action button; returns a message for a toast ('' for none). */
  act(id: PossessActionId): string {
    const l = this.link;
    if (!l || l.kind !== 'possess') return '';
    const it = l.it;
    const p = this.h.where(it);
    if (!p) return '';
    const r = this.t.ActionReach;
    if (id === 'eat') {
      const food = this.h.foodNear(it, p.x, p.z, r);
      if (!food) return 'No fruit in reach';
      food.eat(); // the feeding system writes its own message
      return '';
    }
    if (id === 'drink') {
      if (this.drinking) {
        this.drinking = false;
        return '';
      }
      const pond = this.h.pondNear(it, p.x, p.z, r);
      if (!pond) return 'Go to the edge of a pond or open water first';
      if (!pond.water && pond.essence <= 0) return `${pond.label} holds no essence`;
      this.drinking = true;
      this.moveX = this.moveZ = 0;
      return '';
    }
    if (id !== 'attack') return this.h.useAbility?.(it, id) ?? '';
    const prey = this.h.preyNear(it, p.x, p.z, r);
    if (!prey) return 'No wild creature in reach';
    if (this.h.now() < this.cd.nextStrike) return '';
    this.h.strike(it, prey, this.cd); // kills write their own message
    return '';
  }

  /** Shared Sight / Possession label: the nearest thing in view (within SightConeDeg of yawDeg), or ''. */
  seen(yawDeg: number): string {
    const l = this.link;
    if (!l) return '';
    const p = this.h.where(l.it);
    if (!p) return '';
    const fx = Math.cos((yawDeg * Math.PI) / 180);
    const fz = Math.sin((yawDeg * Math.PI) / 180);
    const cone = Math.cos((this.t.SightConeDeg * Math.PI) / 180);
    let best: SeenThing | null = null;
    let bestD = this.t.SightRadius;
    for (const s of this.h.around(l.it)) {
      const dx = s.x - p.x;
      const dz = s.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > bestD) continue;
      if (d > 1e-3 && (dx * fx + dz * fz) / d < cone) continue;
      bestD = d;
      best = s;
    }
    return best ? `${best.label} · ${bestD.toFixed(1)} m` : '';
  }

  /** HUD status: title, numbers line and a warning. */
  status(): { title: string; line: string; warn: string } {
    const l = this.link;
    if (!l) return { title: '', line: '', warn: '' };
    const it = l.it;
    const rate = this.rate();
    const mana = this.h.mana();
    const title = `${l.kind === 'possess' ? 'Possessing' : 'Shared Sight'} · ${creatureName(it)}`;
    const energy = this.h.energyText?.(it);
    const line = `Mana ${mana.toFixed(1)} · −${rate.toFixed(2)}/s · ${this.distance(it).toFixed(1)} m from the trunk${energy ? `\n${energy}` : ''}`;
    let warn = '';
    if (rate > 0 && mana < rate * LOW_MANA_SECONDS) warn = `Low Mana: ${(mana / rate).toFixed(0)} s left`;
    else if (l.kind === 'possess') {
      const hp = it.getHealth();
      const max = it.maxHealth();
      if (hp < max) warn = `Health ${hp.toFixed(1)} / ${max.toFixed(1)} · you return at ${this.snapHealth(it).toFixed(1)}`;
    }
    if (!warn && this.drinking) warn = 'Drinking…';
    return { title, line, warn };
  }
}
