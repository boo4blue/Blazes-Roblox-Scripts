// Spirit Servant: the player steering her, through the Possession mode's camera, HUD and joystick
// (possessionMode.ts). No Mana, no distance limit. In her own body the buttons are her spirit skills and
// Possess (the nearest body she can take within reach); in a body they are that body's Attack and
// abilities, her InHost spirit skills and Release. In her own body: Fly / Land, and Rise / Descend while flying.
// Tap-to-act: a trip picked on the tap card (spiritAutoMove.ts) steers her until the joystick moves.
import type { SpiritSkillId } from '../data/spiritTypes';
import type { Interactable } from './interactable';
import type { PossessAction } from './possession';
import type { SpiritAutoMove } from './spiritAutoMove';
import { nameOf, type SpiritServant } from './spiritServant';
import { shareText } from './spiritXp';

export interface SpiritControlHost {
  /** The body's own Attack / ability buttons (empty when none). */
  bodyActions(it: Interactable): PossessAction[];
  bodyAct(it: Interactable, id: string): string;
  energyText(it: Interactable): string;
  /** What she carries for the tree ('' when nothing). */
  carryText?(): string;
}

const POSSESS = 'spirit:possess';
const RELEASE = 'spirit:release';
const SKILL = 'spirit:skill:';
const FLY = 'spirit:fly';
const RISE = 'spirit:rise';
const DESCEND = 'spirit:descend';

export class SpiritLink {
  constructor(
    private s: SpiritServant,
    private h: SpiritControlHost,
    /** The tap-to-act trip (null in tests without one). */
    readonly auto: SpiritAutoMove | null = null,
  ) {}

  get active(): boolean {
    return this.s.controlled;
  }

  /** '' when the player can take her over. */
  block(): string {
    if (!this.s.summoned) return 'Summon the Spirit Servant first';
    if (this.s.faded) return `She is re-forming: ${this.s.reformIn().toFixed(0)} s`;
    return '';
  }

  begin(): string {
    const why = this.block();
    if (why) return why;
    this.s.controlled = true;
    this.s.goal = null;
    this.s.setMove(0, 0);
    return '';
  }

  end(): void {
    this.auto?.cancel();
    this.s.controlled = false;
    this.s.setMove(0, 0);
  }

  /** Joystick direction in world space (length 0..1). */
  move(x: number, z: number): void {
    this.s.setMove(x, z);
  }

  /**
   * World time, each frame while the player steers her: the joystick (x, z) moves her; any stick input
   * (`input` 0..1, turning too) cancels a tap trip; with none the trip steers. Far trips in her own body
   * take off first.
   */
  steer(x: number, z: number, dt: number, input = Math.hypot(x, z)): void {
    const a = this.auto;
    if (a?.active && input > this.s.t.Tap.CancelInput) {
      const j = a.current!;
      a.cancel(`Stopped: ${j.verb} → ${j.label}`);
    }
    if (!a?.active) {
      this.s.setMove(x, z);
      return;
    }
    const d = a.tick(dt, this.s.position());
    if (a.active && a.state === 'go' && this.s.host < 0 && !this.s.flight.airborne && Number.isFinite(a.distance) && a.distance > this.s.t.Fly.AutoFlyDistance) this.s.fly(true);
    this.s.setMove(d.x, d.z);
  }

  /** The nearest body she could take right now, and why not (closest one when none can be). */
  private nearestBody(): { it: Interactable | null; why: string } {
    const me = this.s.position();
    if (!me) return { it: null, why: 'No body' };
    let best: Interactable | null = null;
    let bestD = Infinity;
    let fallback = '';
    for (const c of this.s.bodiesNear(me.x, me.z, this.s.t.Brain.HuntRadius)) {
      const why = this.s.possessBlock(c);
      const p = this.s.facts(c).distance;
      if (!why && p < bestD) {
        bestD = p;
        best = c;
      } else if (why && !fallback && p <= this.s.t.Possess.Reach) fallback = `${nameOf(c)}: ${why}`;
    }
    return { it: best, why: best ? '' : fallback || `Nothing within ${this.s.t.Possess.Reach} m` };
  }

  actions(): PossessAction[] {
    const s = this.s;
    const out: PossessAction[] = [];
    const h = s.hostIt();
    if (h) out.push(...this.h.bodyActions(h));
    for (const k of s.skillList()) {
      const why = s.skillBlock(k.Id);
      out.push({ id: SKILL + k.Id, label: k.Name, detail: why || s.skillDetail(k.Id), icon: k.Icon, enabled: !why });
    }
    if (h) out.push({ id: RELEASE, label: 'Release', detail: `Leave the ${nameOf(h)}`, icon: 'Close', enabled: true });
    else {
      const f = s.flight;
      const F = s.t.Fly;
      out.push({
        id: FLY,
        label: f.airborne ? 'Land' : 'Fly',
        detail: f.airborne ? `${f.height.toFixed(1)} m up · ×${F.SpeedMultiplier} speed` : `Fly at ${f.cruise.toFixed(1)} m · ×${F.SpeedMultiplier} speed`,
        icon: 'Mana',
        enabled: !s.faded,
      });
      if (f.airborne) {
        out.push({ id: RISE, label: 'Rise', detail: f.cruise < F.MaxHeight ? `To ${Math.min(F.MaxHeight, f.cruise + F.HeightStep).toFixed(1)} m` : `Highest (${F.MaxHeight} m)`, icon: 'View', enabled: f.cruise < F.MaxHeight });
        out.push({ id: DESCEND, label: 'Descend', detail: f.cruise > F.MinHeight ? `To ${Math.max(F.MinHeight, f.cruise - F.HeightStep).toFixed(1)} m` : `Lowest (${F.MinHeight} m)`, icon: 'Nutrients', enabled: f.cruise > F.MinHeight });
      }
      const n = this.nearestBody();
      out.push({ id: POSSESS, label: 'Possess', detail: n.it ? nameOf(n.it) : n.why, icon: 'Animal', enabled: !!n.it });
    }
    return out;
  }

  act(id: string): string {
    const s = this.s;
    const h = s.hostIt();
    if (id === RELEASE) {
      s.release();
      return '';
    }
    if (id === POSSESS) {
      const n = this.nearestBody();
      return n.it ? s.possess(n.it) : n.why;
    }
    if (id === FLY) return s.fly(!s.flight.airborne);
    if (id === RISE || id === DESCEND) {
      s.flight.adjust(id === RISE ? 1 : -1);
      return '';
    }
    if (id.startsWith(SKILL)) return s.useSkill(id.slice(SKILL.length) as SpiritSkillId);
    return h ? this.h.bodyAct(h, id) : '';
  }

  status(): { title: string; line: string; warn: string } {
    const s = this.s;
    const h = s.hostIt();
    const doing = this.auto?.text() ?? '';
    const title = (h ? `Spirit in the ${nameOf(h)}` : `Spirit Servant · Lv ${s.level}`) + (doing ? ` · ${doing}` : '');
    let line: string;
    if (h) {
      const left = s.servantIn();
      const servant = s.servants.has(h.index) ? 'her servant' : `servant in ${formatWorld(left, s.daySeconds())}`;
      line = `Health ${h.getHealth().toFixed(1)} / ${h.maxHealth().toFixed(1)} · ${servant}\n${this.h.energyText(h)} · ${shareText(s.share)}`;
    } else {
      const st = s.stats();
      const shield = s.shieldLeft();
      const air = s.flight.airborne || s.flight.height > 0 ? `Flying · ${s.flight.height.toFixed(1)} m up` : 'On the ground';
      line = `Health ${s.health.toFixed(1)} / ${st.maxHealth.toFixed(1)}${shield > 0 ? ` · shield ${shield.toFixed(1)}` : ''} · XP ${Math.floor(s.xp)} / ${s.t.Level.XpPerLevel}\n${air} · no Mana cost · any distance`;
    }
    const carry = this.h.carryText?.() ?? '';
    if (carry) line += `\n${carry}`;
    let warn = '';
    if (s.faded) warn = `Faded · re-forms in ${s.reformIn().toFixed(0)} s`;
    else if (!h && s.health < s.maxHealth() * s.t.Brain.WardHealthFraction) warn = 'Low health: she fades at 0 and re-forms at the tree';
    return { title, line, warn };
  }
}

/** World seconds as "1.2 days" / "14 min". */
export function formatWorld(seconds: number, daySeconds = 0): string {
  if (daySeconds > 0 && seconds >= daySeconds) return `${(seconds / daySeconds).toFixed(1)} days`;
  if (seconds >= 60) return `${Math.ceil(seconds / 60)} min`;
  return `${Math.ceil(seconds)} s`;
}
