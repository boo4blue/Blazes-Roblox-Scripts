// Spirit Servant: the spirit girl summoned by the Spirit Servant power. She is a second body for the
// player: she has her own level, health and spirit skills, costs no Mana and may go anywhere.
//  - She cannot die: at 0 health she fades and re-forms at the trunk after Body.ReformSeconds.
//  - She can possess a weakened, lower-level or tamed creature (spiritHost.ts). Inside it she IS that
//    body (its level, stats, skills) plus HostShare of her own stats and her InHost spirit skills; the
//    body counts as friendly while she is in it. She stays until released. If the body dies she pops out
//    unhurt. After Possess.ServantDays in one body it becomes her servant (a friend of the tree).
//  - XP: a body she is in gets HostMultiplier × everything plus a passive trickle, split by her share
//    (spiritXp.ts); in her own body she gets SpiritBodyMultiplier of kill XP.
// Pure game logic: the 3D body is world/spiritBody.ts, her auto behaviour spiritBrain.ts, the player's
// control spiritControl.ts, her card ui/spiritCard.ts. World time throughout.
import type { SpiritMode, SpiritSkillDef, SpiritSkillId, SpiritTuning } from '../data/spiritTypes';
import { SPIRIT_MODES } from '../data/spiritTypes';
import type { DriveInput } from '../world/creature';
import type { CreatureLevelDef } from '../data/types';
import type { Interactable } from './interactable';
import { SpiritFlight, type FlightSave } from './spiritFlight';
import { SpiritDash } from './spiritDash';
import { SpiritUnder } from './spiritUnder';
import { SpiritCarry, type StoreSave } from './spiritCarry';
import { hostScale, possessBlock, servantSeconds } from './spiritHost';
import { addLevels, clampShare, spiritStats, splitHostXp, type SpiritStats } from './spiritXp';
import { SpiritProgress, type ProgressSave } from './spiritProgress';

export interface SpiritApi {
  now(): number;
  daySeconds(): number;
  trunk(): { x: number; z: number };
  /** m from the world centre she may go (0 = no limit). */
  worldRadius(): number;
  byIndex(i: number): Interactable | undefined;
  /** Living creatures that can be seen and targeted (not away). */
  creatures(): Interactable[];
  where(it: Interactable): { x: number; y: number; z: number } | null;
  /** A real friend of the tree (not counting her hold). */
  isBonded(it: Interactable): boolean;
  isFallen(it: Interactable): boolean;
  /** The tree's own Possession is driving it. */
  treeHolds(it: Interactable): boolean;
  /** Makes it a friend of the tree (her servant). */
  befriend(it: Interactable): void;
  /** A creature's own strike damage (orders), without her bonus. */
  attackOf(it: Interactable): number;
  /** The body's own stats without her bonus. */
  baseStats(it: Interactable): { maxHealth: number; defense: number; speed: number };
  /** Damage a creature deals her per strike, and its strike interval (world s). */
  strikeAgainstHer(it: Interactable): { damage: number; interval: number };
  /** XP per kill of a creature of `level` (before multipliers). */
  killXp(level: number): number;
  /** Rewards the tree for her kill (Evolution, quests); returns the toast text. */
  rewardKill(prey: { name: string; kind: string; level: number; def: CreatureLevelDef | undefined }, by: string): string;
  /** XP into a body (goes through the split filter). */
  grantBodyXp(it: Interactable, xp: number): void;
  /** Forget orders she gave a body when she leaves it. */
  clearOrders(it: Interactable): void;
  /** Player drive input for a body: speed and movement style of that kind of creature. */
  driveFor(it: Interactable, x: number, z: number): DriveInput;
  notify(text: string): void;
  /** She hit `it` while the player controls her (monster orders: "attack what I attack"). */
  struck?(it: Interactable): void;
  /** Open world bosses (game/bossChoice.ts): an extra rule for taking its body ('' = allowed). */
  takeBlock?(it: Interactable, spiritLevel: number): string;
  /** World days in this body before it is her servant, when not her usual Possess.ServantDays (a boss). */
  servantDays?(it: Interactable): number | undefined;
  /** Bodies her own brain leaves alone (a boss is taken only by the player's choice). */
  notForBrain?(it: Interactable): boolean;
  /** Wild creatures that are at peace with the tree (a spared boss that trusts it): not her foes. */
  peaceful?(it: Interactable): boolean;
  fx?(kind: 'bolt' | 'haunt' | 'ward' | 'possess' | 'release' | 'fade' | 'reform', x: number, y: number, z: number, to?: { x: number; y: number; z: number }): void;
}

export interface SpiritSave {
  level: number;
  xp: number;
  health: number;
  x: number;
  z: number;
  heading: number;
  mode: SpiritMode;
  /** Passive switch (spiritBrain.ts): she only fights back. Missing in old saves = off. */
  passive?: boolean;
  share: number;
  host: number; // layout index, -1 = her own body
  held: number; // world s in the current body
  wasFriend: boolean;
  servants: number[];
  fade: number; // world s left until she re-forms (0 = not faded)
  fly?: FlightSave;
  store?: StoreSave; // her own resources (spiritCarry.ts)
  progress?: ProgressSave; // Spirit Essence, skill points, form, quests, upgrades (spiritProgress.ts)
}

interface Angry {
  until: number;
  nextStrike: number;
}

export class SpiritServant {
  summoned = false;
  level: number;
  xp = 0;
  health: number;
  x = 0;
  z = 0;
  heading = 0; // radians, direction (cos, sin) in x / z
  mode: SpiritMode = 'smart';
  /** Passive: she starts no fights, casts no attack on her own and never hunts; she only fights back
   *  at what attacks her, the body she is in, a friend or the base (spiritBrain.ts). */
  passive = false;
  share: number;
  /** Layout index of the body she is in, -1 = her own spirit body. */
  host = -1;
  /** World s in the current body. */
  held = 0;
  /** The body was a friend before she took it (it stays one when she leaves). */
  private wasFriend = false;
  readonly servants = new Set<number>();
  /** World time she re-forms at (0 = not faded). */
  private reformAt = 0;
  private lastHurt = -Infinity;
  private ready = new Map<SpiritSkillId, number>(); // world time each skill is ready again
  private wardShield = 0;
  private wardUntil = 0;
  private haunted = new Map<number, number>(); // creature index -> world time the dread ends
  private angry = new Map<number, Angry>(); // creatures she hit that strike back
  /** Player control: true while the player steers her (her own body or the body she is in). */
  controlled = false;
  private moveX = 0;
  private moveZ = 0;
  private moveY = 0;
  /** Where the brain wants her own body to go (null = stay). */
  goal: { x: number; z: number } | null = null;
  /** A body the player sent her to take (layout index, -1 = none). */
  sendTarget = -1;
  /** Her own resources, carried to the tree (spiritCarry.ts). */
  readonly store: SpiritCarry;
  /** Fly mode of her own body (spiritFlight.ts). */
  readonly flight: SpiritFlight;
  /** Her dash in her own body (spiritDash.ts). */
  readonly dash: SpiritDash;
  /** Walking the dug spaces under the ground, and Shrink (spiritUnder.ts). */
  readonly under: SpiritUnder;
  /** Her own progression: Spirit Essence, skill points, forms, quests, upgrades (her menu). */
  readonly progress: SpiritProgress;
  /** Called on level ups, fades, re-forms, possess / release, servants (for saving). */
  onChange: () => void = () => {};

  constructor(
    readonly t: SpiritTuning,
    private api: SpiritApi,
  ) {
    this.level = t.Level.Start;
    this.progress = new SpiritProgress(t.Level.Start, {
      level: () => this.level,
      baseStats: () => spiritStats(t.Level, this.level),
      addXp: (n) => this.addXp(n),
      notify: (text) => api.notify(text),
    });
    this.progress.onChange = () => {
      this.store.setScale(this.progress.upgradeScale('storage'));
      this.onChange();
    };
    this.health = this.stats().maxHealth;
    this.share = t.Xp.DefaultSpiritShare;
    this.flight = new SpiritFlight(t.Fly);
    this.dash = new SpiritDash(t.Dash);
    this.under = new SpiritUnder(t.Under);
    this.store = new SpiritCarry(t.Storage.Caps);
  }

  /** Take off / land (her own body only). */
  fly(air: boolean): string {
    if (!this.summoned) return 'Summon the Spirit Servant first';
    if (this.faded) return 'She is re-forming';
    if (this.host >= 0) return 'Only in her own body';
    if (air && this.under.under) return 'Not underground: climb out first';
    this.flight.set(air);
    return '';
  }

  /** × her body size from her form (spiritForms.ts). */
  bodyScale(): number {
    return this.progress.forms.current.BodyScale;
  }

  /** Shrink / grow back (her own body only). */
  shrink(): string {
    if (!this.summoned) return 'Summon the Spirit Servant first';
    if (this.faded) return 'She is re-forming';
    if (this.host >= 0) return 'Only in her own body';
    return this.under.toggleShrink(this.x, this.z, this.bodyScale());
  }

  /** Climb out of the dug space onto the rim of the opening over her. */
  climbOut(): string {
    const spot = this.host < 0 && !this.faded ? this.under.climbSpot(this.x, this.z, this.bodyScale()) : null;
    if (!spot) return this.under.under ? 'No opening over her to climb out of' : 'She is not underground';
    this.x = spot.x;
    this.z = spot.z;
    this.under.reset();
    return '';
  }

  /** m above the ground she floats / flies at (0 in a body or faded). */
  liftHeight(): number {
    return this.host >= 0 || this.faded ? 0 : this.flight.height;
  }

  // ---------- state

  stats(): SpiritStats {
    return this.progress.apply(spiritStats(this.t.Level, this.level));
  }

  /** World s she takes to re-form after fading (Re-form time upgrade). */
  reformSeconds(): number {
    return this.t.Body.ReformSeconds * this.progress.upgradeScale('reform');
  }

  /** Dash speed multiplier and cooldown (s) with her Dash points and Dash cooldown upgrade. */
  dashNumbers(): { speed: number; seconds: number; cooldown: number } {
    const D = this.t.Dash;
    return { speed: D.SpeedMultiplier * this.progress.dashScale(), seconds: D.Seconds, cooldown: D.CooldownSeconds * this.progress.upgradeScale('dashCooldown') };
  }

  maxHealth(): number {
    return this.stats().maxHealth;
  }

  get faded(): boolean {
    return this.reformAt > 0;
  }

  /** World s until she re-forms (0 when not faded). */
  reformIn(): number {
    return this.faded ? Math.max(0, this.reformAt - this.api.now()) : 0;
  }

  hostIt(): Interactable | null {
    return this.host >= 0 ? (this.api.byIndex(this.host) ?? null) : null;
  }

  /** True for the body she is in. */
  holds(it: Interactable): boolean {
    return this.summoned && this.host >= 0 && it.index === this.host;
  }

  isServant(it: Interactable): boolean {
    return this.servants.has(it.index) && this.api.isBonded(it);
  }

  /** Where she is (her body, or the body she is in), with ground height. */
  position(): { x: number; y: number; z: number } | null {
    const h = this.hostIt();
    if (h) return this.api.where(h);
    return { x: this.x, y: 0, z: this.z };
  }

  /** World s still needed in this body before it is her servant (0 when it already is / no body). */
  servantIn(): number {
    const h = this.hostIt();
    if (!h || this.servants.has(h.index)) return 0;
    return Math.max(0, this.servantNeed(h) - this.held);
  }

  /** World s in `it` before it is her servant (longer for a boss). */
  servantNeed(it: Interactable): number {
    const days = this.api.servantDays?.(it);
    return days === undefined ? servantSeconds(this.t.Possess, this.api.daySeconds()) : days * this.api.daySeconds();
  }

  servantProgress(): number {
    const h = this.hostIt();
    const need = h ? this.servantNeed(h) : 1;
    if (!h) return 0;
    return this.servants.has(h.index) ? 1 : Math.min(1, this.held / need);
  }

  setShare(v: number): void {
    this.share = clampShare(this.t.Xp, v);
    this.onChange();
  }

  setMode(m: SpiritMode): void {
    if (!SPIRIT_MODES.includes(m)) return;
    this.mode = m;
    this.onChange();
  }

  setPassive(on: boolean): void {
    if (this.passive === on) return;
    this.passive = on;
    this.onChange();
  }

  // ---------- summon / move

  summon(): void {
    if (this.summoned) return;
    this.summoned = true;
    const tr = this.api.trunk();
    this.x = tr.x + this.t.Brain.FollowDistance;
    this.z = tr.z;
    this.under.reset();
    this.heading = Math.PI;
    this.health = this.maxHealth();
    this.api.notify('The Spirit Servant answers your call');
    this.api.fx?.('reform', this.x, 0, this.z);
    this.onChange();
  }

  /** Why she cannot dash now ('' = she can): only in her own body, while the player controls her. */
  dashBlock(): string {
    if (!this.summoned || this.faded) return 'She is re-forming';
    if (this.host >= 0) return 'Only in her own body';
    if (!this.controlled) return 'Take control of her first';
    const left = this.dash.cooldownLeft(this.api.now());
    return left > 0 ? `Ready in ${left.toFixed(1)} s` : '';
  }

  /** The player's Dash button: a burst along the stick (or straight ahead). '' or why not. */
  dashNow(): string {
    const why = this.dashBlock();
    return why || this.dash.start(this.api.now(), this.moveX, this.moveZ, this.heading, this.progress.upgradeScale('dashCooldown'));
  }

  /** Player steering (world direction, length 0..1); y = up / down, used while she flies. */
  setMove(x: number, z: number, y = 0): void {
    this.moveX = x;
    this.moveZ = z;
    this.moveY = y;
  }

  /** CreatureWorld.drive: player input for the body she is in while the player controls her. */
  drive(it: Interactable): DriveInput | null {
    if (!this.controlled || !this.holds(it)) return null;
    return this.api.driveFor(it, this.moveX, this.moveZ);
  }

  // ---------- possession

  facts(it: Interactable) {
    const p = this.api.where(it);
    const me = this.position();
    return {
      living: it.isCreatureForm() && it.isAvailable() && !it.away && !!p,
      untouchable: !!it.untouchable?.(),
      fallen: this.api.isFallen(it),
      heldByOther: this.api.treeHolds(it),
      level: it.getLevel(),
      health: it.getHealth(),
      maxHealth: it.maxHealth(),
      tamed: this.api.isBonded(it),
      distance: p && me ? Math.hypot(p.x - me.x, p.z - me.z) : Infinity,
    };
  }

  /** '' when she can take this body now; ignoreReach for the brain choosing where to go. */
  possessBlock(it: Interactable, ignoreReach = false): string {
    if (!this.summoned) return 'Summon the Spirit Servant first';
    if (this.faded) return 'She is re-forming';
    if (this.holds(it)) return 'She is already in it';
    if (this.host >= 0) return 'Release her current body first';
    return possessBlock(this.t.Possess, this.level, this.facts(it), ignoreReach) || (this.api.takeBlock?.(it, this.level) ?? '');
  }

  /** ignoreReach: the boss menu (game/bossChoice.ts) sends her into a body a few metres away. */
  possess(it: Interactable, ignoreReach = false): string {
    const why = this.possessBlock(it, ignoreReach);
    if (why) return why;
    this.host = it.index;
    this.dash.stop();
    this.held = 0;
    this.wasFriend = this.api.isBonded(it);
    this.goal = null;
    this.sendTarget = -1;
    this.angry.clear();
    this.flight.reset();
    const p = this.api.where(it)!;
    this.api.fx?.('possess', p.x, p.y, p.z);
    this.api.notify(`The spirit possesses the ${nameOf(it)}`);
    this.onChange();
    return '';
  }

  /** Leaves the body (Release, or it died). */
  release(reason: 'release' | 'died' = 'release'): void {
    const h = this.hostIt();
    const index = this.host;
    if (index < 0) return;
    const p = h ? this.api.where(h) : null;
    if (p) {
      const a = this.heading + Math.PI / 2;
      this.x = p.x + Math.cos(a) * this.t.Possess.ExitGap;
      this.z = p.z + Math.sin(a) * this.t.Possess.ExitGap;
      this.under.reset();
    }
    this.host = -1;
    this.held = 0;
    if (h) {
      if (!this.api.isBonded(h)) this.api.clearOrders(h); // a wild body goes back to being wild
      else if (!this.wasFriend && !this.servants.has(h.index)) this.api.clearOrders(h);
    }
    this.wasFriend = false;
    this.api.fx?.('release', this.x, p?.y ?? 0, this.z);
    if (h) this.api.notify(reason === 'died' ? `The ${nameOf(h)} died: the spirit slips out unhurt` : `The spirit leaves the ${nameOf(h)}`);
    this.onChange();
  }

  // ---------- XP

  /** PondDrinking.grantXp filter: how much of `amount` the creature keeps (her share goes to her). */
  bodyXp(it: Interactable, amount: number): number {
    if (!this.holds(it) || !(amount > 0)) return amount;
    const s = splitHostXp(this.t.Xp, amount, this.share);
    this.addXp(s.spirit);
    return s.host;
  }

  /** XP into her own spirit level. */
  addXp(amount: number): void {
    if (!(amount > 0)) return;
    const before = this.maxHealth();
    const r = addLevels(this.t.Level.XpPerLevel, this.level, this.xp, amount);
    this.xp = r.xp;
    if (r.gained > 0) {
      this.level = r.level;
      this.progress.onLevel(); // Auto spends the new skill points
      this.health = Math.min(this.maxHealth(), this.health + (this.maxHealth() - before));
      this.api.notify(`The Spirit Servant grows stronger · Lv ${this.level}`);
      this.onChange();
    }
  }

  /** Stat multipliers for the body she is in (null for every other creature). */
  hostScale(it: Interactable): { health: number; defense: number; speed: number; attack: number } | null {
    if (!this.holds(it)) return null;
    const b = this.api.baseStats(it);
    return hostScale(this.t.Possess, this.stats(), { ...b, attack: this.api.attackOf(it) });
  }

  // ---------- combat

  /** Creatures she fights: not friends, not the body she is in, not ones at peace with the tree. */
  isFoe(c: Interactable): boolean {
    return c.isCreatureForm() && c.isAvailable() && !c.away && !this.api.isBonded(c) && !this.holds(c) && !c.untouchable?.() && !this.api.peaceful?.(c);
  }

  foesNear(x: number, z: number, radius: number): { it: Interactable; d: number }[] {
    const out: { it: Interactable; d: number }[] = [];
    for (const c of this.api.creatures()) {
      if (!this.isFoe(c)) continue;
      const p = this.api.where(c);
      if (!p) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d <= radius) out.push({ it: c, d });
    }
    return out.sort((a, b) => a.d - b.d);
  }

  /** Every living creature near (x, z) except the body she is in, nearest first. */
  bodiesNear(x: number, z: number, radius: number): Interactable[] {
    const out: { it: Interactable; d: number }[] = [];
    for (const c of this.api.creatures()) {
      if (this.holds(c) || !c.isCreatureForm() || !c.isAvailable() || c.away) continue;
      const p = this.api.where(c);
      if (!p) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d <= radius) out.push({ it: c, d });
    }
    return out.sort((a, b) => a.d - b.d).map((o) => o.it);
  }

  daySeconds(): number {
    return this.api.daySeconds();
  }

  /** Movement multiplier for a creature under Haunt. */
  speedFactor(it: Interactable): number {
    const until = this.haunted.get(it.index);
    if (until === undefined) return 1;
    if (until <= this.api.now()) {
      this.haunted.delete(it.index);
      return 1;
    }
    return this.skill('haunt').Power;
  }

  /** Damage to her own spirit body. */
  hurt(amount: number): void {
    if (!this.summoned || this.faded || this.host >= 0 || !(amount > 0)) return;
    let dmg = amount * (1 - this.stats().defense);
    const now = this.api.now();
    if (this.wardShield > 0 && now < this.wardUntil) {
      const soak = Math.min(this.wardShield, dmg);
      this.wardShield -= soak;
      dmg -= soak;
    }
    this.lastHurt = now;
    this.health = Math.max(0, this.health - dmg);
    if (this.health <= 0) this.fade();
  }

  private fade(): void {
    const reform = this.reformSeconds();
    this.reformAt = this.api.now() + reform;
    this.angry.clear();
    this.goal = null;
    this.wardShield = 0;
    this.dash.stop();
    this.flight.reset();
    this.api.fx?.('fade', this.x, 0, this.z);
    this.api.notify(`The Spirit Servant fades · she re-forms at the tree in ${reform.toFixed(0)} s`);
    this.onChange();
  }

  shieldLeft(): number {
    return this.api.now() < this.wardUntil ? this.wardShield : 0;
  }

  // ---------- skills

  skill(id: SpiritSkillId): SpiritSkillDef {
    return this.t.Skills.find((s) => s.Id === id)!;
  }

  /** Skills usable where she is now (all in her body; the InHost ones in a body). */
  skillList(): SpiritSkillDef[] {
    return this.t.Skills.filter((s) => this.host < 0 || s.InHost);
  }

  cooldown(id: SpiritSkillId): number {
    return Math.max(0, (this.ready.get(id) ?? 0) - this.api.now());
  }

  /** Bolt damage right now. */
  boltDamage(): number {
    const k = this.skill('spirit_bolt');
    return this.stats().attack * (this.host >= 0 ? k.HostPower : k.Power);
  }

  /**
   * '' when the skill can be used now. o.target: aimed at that creature (Spirit Bolt hits it, Haunt needs
   * it inside the circle); ignoreRange / ignoreCooldown: for the tap card, where she walks into range and
   * waits for the cooldown herself.
   */
  skillBlock(id: SpiritSkillId, o: { target?: Interactable | null; ignoreRange?: boolean; ignoreCooldown?: boolean } = {}): string {
    if (!this.summoned) return 'Not summoned';
    if (this.faded) return 'Re-forming';
    const k = this.skill(id);
    if (this.host >= 0 && !k.InHost) return 'Only in her own body';
    const cd = this.cooldown(id);
    if (cd > 0 && !o.ignoreCooldown) return `Ready in ${cd.toFixed(1)} s`;
    const me = this.position();
    if (!me) return 'No body';
    if (id === 'wisp_ward') return '';
    if (o.target) {
      if (!this.isFoe(o.target)) return 'Not an enemy';
      const p = this.api.where(o.target);
      if (!p) return 'Not here';
      const d = Math.hypot(p.x - me.x, p.z - me.z);
      return o.ignoreRange || d <= k.Range ? '' : `Out of range: ${d.toFixed(1)} / ${k.Range} m`;
    }
    if (!o.ignoreRange && !this.foesNear(me.x, me.z, k.Range).length) return `No enemy within ${k.Range} m`;
    return '';
  }

  /** Button text: numbers with their unit kept on one line (no-break spaces); "cooldown" names the wait. */
  skillDetail(id: SpiritSkillId): string {
    const k = this.skill(id);
    const cd = `cooldown\u00a0${k.CooldownSeconds}\u00a0s`;
    if (id === 'spirit_bolt') return `${this.boltDamage().toFixed(1)}\u00a0dmg · ${k.Range}\u00a0m · ${cd}`;
    if (id === 'haunt') return `Foes ×${k.Power} speed for ${k.Seconds}\u00a0s · ${k.Range}\u00a0m · ${cd}`;
    return `Shield ${(k.Power * this.maxHealth()).toFixed(1)} for ${k.Seconds}\u00a0s · ${cd}`;
  }

  /** Uses a skill (Spirit Bolt at `target` when given); returns a toast message ('' for none). */
  useSkill(id: SpiritSkillId, target: Interactable | null = null): string {
    const why = this.skillBlock(id, { target });
    if (why) return why;
    const k = this.skill(id);
    const now = this.api.now();
    const me = this.position()!;
    this.ready.set(id, now + k.CooldownSeconds);
    if (id === 'wisp_ward') {
      this.wardShield = k.Power * this.maxHealth();
      this.wardUntil = now + k.Seconds;
      this.api.fx?.('ward', me.x, me.y, me.z);
      return '';
    }
    const foes = this.foesNear(me.x, me.z, k.Range);
    if (id === 'haunt') {
      for (const f of foes) this.haunted.set(f.it.index, now + k.Seconds);
      this.api.fx?.('haunt', me.x, me.y, me.z);
      return '';
    }
    const tg = target ?? foes[0].it;
    const tp = this.api.where(tg)!;
    this.api.fx?.('bolt', me.x, me.y, me.z, tp);
    this.hit(tg, this.boltDamage());
    return '';
  }

  /** One hit of hers on a creature; handles kills and XP. */
  private hit(tg: Interactable, dmg: number): void {
    const prey = { name: tg.definition?.DisplayName ?? tg.id, kind: tg.id, level: tg.getLevel(), def: tg.levelDef() };
    const h = this.hostIt();
    if (!h) {
      const a = this.angry.get(tg.index);
      this.angry.set(tg.index, { until: this.api.now() + this.t.Brain.RetaliateSeconds, nextStrike: a?.nextStrike ?? 0 });
    }
    if (this.controlled) this.api.struck?.(tg);
    const r = tg.applyDamage(dmg, true);
    if (!r.killed) return;
    this.angry.delete(tg.index);
    this.haunted.delete(tg.index);
    const text = this.api.rewardKill(prey, h ? `Your spirit (in the ${nameOf(h)})` : 'Your Spirit Servant');
    const xp = this.api.killXp(prey.level);
    if (h) this.api.grantBodyXp(h, xp);
    else this.addXp(xp * this.t.Xp.SpiritBodyMultiplier);
    const gain = this.progress.onKill(prey.level, !h);
    this.api.notify(gain > 0 ? `${text} · +${gain.toFixed(1)} Spirit Essence` : text);
  }

  // ---------- world time

  tick(dt: number): void {
    if (!this.summoned || !(dt > 0)) return;
    const now = this.api.now();
    if (this.faded) {
      if (now >= this.reformAt) {
        this.reformAt = 0;
        const tr = this.api.trunk();
        this.x = tr.x + this.t.Brain.FollowDistance;
        this.z = tr.z;
        this.under.reset();
        this.health = this.maxHealth();
        this.api.fx?.('reform', this.x, 0, this.z);
        this.api.notify('The Spirit Servant re-forms at the tree');
        this.onChange();
      }
      return;
    }
    const h = this.hostIt();
    if (this.host >= 0) {
      if (!h || !h.isCreatureForm() || !h.isAvailable()) {
        this.release('died');
        return;
      }
      this.held += dt;
      this.api.grantBodyXp(h, this.t.Xp.HostTrickleXpPerSecond * dt);
      if (!this.servants.has(h.index) && this.held >= this.servantNeed(h)) {
        this.servants.add(h.index);
        if (!this.api.isBonded(h)) this.api.befriend(h);
        this.wasFriend = true;
        this.api.notify(`The ${nameOf(h)} is bound to the spirit: it is her servant now`);
        this.onChange();
      }
      const p = this.api.where(h);
      if (p) {
        this.x = p.x;
        this.z = p.z;
      }
      return;
    }
    this.flight.tick(dt);
    this.moveBody(dt);
    this.retaliate(now);
    if (now - this.lastHurt > this.t.Body.RegenDelaySeconds) this.health = Math.min(this.maxHealth(), this.health + this.t.Body.RegenFractionPerSecond * this.progress.upgradeScale('regen') * this.maxHealth() * dt);
    for (const i of this.servants) {
      const s = this.api.byIndex(i);
      if (!s || !this.api.isBonded(s)) this.servants.delete(i); // died and came back as a new creature
    }
  }

  private moveBody(dt: number): void {
    let dx = 0;
    let dz = 0;
    let dy = 0;
    const now = this.api.now();
    const dashing = this.controlled && this.host < 0 && this.dash.active(now);
    if (dashing) {
      const d = this.dash.direction(this.moveX, this.moveZ);
      dx = d.x;
      dz = d.z;
      if (this.flight.phase === 'air') dy = this.moveY;
    } else if (this.controlled) {
      dx = this.moveX;
      dz = this.moveZ;
      if (this.flight.phase === 'air') dy = this.moveY;
    } else if (this.goal) {
      const gx = this.goal.x - this.x;
      const gz = this.goal.z - this.z;
      const d = Math.hypot(gx, gz);
      if (d < this.t.Body.ArriveReach) this.goal = null;
      else {
        dx = gx / d;
        dz = gz / d;
      }
    }
    const len = Math.hypot(dx, dz, dy);
    this.flight.dive(dy < -1e-3, dt);
    // On foot under the player's hand she walks the walk space (into holes, tunnels, caves); else the surface.
    const onFoot = this.controlled && !this.flight.airborne && this.flight.height <= 0;
    if (!onFoot) this.under.reset();
    if (len < 1e-3) return;
    const step = this.stats().speed * this.flight.speedScale(this.progress.flyScale()) * this.under.speedScale * (dashing ? this.dash.scale(now) * this.progress.dashScale() : 1) * Math.min(1, len) * dt;
    if (dy !== 0) this.flight.climbBy((dy / len) * step);
    const flat = Math.hypot(dx, dz);
    if (flat < 1e-3) return;
    let nx = this.x + (dx / len) * step;
    let nz = this.z + (dz / len) * step;
    if (this.flight.airborne) this.progress.onFly((flat / len) * step);
    const r = this.api.worldRadius();
    const rr = Math.hypot(nx, nz);
    if (r > 0 && rr > r) {
      nx *= r / rr;
      nz *= r / rr;
    }
    if (onFoot) ({ x: nx, z: nz } = this.under.move(this.x, this.z, nx, nz, this.bodyScale()));
    this.x = nx;
    this.z = nz;
    const want = Math.atan2(dz, dx);
    let diff = want - this.heading;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    const maxTurn = ((this.t.Body.TurnRateDeg * Math.PI) / 180) * dt;
    this.heading += Math.max(-maxTurn, Math.min(maxTurn, diff));
  }

  /** Creatures she hit strike back while close. */
  private retaliate(now: number): void {
    for (const [i, a] of this.angry) {
      const c = this.api.byIndex(i);
      if (!c || now > a.until || !this.isFoe(c)) {
        this.angry.delete(i);
        continue;
      }
      const p = this.api.where(c);
      if (!p || Math.hypot(p.x - this.x, p.z - this.z) > this.t.Brain.RetaliateRange || now < a.nextStrike) continue;
      const s = this.api.strikeAgainstHer(c);
      a.nextStrike = now + s.interval;
      this.hurt(s.damage);
      if (this.faded) return;
    }
  }

  /** Creatures angry at her (for the brain). */
  attackers(): Interactable[] {
    return [...this.angry.keys()].map((i) => this.api.byIndex(i)).filter((c): c is Interactable => !!c);
  }

  // ---------- save

  toSave(): SpiritSave | undefined {
    if (!this.summoned) return undefined;
    return {
      level: this.level,
      xp: this.xp,
      health: this.health,
      x: this.x,
      z: this.z,
      heading: this.heading,
      mode: this.mode,
      passive: this.passive,
      share: this.share,
      host: this.host,
      held: this.held,
      wasFriend: this.wasFriend,
      servants: [...this.servants],
      fade: this.reformIn(),
      fly: this.flight.toSave(),
      store: this.store.toSave(),
      progress: this.progress.toSave(),
    };
  }

  restore(s: SpiritSave | undefined): void {
    this.summoned = !!s;
    this.host = -1;
    this.servants.clear();
    this.reformAt = 0;
    this.controlled = false;
    this.flight.restore(s?.fly);
    this.progress.restore(s?.progress);
    this.store.setScale(this.progress.upgradeScale('storage'));
    this.store.restore(s?.store);
    if (!s) {
      this.passive = false;
      this.level = this.t.Level.Start;
      this.xp = 0;
      this.health = this.maxHealth();
      return;
    }
    const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
    this.level = Math.max(1, Math.round(num(s.level, this.t.Level.Start)));
    this.xp = Math.max(0, num(s.xp, 0));
    this.health = Math.min(this.maxHealth(), Math.max(0, num(s.health, this.maxHealth())));
    this.x = num(s.x, 0);
    this.z = num(s.z, 0);
    this.heading = num(s.heading, 0);
    this.mode = SPIRIT_MODES.includes(s.mode) ? s.mode : 'smart';
    this.passive = s.passive === true;
    this.share = clampShare(this.t.Xp, num(s.share, this.t.Xp.DefaultSpiritShare));
    for (const i of Array.isArray(s.servants) ? s.servants : []) if (Number.isInteger(i)) this.servants.add(i);
    const fade = num(s.fade, 0);
    if (fade > 0) this.reformAt = this.api.now() + fade;
    const h = Number.isInteger(s.host) && s.host >= 0 ? this.api.byIndex(s.host) : undefined;
    if (h && h.isCreatureForm() && h.isAvailable()) {
      this.host = h.index;
      this.flight.reset();
      this.held = Math.max(0, num(s.held, 0));
      this.wasFriend = !!s.wasFriend;
    }
  }
}

export function nameOf(it: Interactable): string {
  const lv = it.getLevel();
  return `${it.definition?.DisplayName ?? 'creature'}${lv > 0 ? ` Lv ${lv}` : ''}`;
}
