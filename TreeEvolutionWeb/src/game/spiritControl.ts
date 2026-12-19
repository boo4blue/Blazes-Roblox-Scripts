// Spirit Servant: the player steering her, through the Possession mode's camera, HUD and joystick
// (possessionMode.ts). No Mana, no distance limit. In her own body the buttons are her spirit skills and
// Possess (the nearest body she can take within reach); in a body they are that body's Attack and
// abilities, her InHost spirit skills and Release. In her own body: Fly / Land; in the air she flies where
// the camera looks (pitch up climbs, down dives, within ± Fly.LevelDeadzoneDeg she holds her height).
// Tap-to-act: a trip picked on the tap card (spiritAutoMove.ts) steers her until the joystick moves.
// While her storage holds anything, a Drop off button starts the trip back to the trunk (own body or a body).
// Spirit Eyes (game/spiritEyes.ts): a toggle in both, once bought in her menu.
// Passive (spiritBrain.ts): a toggle in both; it changes what she does on her own once she is let go.
import type { SpiritSkillId } from '../data/spiritTypes';
import type { AutoJob } from './spiritAutoMove';
import type { Interactable } from './interactable';
import type { PossessAction } from './possession';
import type { SpiritAutoMove } from './spiritAutoMove';
import type { SpiritEyes } from './spiritEyes';
import { nameOf, type SpiritServant } from './spiritServant';
import { shareText } from './spiritXp';

export interface SpiritControlHost {
  /** The body's own Attack / ability buttons (empty when none). */
  bodyActions(it: Interactable): PossessAction[];
  bodyAct(it: Interactable, id: string): string;
  energyText(it: Interactable): string;
  /** The trip that takes her storage to the trunk (null when nothing is carried). */
  dropOffJob?(): AutoJob | null;
  /** m from her (or the body she holds) to the trunk; NaN when unknown. */
  treeDistance?(): number;
  /** Name of open water (lake / stream) within her collect reach, or null. */
  waterNear?(): string | null;
  /** Her Spirit Eyes toggle (game/spiritEyes.ts); absent in tests without it. */
  eyes?: SpiritEyes;
}

const POSSESS = 'spirit:possess';
const RELEASE = 'spirit:release';
const SKILL = 'spirit:skill:';
const FLY = 'spirit:fly';
const DROP_OFF = 'spirit:dropoff';
const FILL = 'spirit:fill';
const DASH = 'spirit:dash';
const EYES = 'spirit:eyes';
const SHRINK = 'spirit:shrink';
const CLIMB = 'spirit:climb';
const PASSIVE = 'spirit:passive';

/** Passive switch texts (her card and the control HUD use the same words). */
export const PASSIVE_TEXT = {
  on: 'Passive · on',
  off: 'Passive · off',
  onDetail: 'Only fights back: leaves wild monsters alone',
  offDetail: 'Fights and hunts as her mode says',
  /** Shorter lines for the control HUD button. */
  hudOn: 'Only fights back',
  hudOff: 'Fights on her own',
};

/** The verb of the carry-back trip (spiritTapActs.ts / app.ts use the same words). */
export const DROP_OFF_VERB = 'Bring it to the tree';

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
    this.s.dash.stop();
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
   * take off first. In the air in her own body she flies along the camera: `pitchDeg` (up +) tilts the
   * move by `forward` (-1..1, the stick's forward part) up or down.
   */
  steer(x: number, z: number, dt: number, input = Math.hypot(x, z), pitchDeg = 0, forward = Math.hypot(x, z)): void {
    const a = this.auto;
    if (a?.active && input > this.s.t.Tap.CancelInput) {
      const j = a.current!;
      a.cancel(`Stopped: ${j.verb} → ${j.label}`);
    }
    if (!a?.active) {
      const p = this.s.host < 0 && this.s.flight.phase === 'air' ? flightPitch(pitchDeg, this.s.t.Fly.LevelDeadzoneDeg) : 0;
      this.s.setMove(x * Math.cos(p), z * Math.cos(p), forward * Math.sin(p));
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
    const eyes = this.h.eyes;
    if (eyes) out.push({ id: EYES, label: eyes.active ? 'Spirit Eyes · on' : 'Spirit Eyes', detail: eyes.detail(), icon: 'View', enabled: eyes.unlocked });
    out.push({ id: PASSIVE, label: s.passive ? PASSIVE_TEXT.on : PASSIVE_TEXT.off, detail: s.passive ? PASSIVE_TEXT.hudOn : PASSIVE_TEXT.hudOff, icon: 'Protect', enabled: true });
    const carried = s.store.total;
    if (carried > 0 && this.h.dropOffJob) {
      const d = this.h.treeDistance?.() ?? NaN;
      const going = this.auto?.active && this.auto.current?.verb === DROP_OFF_VERB;
      out.push({
        id: DROP_OFF,
        label: 'Drop off',
        detail: `${carried.toFixed(1)} carried${Number.isFinite(d) ? ` · ${d.toFixed(0)}\u00a0m to the tree` : ''}${going ? ' · on the way' : ''}`,
        icon: 'NatureEnergy',
        enabled: !s.faded && !going,
      });
    }
    const water = this.h.waterNear?.() ?? null;
    if (water) {
      const amt = s.store.amount('Water');
      const cap = s.store.capacity('Water');
      const up = !h && s.flight.airborne;
      out.push({ id: FILL, label: 'Fill up', detail: `${water} · ${up ? 'land first' : `Water ${amt.toFixed(1)} / ${cap.toFixed(0)}`}`, icon: 'Water', enabled: !s.faded && !up && s.store.room('Water') > 0 });
    }
    if (h) out.push({ id: RELEASE, label: 'Release', detail: `Leave the ${nameOf(h)}`, icon: 'Close', enabled: true });
    else {
      const f = s.flight;
      const F = s.t.Fly;
      const T = s.dashNumbers();
      const dashWhy = s.dashBlock();
      out.push({
        id: DASH,
        label: 'Dash',
        detail: dashWhy || `×${+T.speed.toFixed(2)}\u00a0speed for ${T.seconds}\u00a0s · ${+T.cooldown.toFixed(2)}\u00a0s cooldown`,
        icon: 'View',
        enabled: !dashWhy,
      });
      const u = s.under;
      out.push({
        id: FLY,
        label: f.airborne ? 'Land' : 'Fly',
        detail: f.airborne ? `${f.height.toFixed(1)}\u00a0m up · look up / down to climb / dive` : u.under ? 'Not underground: climb out first' : `Take off to ${F.CruiseHeight}\u00a0m · ×${F.SpeedMultiplier}\u00a0speed`,
        icon: 'Mana',
        enabled: !s.faded && !u.under,
      });
      const U = s.t.Under;
      out.push({
        id: SHRINK,
        label: u.shrunk ? 'Grow' : 'Shrink',
        detail: u.shrunk ? `Back to full size · ${(u.height(s.bodyScale(), false)).toFixed(2)}\u00a0m tall` : `×${U.ShrinkScale}\u00a0size (${u.height(s.bodyScale(), true).toFixed(2)}\u00a0m) · ×${U.ShrinkSpeedScale}\u00a0speed · fits thin tunnels`,
        icon: 'View',
        enabled: !s.faded,
      });
      if (u.under) {
        const spot = u.climbSpot(s.x, s.z, s.bodyScale());
        out.push({ id: CLIMB, label: 'Climb out', detail: spot ? 'Up onto the rim of the opening' : `No opening over her · ${u.depth(s.x, s.z).toFixed(1)}\u00a0m down`, icon: 'Close', enabled: !!spot });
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
    if (id === SHRINK) return s.shrink();
    if (id === CLIMB) return s.climbOut();
    if (id === EYES) return this.h.eyes?.toggle() ?? '';
    if (id === PASSIVE) {
      s.setPassive(!s.passive);
      return s.passive ? 'Passive on: she only fights back' : 'Passive off';
    }
    if (id === DASH) {
      this.auto?.cancel(); // a dash is the player steering
      return s.dashNow();
    }
    if (id === DROP_OFF) {
      const j = this.h.dropOffJob?.() ?? null;
      if (!j || !this.auto) return 'She carries nothing';
      this.auto.start(j);
      return '';
    }
    if (id === FILL) {
      const water = this.h.waterNear?.() ?? null;
      if (!water) return 'No water in reach';
      if (!h && s.flight.airborne) return 'Land first';
      const room = s.store.room('Water');
      if (room <= 0) return 'Her Water is full';
      s.store.add('Water', room);
      return `Filled up at ${water}: +${room.toFixed(1)} Water`;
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
      line = `${servant} · ${shareText(s.share)}`;
    } else {
      const u = s.under;
      const air = s.flight.airborne || s.flight.height > 0 ? `Flying · ${s.flight.height.toFixed(1)} m up` : u.under ? `Underground · ${u.depth(s.x, s.z).toFixed(1)} m down` : 'On the ground';
      const small = u.shrunk ? ` · shrunk ×${s.t.Under.ShrinkScale}` : '';
      line = `${air}${small} · no Mana cost · any distance`;
    }
    let warn = '';
    if (s.faded) warn = `Faded · re-forms in ${s.reformIn().toFixed(0)} s`;
    else if (!h && s.health < s.maxHealth() * s.t.Brain.WardHealthFraction) warn = 'Low health: she fades at 0 and re-forms at the tree';
    return { title, line, warn };
  }
}

/** Camera pitch (degrees, up +) → flight tilt (radians): 0 within ± deadzone, then the rest of the angle. */
export function flightPitch(pitchDeg: number, deadzoneDeg: number): number {
  const a = Math.abs(pitchDeg);
  if (!Number.isFinite(a) || a <= deadzoneDeg) return 0;
  return (Math.sign(pitchDeg) * Math.min(a - deadzoneDeg, 89) * Math.PI) / 180;
}

/** World seconds as "1.2 days" / "14 min". */
export function formatWorld(seconds: number, daySeconds = 0): string {
  if (daySeconds > 0 && seconds >= daySeconds) return `${(seconds / daySeconds).toFixed(1)} days`;
  if (seconds >= 60) return `${Math.ceil(seconds / 60)} min`;
  return `${Math.ceil(seconds)} s`;
}
