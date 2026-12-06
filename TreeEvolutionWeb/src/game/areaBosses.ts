// Area bosses (web only, open world step C part 4). Each named area has its own animal (a few always
// roam it, coming back AreaLife.Wild.RespawnSeconds after they are gone) and at most one reigning boss: an
// evolved form of that animal leading 1–40 followers. Whether the followers stand in one cluster, in packs
// or spread out depends on the kind. The more followers, the higher the boss's level, health and defense.
// A reigning boss never drops below Boss.FloorFraction of its health: beaten, the player chooses (part 4c,
// game/bossChoice.ts + ui/bossMenu.ts) to let the spirit possess it, spare it or kill it.
// Once the reigning boss is gone (killed or tamed), the next one comes Boss.SpawnMinutes of play time
// later (time the game is open). Killing or taming the boss makes every living follower a tame. A reigning boss
// gains a level every Boss.LevelUpMinutes of play time; a spared boss with trust (and its followers) is peaceful
// until hurt, which breaks the trust.
// A reigning boss (a spared, trusting one too) gains one new follower every Boss.FollowerSpawnMinutes of play
// time while it has fewer than Boss.MaxFollowers living ones, so the ones that die come back slowly. Once its
// reign ends (killed or tamed) nothing spawns in that area until the next wild boss rises.
// The bodies live in world/areaLife/areaPopulation.ts; this file decides where they go and who leads whom.
import type { AreaLifeTuning, AreaKindTuning, GroupPattern } from '../data/areaLifeTypes';
import { areaDistance, type Area } from '../world/terrain/areas';
import type { AreaGroup, AreaPopulation, AreaSlot } from '../world/areaLife/areaPopulation';
import type { Interactable } from './interactable';
import { bossBeaten, spiritBossBlock } from './bossChoice';

const SPOT_TRIES = 48;

export interface AreaBossHost {
  rand(): number; // [0, 1)
  /** Dry land an animal may stand on (not in the lake or the stream). */
  dry(x: number, z: number): boolean;
  isFriendly(it: Interactable): boolean;
  befriend(it: Interactable): void;
  /** Area id the player is in now (bosses that rise there are announced), or null. */
  here(): string | null;
  notify(text: string): void;
  /** The tree's trust with a creature (0 = none). */
  trust(it: Interactable): number;
  /** Its trust is gone (attacked while it trusted the tree). */
  forgetTrust(it: Interactable): void;
  /** A tamed boss rules the area for the tree (game/bossRule.ts): no wild boss rises there meanwhile. */
  ruled?(areaId: string): boolean;
}

export interface AreaBossSave {
  areas: Record<string, { nextIn: number; boss: number | null; followers: number[] }>;
  strength: Record<string, number>; // boss slot index -> follower count it rose with
  homes: Record<string, [number, number]>; // slot index -> home (x, z)
  wildIn: Record<string, number>; // wild slot index -> seconds until it comes back
  spared?: number[]; // reigning bosses the player spared (they may be tamed with trust)
  growIn?: Record<string, number>; // area id -> play seconds until its boss gains a level
  grown?: Record<string, number>; // boss slot index -> levels gained over time
  spawnIn?: Record<string, number>; // area id -> play seconds until its boss gains a follower
}

interface AreaState {
  nextIn: number; // play seconds until the next boss may rise (counts only while none reigns)
  boss: number | null; // slot index of the reigning boss
  followers: Set<number>;
}

const randInt = (rand: () => number, lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));

/** A random spot inside `frac` of the area's outline where `ok` holds; widens to the whole area when that
 *  part is all water, and falls back to the centre only if nothing fits. */
export function spotInArea(a: Area, frac: number, rand: () => number, ok: (x: number, z: number) => boolean = () => true): { x: number; z: number } {
  for (const f of frac < 1 ? [frac, 1] : [frac]) {
    const r = Math.max(a.rx, a.rz) * f;
    for (let i = 0; i < SPOT_TRIES; i++) {
      const x = a.cx + (rand() * 2 - 1) * r;
      const z = a.cz + (rand() * 2 - 1) * r;
      if (areaDistance(a, x, z) <= f && ok(x, z)) return { x, z };
    }
  }
  return { x: a.cx, z: a.cz };
}

/**
 * Where n followers stand round a boss at (bx, bz). cluster: one tight group round it; pack: groups of
 * PackSize, the first round the boss and the rest elsewhere in the area; spread: each on its own. `spot`
 * gives a random spot in the area (the leash), `near` one close to a point.
 */
export function planFollowers(
  pattern: GroupPattern,
  n: number,
  boss: { x: number; z: number },
  packSize: [number, number],
  spacing: number,
  rand: () => number,
  spot: () => { x: number; z: number },
): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  const around = (c: { x: number; z: number }, count: number, ring: number) => {
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const r = ring * (0.5 + rand() * 0.5) * Math.sqrt((i + 1) / count);
      out.push({ x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r });
    }
  };
  if (pattern === 'cluster') around(boss, n, spacing * Math.max(1, Math.sqrt(n)));
  else if (pattern === 'spread') for (let i = 0; i < n; i++) out.push(spot());
  else {
    let left = n;
    let first = true;
    while (left > 0) {
      const size = Math.min(left, randInt(rand, packSize[0], packSize[1]));
      around(first ? boss : spot(), size, spacing * Math.max(1, Math.sqrt(size)));
      left -= size;
      first = false;
    }
  }
  return out;
}

/** World days a possessed boss takes to become the spirit's servant (normal bodies: her ServantDays). */
export function bossTameDays(t: AreaLifeTuning['Tame'], level: number, followers: number): number {
  return Math.min(t.MaxDays, t.BaseDays + t.DaysPerLevel * Math.max(0, level) + t.DaysPerFollower * Math.max(0, followers));
}

export class AreaBosses {
  private state = new Map<string, AreaState>();
  private strength = new Map<number, number>();
  private wildIn = new Map<number, number>();
  private spared = new Set<number>();
  private grown = new Map<number, number>(); // boss slot -> levels gained over time
  private growIn = new Map<string, number>(); // area id -> play s until the next level
  private spawnIn = new Map<string, number>(); // area id -> play s until the boss gains a follower

  constructor(
    private t: AreaLifeTuning,
    private pop: AreaPopulation,
    private host: AreaBossHost,
  ) {
    for (const g of pop.groups) this.state.set(g.area.t.Id, { nextIn: 0, boss: null, followers: new Set() });
  }

  /** A new world: every boss and follower slot hidden, the wild animals scattered over their areas. */
  start(): void {
    for (const g of this.pop.groups) {
      for (const s of [...g.bosses, ...g.followers]) s.it?.consume();
      for (const s of g.wild) this.placeWild(g, s);
    }
  }

  private alive(s: AreaSlot): boolean {
    const it = s.it;
    return !!it && it.isAvailable() && it.isCreatureForm();
  }

  /** Living and not on the tree's side. */
  private wildNow(s: AreaSlot): boolean {
    return this.alive(s) && !this.host.isFriendly(s.it!);
  }

  private free(s: AreaSlot): boolean {
    return !!s.it?.isConsumed();
  }

  private rollLevel(k: AreaKindTuning): number {
    return randInt(this.host.rand, k.Level[0], k.Level[1]);
  }

  private placeWild(g: AreaGroup, s: AreaSlot): void {
    const p = spotInArea(g.area, this.t.Wild.SpreadFraction, this.host.rand, this.host.dry);
    this.pop.place(s, p.x, p.z, this.rollLevel(g.kind));
  }

  /** The reigning boss of an area (a living, wild boss slot), or null. */
  reigning(areaId: string): AreaSlot | null {
    const st = this.state.get(areaId);
    const s = st?.boss != null ? this.pop.slot(st.boss) : undefined;
    return s && this.wildNow(s) ? s : null;
  }

  /** The followers a boss rose with (0 for anything that is not a boss). */
  followersOf(it: Interactable): number {
    return this.strength.get(it.index) ?? 0;
  }

  isBoss(it: Interactable): boolean {
    return this.pop.slot(it.index)?.role === 'boss';
  }

  /** Living followers of the reigning boss of its area. */
  following(boss: Interactable): Interactable[] {
    const slot = this.pop.slot(boss.index);
    const st = slot ? this.state.get(slot.area.t.Id) : undefined;
    if (!st || st.boss !== boss.index) return [];
    return [...st.followers].map((i) => this.pop.slot(i)).filter((s): s is AreaSlot => !!s && this.wildNow(s)).map((s) => s.it!);
  }

  /** Max-health multiplier from its followers (1 for everything that is not a boss). */
  healthScale(it: Interactable): number {
    return 1 + this.followersOf(it) * this.t.Boss.HealthPerFollower;
  }

  /** Defense multiplier (creatureStats: damage taken ÷ this) from its followers. */
  defenseScale(it: Interactable): number {
    return 1 + this.followersOf(it) * this.t.Boss.DefensePerFollower;
  }

  /** Play seconds until the area's next boss may rise (0 while one reigns or is due). */
  nextIn(areaId: string): number {
    return this.reigning(areaId) ? 0 : (this.state.get(areaId)?.nextIn ?? 0);
  }

  /** Dev tools / tests: the next boss of every area rises now. */
  hurry(): void {
    for (const st of this.state.values()) st.nextIn = 0;
  }

  /** The boss leading its area right now (alive, not on the tree's side). */
  isReigning(it: Interactable): boolean {
    const slot = this.pop.slot(it.index);
    return !!slot && slot.role === 'boss' && this.state.get(slot.area.t.Id)?.boss === it.index && this.wildNow(slot);
  }

  /** Lowest health damage can take a reigning boss to (Interactable.floor); 0 for anything else. */
  floor(it: Interactable): number {
    return !this.executing && this.isReigning(it) ? this.t.Boss.FloorFraction * it.maxHealth() : 0;
  }
  private executing = false;

  /** A reigning boss beaten down to the floor: it yields and stays put until the tree chooses (creature AI hook). */
  beaten(it: Interactable): boolean {
    return this.isReigning(it) && bossBeaten(this.t.Boss, it.getHealth(), it.maxHealth());
  }

  /** World days the spirit needs inside a boss before it is her servant; undefined for other bodies. */
  tameDays(it: Interactable): number | undefined {
    return this.isBoss(it) ? bossTameDays(this.t.Tame, it.getLevel(), this.followersOf(it)) : undefined;
  }

  /** The spirit's extra rule for a reigning boss's body ('' = she may take it). */
  spiritTakeBlock(it: Interactable, spiritLevel: number): string {
    return this.isReigning(it) ? spiritBossBlock(this.t, spiritLevel, { level: it.getLevel(), health: it.getHealth(), maxHealth: it.maxHealth() }) : '';
  }

  /** Spare: it gets its strength back (Boss.SpareHealFraction), keeps its reign and now trusts the tree a
   *  little: it may be tamed with trust (Life Essence, fruit; Tame.SpareTrust given now). */
  spare(it: Interactable): void {
    if (!this.isReigning(it)) return;
    it.healBy(Math.max(0, this.t.Boss.SpareHealFraction * it.maxHealth() - it.getHealth()));
    this.spared.add(it.index);
  }

  wasSpared(it: Interactable): boolean {
    return this.spared.has(it.index);
  }

  /** Trust a boss needs beyond a normal creature's (more for higher levels and more followers). */
  extraTrust(it: Interactable): number {
    if (!this.isBoss(it)) return 0;
    const m = this.t.Tame;
    return Math.min(m.MaxExtraTrust, Math.round(m.TrustPerLevel * it.getLevel() + m.TrustPerFollower * this.followersOf(it)));
  }

  /** Why a reigning boss will not take trust yet ('' when it may: spared, or not a reigning boss). */
  trustBlock(it: Interactable): string {
    return this.isReigning(it) && !this.spared.has(it.index) ? 'It does not trust you: beat it, then spare it' : '';
  }

  /** Kill: the reign ends (its followers become tames), then the floor lets go. Returns the followers taken. */
  kill(it: Interactable): number {
    if (!this.isReigning(it)) return 0;
    const taken = this.endReign(it);
    this.executing = true;
    try {
      for (let k = 0; k < 8 && it.isCreatureForm() && it.getHealth() > 0; k++) it.applyDamage(it.maxHealth() * 100, true);
    } finally {
      this.executing = false;
    }
    return taken;
  }

  /** A spared boss that still trusts the tree, and its followers: they start no fights with the tree's side. */
  peaceful(it: Interactable): boolean {
    const slot = this.pop.slot(it.index);
    const st = slot ? this.state.get(slot.area.t.Id) : undefined;
    if (!slot || !st || st.boss == null || !this.spared.has(st.boss)) return false;
    if (it.index !== st.boss && !st.followers.has(it.index)) return false;
    const b = this.pop.slot(st.boss);
    return !!b?.it && this.wildNow(b) && this.host.trust(b.it) > 0;
  }

  /** It was hurt: a peaceful boss or follower breaks with the tree — the trust is gone and they fight again. */
  hurt(it: Interactable): void {
    if (!this.peaceful(it)) return;
    const slot = this.pop.slot(it.index)!;
    const st = this.state.get(slot.area.t.Id)!;
    const boss = this.pop.slot(st.boss!)!.it!;
    this.spared.delete(boss.index);
    this.host.forgetTrust(boss);
    const n = this.following(boss).length;
    this.host.notify(`You attacked a creature that trusted you · the ${slot.kind.BossName} and its ${n} follower${n === 1 ? '' : 's'} turn on you`);
  }

  /** Levels a boss has gained over time (Boss.LevelUpMinutes each). */
  grownLevels(it: Interactable): number {
    return this.grown.get(it.index) ?? 0;
  }

  /** Play seconds until the reigning boss of the area gains a level (Infinity when it cannot). */
  levelUpIn(areaId: string): number {
    const b = this.reigning(areaId);
    if (!b?.it || this.grownLevels(b.it) >= (this.t.Boss.MaxGrowthLevels ?? Infinity)) return Infinity;
    return this.growIn.get(areaId) ?? this.t.Boss.LevelUpMinutes * 60;
  }

  /** Play seconds until the reigning boss of the area gains a follower (Infinity: no boss, at Boss.MaxFollowers,
   *  or no free follower slot). */
  followerIn(areaId: string): number {
    const g = this.pop.groups.find((x) => x.area.t.Id === areaId);
    const b = this.reigning(areaId);
    if (!g || !b?.it || this.following(b.it).length >= this.t.Boss.MaxFollowers) return Infinity;
    if (!g.followers.some((s) => this.free(s))) return Infinity;
    return this.spawnIn.get(areaId) ?? this.t.Boss.FollowerSpawnMinutes * 60;
  }

  /** The reign ends (killed, or tamed): every living follower becomes a tame and the clock starts. */
  endReign(boss: Interactable): number {
    const slot = this.pop.slot(boss.index);
    const st = slot ? this.state.get(slot.area.t.Id) : undefined;
    if (!slot || !st || st.boss !== boss.index) return 0;
    const tamed = this.following(boss);
    for (const f of tamed) this.host.befriend(f);
    st.boss = null;
    st.followers.clear();
    st.nextIn = this.t.Boss.SpawnMinutes * 60;
    this.spared.delete(boss.index);
    return tamed.length;
  }

  /** playDt: real seconds the game ran this frame. */
  update(playDt: number): void {
    for (const g of this.pop.groups) {
      const st = this.state.get(g.area.t.Id)!;
      // Wild animals come back a while after they are gone.
      for (const s of g.wild) {
        if (!this.free(s)) {
          this.wildIn.delete(s.index);
          continue;
        }
        const left = (this.wildIn.get(s.index) ?? this.t.Wild.RespawnSeconds) - playDt;
        if (left > 0) this.wildIn.set(s.index, left);
        else {
          this.wildIn.delete(s.index);
          this.placeWild(g, s);
        }
      }
      // A boss that died on its own (not through the choice) still ends its reign.
      if (st.boss != null) {
        const b = this.pop.slot(st.boss);
        if (b && !this.wildNow(b)) {
          if (b.it && this.alive(b)) this.endReign(b.it); // became friendly some other way
          else {
            st.boss = null;
            st.nextIn = this.t.Boss.SpawnMinutes * 60;
            // Followers of a boss that simply died go back to being wild animals of the area.
            st.followers.clear();
          }
        }
      }
      // Followers that died or left are no longer counted.
      for (const i of [...st.followers]) {
        const s = this.pop.slot(i);
        if (!s || !this.wildNow(s)) st.followers.delete(i);
      }
      if (st.boss != null) {
        this.grow(g.area.t.Id, st.boss, playDt);
        this.spawnFollowers(g, st, playDt);
        continue;
      }
      this.spawnIn.delete(g.area.t.Id);
      if (this.host.ruled?.(g.area.t.Id)) continue; // its clock waits while a tamed boss rules there
      st.nextIn = Math.max(0, st.nextIn - playDt);
      if (st.nextIn <= 0) this.rise(g, st);
    }
  }

  /** A reigning boss grows stronger with play time: one level every Boss.LevelUpMinutes (no cap unless MaxGrowthLevels is set). */
  private grow(areaId: string, bossIndex: number, playDt: number): void {
    const it = this.pop.slot(bossIndex)?.it;
    if (!it || !this.isReigning(it)) return;
    const every = this.t.Boss.LevelUpMinutes * 60;
    let left = (this.growIn.get(areaId) ?? every) - playDt;
    while (left <= 0 && this.grownLevels(it) < (this.t.Boss.MaxGrowthLevels ?? Infinity)) {
      it.setLevel(it.getLevel() + 1); // keeps its health fraction
      this.grown.set(it.index, this.grownLevels(it) + 1);
      left += every;
    }
    this.growIn.set(areaId, Math.max(0, left));
  }

  /** One new follower every Boss.FollowerSpawnMinutes while the boss has fewer than Boss.MaxFollowers. At the
   *  cap (or with no free slot) the clock waits full, so a follower that dies is replaced a whole period later. */
  private spawnFollowers(g: AreaGroup, st: AreaState, playDt: number): void {
    const id = g.area.t.Id;
    const b = this.t.Boss;
    const every = b.FollowerSpawnMinutes * 60;
    const boss = this.reigning(id);
    if (!boss?.it) return;
    let left = (this.spawnIn.get(id) ?? every) - playDt;
    while (left <= 0) {
      const slot = g.followers.find((s) => this.free(s));
      if (!slot || this.following(boss.it).length >= b.MaxFollowers) {
        left = every;
        break;
      }
      const home = this.pop.home(boss);
      const [p] = planFollowers(g.kind.Group.Pattern, 1, home, g.kind.Group.PackSize, g.kind.Group.PackSpread, this.host.rand, () =>
        spotInArea(g.area, b.LeashFraction, this.host.rand, this.host.dry),
      );
      const at = areaDistance(g.area, p.x, p.z) <= b.LeashFraction && this.host.dry(p.x, p.z) ? p : spotInArea(g.area, b.LeashFraction, this.host.rand, this.host.dry);
      this.pop.place(slot, at.x, at.z, this.rollLevel(g.kind));
      st.followers.add(slot.index);
      left += every;
    }
    if (this.following(boss.it).length >= b.MaxFollowers || !g.followers.some((s) => this.free(s))) left = every;
    this.spawnIn.set(id, Math.max(0, left));
  }

  private rise(g: AreaGroup, st: AreaState): void {
    const slot = g.bosses.find((s) => this.free(s));
    const room = g.followers.filter((s) => this.free(s));
    if (!slot) return; // every boss slot holds a tamed boss: none can rise here
    const b = this.t.Boss;
    const n = Math.min(room.length, randInt(this.host.rand, b.Followers[0], b.Followers[1]));
    const home = spotInArea(g.area, b.HomeFraction, this.host.rand, this.host.dry);
    const def = slot.it?.levelDef();
    const rolled = def ? randInt(this.host.rand, def.MinLevel, def.MaxLevel) : 1;
    this.strength.set(slot.index, n);
    this.spared.delete(slot.index);
    this.grown.delete(slot.index);
    this.growIn.delete(g.area.t.Id);
    this.spawnIn.delete(g.area.t.Id);
    this.pop.place(slot, home.x, home.z, rolled + Math.round(n * b.LevelPerFollower));
    const spots = planFollowers(g.kind.Group.Pattern, n, home, g.kind.Group.PackSize, g.kind.Group.PackSpread, this.host.rand, () =>
      spotInArea(g.area, b.LeashFraction, this.host.rand, this.host.dry),
    );
    st.boss = slot.index;
    st.followers.clear();
    spots.forEach((p, i) => {
      const f = room[i];
      const inside = areaDistance(g.area, p.x, p.z) <= b.LeashFraction && this.host.dry(p.x, p.z) ? p : spotInArea(g.area, b.LeashFraction, this.host.rand, this.host.dry);
      this.pop.place(f, inside.x, inside.z, this.rollLevel(g.kind));
      st.followers.add(f.index);
    });
    if (this.host.here() === g.area.t.Id) this.host.notify(`${g.kind.BossName} rises in ${g.area.t.Name} · ${n} ${g.kind.Name}${n === 1 ? '' : 's'} follow it`);
  }

  toSave(): AreaBossSave {
    const areas: AreaBossSave['areas'] = {};
    for (const [id, st] of this.state) areas[id] = { nextIn: st.nextIn, boss: st.boss, followers: [...st.followers] };
    const strength: AreaBossSave['strength'] = {};
    for (const [i, n] of this.strength) strength[i] = n;
    const homes: AreaBossSave['homes'] = {};
    for (const s of this.pop.slots) {
      if (this.free(s)) continue;
      const h = this.pop.home(s);
      homes[s.index] = [h.x, h.z];
    }
    const wildIn: AreaBossSave['wildIn'] = {};
    for (const [i, v] of this.wildIn) wildIn[i] = v;
    const growIn: Record<string, number> = {};
    for (const [k, v] of this.growIn) growIn[k] = v;
    const grown: Record<string, number> = {};
    for (const [k, v] of this.grown) grown[k] = v;
    const spawnIn: Record<string, number> = {};
    for (const [k, v] of this.spawnIn) spawnIn[k] = v;
    return { areas, strength, homes, wildIn, spared: [...this.spared], growIn, grown, spawnIn };
  }

  /** After the objects are restored (which slots are alive comes from them). */
  restore(s: AreaBossSave | undefined): void {
    if (!s) {
      this.start();
      return;
    }
    for (const [id, a] of Object.entries(s.areas ?? {})) {
      const st = this.state.get(id);
      if (!st || !a) continue;
      st.nextIn = Number.isFinite(a.nextIn) ? Math.max(0, a.nextIn) : 0;
      st.boss = typeof a.boss === 'number' && this.pop.slot(a.boss)?.role === 'boss' ? a.boss : null;
      st.followers = new Set((a.followers ?? []).filter((i) => this.pop.slot(i)?.role === 'follower'));
    }
    this.strength.clear();
    for (const [k, n] of Object.entries(s.strength ?? {})) if (Number.isFinite(n)) this.strength.set(Number(k), Math.max(0, Math.round(n)));
    for (const [k, h] of Object.entries(s.homes ?? {})) {
      const slot = this.pop.slot(Number(k));
      if (slot && Array.isArray(h) && h.every(Number.isFinite)) this.pop.setHome(slot, h[0], h[1]);
    }
    this.wildIn.clear();
    for (const [k, v] of Object.entries(s.wildIn ?? {})) if (Number.isFinite(v)) this.wildIn.set(Number(k), Math.max(0, v));
    this.spared = new Set((s.spared ?? []).filter((i) => Number.isFinite(i) && this.pop.slot(i)?.role === 'boss'));
    this.growIn.clear();
    for (const [k, v] of Object.entries(s.growIn ?? {})) if (Number.isFinite(v) && this.state.has(k)) this.growIn.set(k, Math.max(0, v));
    this.grown.clear();
    for (const [k, v] of Object.entries(s.grown ?? {})) if (Number.isFinite(v)) this.grown.set(Number(k), Math.max(0, Math.round(v)));
    this.spawnIn.clear();
    for (const [k, v] of Object.entries(s.spawnIn ?? {})) if (Number.isFinite(v) && this.state.has(k)) this.spawnIn.set(k, Math.max(0, v));
  }
}
