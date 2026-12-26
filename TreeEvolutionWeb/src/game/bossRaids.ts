// Boss visits to the tree's base (web only, open world step C part 4c). User: "every 10 days an untamed or
// untrusted boss will send its monsters to attack your base area where your tree is" / "Not each just the weakest
// boss at the time sends its followers / If you're a crap ton stronger they will send gifts instead and you can
// accept them or attack the gifter follower and it starts a war with them" / "If you get gifts instead then the next
// stronger boss will attack or send gifts depending on if you're a crap ton stronger than them and so on".
// One world-time clock (Raid.EveryDays) runs while any reigning boss is angry (neither tamed nor trusting the tree,
// AreaBosses.peaceful) and not at war. At 0 the weakest such boss (lowest level, then fewest followers) visits; if it
// sends a gift, the next stronger one visits too, and so on up the order until one raids (that one ends the chain):
//  - a raid: its living followers show up Raid.ArriveDistance from the trunk and camp near it; while raiding they go
//    for any friend within Raid.AggroRadius whatever its level (CombatHost.raider). After Raid.DurationSeconds the
//    survivors go home;
//  - a gift, when the tree's side (host.power: spirit level or tree tier level) is Gift.StrongerLevels above the
//    boss's level: one follower walks to the tree carrying Life Essence and Nutrients, peaceful, and waits
//    Gift.WaitSeconds for Accept or Attack (ui/giftCard.ts). Attacking or hurting it starts a war.
// A war: that boss raids at once and then every War.EveryDays, on its own clock, until its reign ends (tamed or
// killed) or it comes to trust the tree. A boss tamed or killed meanwhile takes its raiders with it.
import type { AreaLifeTuning } from '../data/areaLifeTypes';
import type { AreaBosses } from './areaBosses';
import type { AreaPopulation } from '../world/areaLife/areaPopulation';
import type { Interactable } from './interactable';

export interface RaidHost {
  rand(): number;
  trunk(): { x: number; z: number };
  /** Dry, walkable ground a raider may stand on. */
  ok(x: number, z: number): boolean;
  daySeconds(): number;
  isFriendly(it: Interactable): boolean;
  /** The tree's side for the gift rule: the summoned spirit's level or the tree's tier level, whichever is higher. */
  power(): number;
  notify(text: string): void;
}

interface Member {
  index: number;
  home: [number, number];
}

interface Raid {
  area: string;
  left: number; // world s
  members: Member[];
}

export interface Gift {
  area: string;
  bearer: Member;
  left: number; // world s it still waits
  essence: number;
  nutrients: number;
}

interface War {
  boss: number; // the boss's slot index (a new boss in the area is not at war)
  next: number; // world s to its next raid
}

export interface RaidSave {
  visitIn?: number;
  raids: Raid[];
  wars?: Record<string, War>;
  gifts?: Gift[];
  gift?: Gift | null; // older saves: one gift
  raidIn?: Record<string, number>; // older saves: one clock per area (ignored)
}

export type VisitKind = 'raid' | 'gift' | 'war';

const SPOT_TRIES = 24;

/** A spot on a ring of `radius` around (cx, cz) where `ok` holds (falls back to the ring itself). */
export function ringSpot(cx: number, cz: number, radius: number, rand: () => number, ok: (x: number, z: number) => boolean): { x: number; z: number } {
  let a = rand() * Math.PI * 2;
  for (let i = 0; i < SPOT_TRIES; i++) {
    const r = radius * (0.85 + 0.3 * rand());
    const p = { x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r };
    if (ok(p.x, p.z)) return p;
    a = rand() * Math.PI * 2;
  }
  return { x: cx + Math.cos(a) * radius, z: cz + Math.sin(a) * radius };
}

/** Gift size for a boss of `level` (Gift.Essence / Nutrients × (1 + PerBossLevel × level), rounded). */
export function giftAmounts(t: AreaLifeTuning['Gift'], level: number): { essence: number; nutrients: number } {
  const k = 1 + t.PerBossLevel * Math.max(0, level);
  return { essence: Math.round(t.Essence * k), nutrients: Math.round(t.Nutrients * k) };
}

export class BossRaids {
  private visitIn: number | null = null; // null: not started (a full Raid.EveryDays)
  private raids: Raid[] = [];
  private wars = new Map<string, War>();
  private giftList: Gift[] = [];

  constructor(
    private t: AreaLifeTuning,
    private pop: AreaPopulation,
    private bosses: AreaBosses,
    private host: RaidHost,
  ) {}

  private every(): number {
    return this.t.Raid.EveryDays * this.host.daySeconds();
  }

  private warEvery(): number {
    return this.t.War.EveryDays * this.host.daySeconds();
  }

  get active(): readonly Raid[] {
    return this.raids;
  }

  /** Gifts waiting by the tree (or on their way), oldest first. */
  get gifts(): readonly Readonly<Gift>[] {
    return this.giftList;
  }

  /** The oldest waiting gift (null: none). */
  get gift(): Readonly<Gift> | null {
    return this.giftList[0] ?? null;
  }

  /** The gift this creature carries (null: none). */
  giftOf(it: Interactable): Readonly<Gift> | null {
    return this.giftList.find((g) => g.bearer.index === it.index) ?? null;
  }

  atWar(areaId: string): boolean {
    return this.wars.has(areaId);
  }

  /** On a raid right now. */
  raider(it: Interactable): boolean {
    return this.raids.some((r) => r.members.some((m) => m.index === it.index)) && !this.host.isFriendly(it);
  }

  /** Carrying a gift to the tree (peaceful until attacked). */
  giftBearer(it: Interactable): boolean {
    return !!this.giftOf(it);
  }

  private angryBoss(areaId: string): Interactable | null {
    const b = this.bosses.reigning(areaId)?.it;
    return b && !this.bosses.peaceful(b) ? b : null;
  }

  private busy(areaId: string): boolean {
    return this.raids.some((r) => r.area === areaId) || this.giftList.some((g) => g.area === areaId);
  }

  /** Angry bosses not at war with living followers, weakest first (lowest level, then fewest followers). */
  visitOrder(): { area: string; boss: Interactable }[] {
    const list: { area: string; boss: Interactable; lv: number; n: number }[] = [];
    for (const g of this.pop.groups) {
      const id = g.area.t.Id;
      if (this.wars.has(id)) continue;
      const boss = this.angryBoss(id);
      if (!boss) continue;
      const n = this.living(boss).length;
      if (n) list.push({ area: id, boss, lv: boss.getLevel(), n });
    }
    list.sort((a, b) => a.lv - b.lv || a.n - b.n);
    return list.map(({ area, boss }) => ({ area, boss }));
  }

  /** The boss that visits first: the weakest angry boss not at war with living followers. */
  weakest(): { area: string; boss: Interactable } | null {
    return this.visitOrder()[0] ?? null;
  }

  /** Who comes on the next visit: gift senders up the order, then the first that raids. */
  private visitChain(): { area: string; boss: Interactable; gift: boolean }[] {
    const out: { area: string; boss: Interactable; gift: boolean }[] = [];
    for (const v of this.visitOrder()) {
      const gift = this.sendsGift(v.boss);
      out.push({ ...v, gift });
      if (!gift) break;
    }
    return out;
  }

  /** Whether the next visit from this boss would be a gift (the tree's side is way stronger). */
  sendsGift(boss: Interactable): boolean {
    return this.host.power() >= boss.getLevel() + this.t.Gift.StrongerLevels;
  }

  /** World seconds until this area's boss comes to the tree, and how (Infinity: it will not, for now). */
  nextIn(areaId: string): { seconds: number; kind: VisitKind } {
    const war = this.wars.get(areaId);
    if (war) return { seconds: this.busy(areaId) ? Infinity : war.next, kind: 'war' };
    const v = this.visitChain().find((x) => x.area === areaId);
    if (!v || this.busy(areaId)) return { seconds: Infinity, kind: 'raid' };
    return { seconds: this.visitIn ?? this.every(), kind: v.gift ? 'gift' : 'raid' };
  }

  update(worldDt: number): void {
    // Visits already under way age first, so one that starts in this step gets its full time.
    for (const r of [...this.raids]) {
      r.left -= worldDt;
      const living = r.members.filter((m) => this.alive(m.index));
      if (r.left <= 0 || !living.length) this.end(r);
    }
    this.updateGift(worldDt);
    this.updateWars(worldDt);
    if (this.weakest()) {
      // The shared clock waits while no angry boss could visit, and while gifts still wait by the tree.
      const left = (this.visitIn ?? this.every()) - (this.giftList.length ? 0 : worldDt);
      if (left > 0) this.visitIn = left;
      else {
        this.visitIn = this.every();
        for (const v of this.visitChain()) {
          if (this.busy(v.area)) continue;
          if (v.gift) this.sendGift(v.area, v.boss);
          else this.start(v.area, v.boss);
        }
      }
    }
  }

  private updateWars(worldDt: number): void {
    for (const [id, war] of [...this.wars]) {
      const slot = this.bosses.reigning(id);
      if (!slot || slot.it?.index !== war.boss) {
        this.wars.delete(id); // its reign ended (tamed, killed): the war is over
        continue;
      }
      if (this.bosses.peaceful(slot.it)) {
        this.wars.delete(id);
        this.host.notify(`The ${slot.kind.BossName} trusts you now · the war is over`);
        continue;
      }
      if (this.busy(id)) continue;
      war.next -= worldDt;
      if (war.next > 0) continue;
      war.next = this.warEvery();
      this.start(id, slot.it);
    }
  }

  private updateGift(worldDt: number): void {
    for (const g of [...this.giftList]) {
      if (!this.alive(g.bearer.index)) {
        this.drop(g); // tamed, killed or gone: the gift goes with it
        continue;
      }
      g.left -= worldDt;
      if (g.left > 0) continue;
      this.drop(g);
      this.sendHome(g.bearer);
      const kind = this.pop.slot(g.bearer.index)?.kind.Name ?? 'creature';
      this.host.notify(`The ${kind} waited, then left with its gift`);
    }
  }

  private drop(g: Gift): void {
    this.giftList = this.giftList.filter((x) => x !== g);
  }

  private pick(g?: Readonly<Gift> | null): Gift | null {
    return (g ? this.giftList.find((x) => x === g || x.bearer.index === g.bearer.index) : this.giftList[0]) ?? null;
  }

  private alive(index: number): boolean {
    const it = this.pop.slot(index)?.it;
    return !!it && it.isAvailable() && it.isCreatureForm() && !this.host.isFriendly(it);
  }

  private living(boss: Interactable): Interactable[] {
    return this.bosses.following(boss).filter((f) => this.alive(f.index));
  }

  /** Moves a follower to an arrival spot near (ax, az) and gives it a home `campRadius` from the trunk. */
  private sendOut(f: Interactable, arrive: { x: number; z: number }, campRadius: number): Member | null {
    const s = this.pop.slot(f.index);
    if (!s) return null;
    const h = this.pop.home(s);
    const a = ringSpot(arrive.x, arrive.z, 3, this.host.rand, this.host.ok);
    s.creature.moveHome(a.x, this.pop.homeY(s.kind, a.x, a.z), a.z); // moved, not refreshed (keeps its health)
    const tr = this.host.trunk();
    const camp = ringSpot(tr.x, tr.z, campRadius, this.host.rand, this.host.ok);
    this.pop.setHome(s, camp.x, camp.z);
    return { index: f.index, home: [h.x, h.z] };
  }

  private sendHome(m: Member): void {
    const s = this.pop.slot(m.index);
    if (!s) return;
    this.pop.setHome(s, m.home[0], m.home[1]);
    s.creature.moveHome(m.home[0], this.pop.homeY(s.kind, m.home[0], m.home[1]), m.home[1]);
  }

  /** The raid sets out now (dev tools / tests call it too). */
  start(areaId: string, boss: Interactable): number {
    const fol = this.living(boss).filter((f) => !this.giftBearer(f));
    if (!fol.length) return 0;
    const tr = this.host.trunk();
    const R = this.t.Raid;
    // They arrive together on one side of the base, then each heads for its own camp spot by the tree.
    const arrive = ringSpot(tr.x, tr.z, R.ArriveDistance, this.host.rand, this.host.ok);
    const members = fol.map((f) => this.sendOut(f, arrive, R.CampRadius)).filter((m): m is Member => !!m);
    this.raids.push({ area: areaId, left: R.DurationSeconds, members });
    const slot = this.pop.slot(boss.index);
    const name = slot?.kind.BossName ?? 'A boss';
    const kind = slot?.kind.Name ?? 'creature';
    this.host.notify(`Raid! The ${name} sends ${members.length} ${kind}${members.length === 1 ? '' : 's'} against your tree`);
    return members.length;
  }

  /** One follower sets out with a gift (dev tools / tests call it too). */
  sendGift(areaId: string, boss: Interactable): boolean {
    const f = this.living(boss)[0];
    if (!f || this.giftList.some((g) => g.area === areaId)) return false;
    const tr = this.host.trunk();
    const arrive = ringSpot(tr.x, tr.z, this.t.Raid.ArriveDistance, this.host.rand, this.host.ok);
    const bearer = this.sendOut(f, arrive, this.t.Raid.CampRadius);
    if (!bearer) return false;
    this.giftList.push({ area: areaId, bearer, left: this.t.Gift.WaitSeconds, ...giftAmounts(this.t.Gift, boss.getLevel()) });
    const slot = this.pop.slot(boss.index);
    this.host.notify(`The ${slot?.kind.BossName ?? 'boss'} fears your strength · a ${slot?.kind.Name ?? 'creature'} brings you a gift`);
    return true;
  }

  /** Taking a gift (default: the oldest): returns what it held (the caller adds it); the bearer goes home. */
  accept(which?: Readonly<Gift> | null): { essence: number; nutrients: number } | null {
    const g = this.pick(which);
    if (!g) return null;
    this.drop(g);
    this.sendHome(g.bearer);
    return { essence: g.essence, nutrients: g.nutrients };
  }

  /** Attacking (or hurting) a gift bearer (default: the oldest): war with its boss, which raids at once. */
  attackGift(which?: Readonly<Gift> | null): boolean {
    const g = this.pick(which);
    if (!g) return false;
    this.drop(g);
    const slot = this.bosses.reigning(g.area);
    const boss = slot?.it;
    if (!boss) return false;
    this.wars.set(g.area, { boss: boss.index, next: this.warEvery() });
    this.host.notify(`War! You attacked the ${slot.kind.BossName}'s gift bearer`);
    this.start(g.area, boss); // the bearer is no longer a bearer: it raids with the rest
    return true;
  }

  /** The raid is over: survivors still wild go back home. */
  private end(r: Raid): void {
    this.raids = this.raids.filter((x) => x !== r);
    let back = 0;
    for (const m of r.members) {
      if (!this.alive(m.index)) continue;
      this.sendHome(m);
      back++;
    }
    if (back) this.host.notify(`The raid is over · ${back} raider${back === 1 ? '' : 's'} go${back === 1 ? 'es' : ''} home`);
  }

  toSave(): RaidSave {
    const copy = (m: Member): Member => ({ index: m.index, home: [m.home[0], m.home[1]] });
    const wars: Record<string, War> = {};
    for (const [k, v] of this.wars) wars[k] = { ...v };
    return {
      visitIn: this.visitIn ?? undefined,
      raids: this.raids.map((r) => ({ area: r.area, left: r.left, members: r.members.map(copy) })),
      wars,
      gifts: this.giftList.map((g) => ({ ...g, bearer: copy(g.bearer) })),
    };
  }

  restore(s: RaidSave | undefined): void {
    this.visitIn = null;
    this.raids = [];
    this.wars.clear();
    this.giftList = [];
    if (!s) return;
    if (Number.isFinite(s.visitIn)) this.visitIn = Math.max(0, s.visitIn!);
    const okMember = (m: Member | undefined): m is Member =>
      !!m && this.pop.slot(m.index)?.role === 'follower' && Array.isArray(m.home) && m.home.length === 2 && m.home.every(Number.isFinite);
    for (const r of s.raids ?? []) {
      if (!r || typeof r.area !== 'string' || !Number.isFinite(r.left) || !Array.isArray(r.members)) continue;
      const members = r.members.filter(okMember);
      if (members.length) this.raids.push({ area: r.area, left: r.left, members });
    }
    for (const [k, v] of Object.entries(s.wars ?? {})) {
      if (v && Number.isFinite(v.boss) && Number.isFinite(v.next)) this.wars.set(k, { boss: v.boss, next: Math.max(0, v.next) });
    }
    for (const g of [...(s.gifts ?? []), ...(s.gift ? [s.gift] : [])]) {
      if (g && typeof g.area === 'string' && okMember(g.bearer) && [g.left, g.essence, g.nutrients].every(Number.isFinite)) {
        this.giftList.push({ area: g.area, bearer: g.bearer, left: g.left, essence: g.essence, nutrients: g.nutrients });
      }
    }
  }
}
