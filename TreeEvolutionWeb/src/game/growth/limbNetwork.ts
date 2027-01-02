// The tree's whole root and branch network: the starting limbs, growing / retracting the one being
// controlled, splitting a tip into thinner tips, pulling split tips back into their parent, tip
// limits and saving. Each limb's path is real geometry that obstacles and bounds act on.
import * as THREE from 'three';
import type { GrowthTuning, LimbKindTuning } from '../../data/growthTypes';
import type { TreeResources } from '../treeResources';
import { costPerMetre, growthSpeed, maxLength, splitChildRadius } from './growthCosts';
import { headingDirection, resolveMove, steerHeading, steerToward, type GrowthSpace, type SteerInput } from './growthSteering';
import { Limb, type BranchType, type LimbKind, type LimbSave } from './limb';
import { NO_MODS, type LimbMods } from './limbUpgrades';

export interface GrowthContext {
  resources: TreeResources;
  rootReachBonus: number; // Deep Roots fraction
  branchReachBonus?: number; // Long Boughs fraction
  vineReachBonus?: number; // Long Vines fraction
  boostFactor: number; // Mana-branch transfer speed factor
  /** `limb`: the root being moved (its Digging Roots depth); left out for new limbs. */
  space(kind: LimbKind, limb?: Limb): GrowthSpace;
}

export interface StepResult {
  grew: number; // metres
  retracted: number;
  removed: boolean; // a split tip was pulled fully back into its parent
}

const DEADZONE = 0.05; // inputs are already dead-zoned by the joystick; this only absorbs float noise
const WITHER_RECOVER_FRACTION = 0.5; // a withered limb works again at this fraction of its health
const ROOT_DIVE_STEP = 0.22; // the first root segment dives under the soil over this horizontal distance
const START_STEPS = 24;
const ROOT_BASE_OUT = 1.1; // starting roots leave the trunk this many trunk radii from its centre
const BRANCH_BASE_OUT = 0.6; // starting branches sit this many trunk radii out (inside the bark)
const MIN_GROW_FACTOR = 0.1; // a speed malus never stops a root / vine
const BRANCH_TYPES: BranchType[] = ['none', 'thorn', 'fruit', 'mana', 'sensory', 'spirit'];

export class LimbNetwork {
  readonly limbs: Limb[] = [];
  private nextId = 1;
  /** Evolution upgrade effects (LimbControl sets them every frame). */
  mods: LimbMods = NO_MODS;
  /** The root chosen as Taproot (its split tips count too), or null. */
  taprootId: number | null = null;

  constructor(
    readonly g: GrowthTuning,
    readonly origin: THREE.Vector3, // trunk base, world space
    public trunkRadius: number, // metres; fitTrunk changes it when the tree changes form
    private ground: (x: number, z: number) => number,
  ) {}

  tuning(kind: LimbKind): LimbKindTuning {
    return kind === 'root' ? this.g.Roots : kind === 'vine' ? this.g.Vines : this.g.Branches;
  }

  byId(id: number): Limb | undefined {
    return this.limbs.find((l) => l.id === id);
  }

  ofKind(kind: LimbKind): Limb[] {
    return this.limbs.filter((l) => l.kind === kind);
  }

  children(limb: Limb): Limb[] {
    return this.limbs.filter((l) => l.parent === limb);
  }

  /** Growing tips of a kind (limbs that have not split). */
  tipCount(kind: LimbKind): number {
    return this.limbs.filter((l) => l.kind === kind && !l.sealed).length;
  }

  totalLength(kind: LimbKind): number {
    return this.ofKind(kind).reduce((s, l) => s + l.length, 0);
  }

  /** Height multiplier of the branch attach heights (the tree's form; fitTrunk sets it). */
  heightScale = 1;

  /** Where a limb that starts on the trunk belongs for the current trunk radius / height. */
  private trunkAnchor(limb: Limb, index: number): THREE.Vector3 {
    const base = limb.base();
    const flat = new THREE.Vector3(base.x - this.origin.x, 0, base.z - this.origin.z);
    if (flat.lengthSq() < 1e-10) flat.copy(headingDirection(limb.yaw, 0)).setY(0);
    flat.normalize();
    if (limb.kind === 'root' || limb.kind === 'vine') {
      const p = this.origin.clone().addScaledVector(flat, this.trunkRadius * ROOT_BASE_OUT);
      p.y = this.ground(p.x, p.z) + (limb.kind === 'root' ? this.g.Roots.FlareHeight : this.g.Vines.BaseHeight);
      return p;
    }
    const heights = this.g.Branches.AttachHeights;
    const p = this.origin.clone().addScaledVector(flat, this.trunkRadius * BRANCH_BASE_OUT);
    p.y += heights[Math.min(index, heights.length - 1)] * this.heightScale;
    return p;
  }

  /**
   * The trunk changed size (Advanced Tree Evolution part 4): every limb that starts on the trunk is moved
   * (with its split tips) so it starts on the new trunk's surface and, for branches, at the scaled attach
   * height. Works from where the limbs are now, so calling it again with the same values moves nothing
   * (a reload re-fits without saved data). Returns how many limbs moved.
   */
  fitTrunk(radius: number, heightScale: number): number {
    this.trunkRadius = radius;
    this.heightScale = heightScale;
    const onTrunk = this.limbs.filter((l) => !l.parent).sort((a, b) => a.id - b.id);
    let moved = 0;
    for (const kind of ['root', 'branch', 'vine'] as LimbKind[]) {
      onTrunk
        .filter((l) => l.kind === kind)
        .forEach((l, i) => {
          const delta = this.trunkAnchor(l, i).sub(l.base());
          if (delta.lengthSq() < 1e-10) return;
          for (const x of this.withDescendants(l)) {
            for (const p of x.points) p.add(delta);
            x.changed();
            moved++;
          }
        });
    }
    return moved;
  }

  private withDescendants(limb: Limb): Limb[] {
    const out = [limb];
    for (let i = 0; i < out.length; i++) out.push(...this.children(out[i]));
    return out;
  }

  /** Three roots around the trunk base and the living branches on the trunk. */
  createStarting(space: (kind: LimbKind) => GrowthSpace): void {
    this.limbs.length = 0;
    this.nextId = 1;
    const r = this.g.Roots;
    for (let i = 0; i < r.StartCount; i++) {
      const yaw = -30 + (360 / r.StartCount) * i;
      const flat = headingDirection(yaw, 0);
      const base = this.origin.clone().addScaledVector(flat, this.trunkRadius * ROOT_BASE_OUT);
      base.y = this.ground(base.x, base.z) + r.FlareHeight;
      const dive = base.clone().addScaledVector(flat, ROOT_DIVE_STEP);
      dive.y = this.ground(dive.x, dive.z) - r.StartDepth;
      const limb = new Limb(this.nextId++, 'root', `Root ${i + 1}`, r, r.StartRadius, [base, dive, dive.clone()], yaw, r.StartPitchDeg);
      this.growFree(limb, r.StartLength, space('root'));
      this.limbs.push(limb);
    }
    const b = this.g.Branches;
    for (let i = 0; i < b.StartCount; i++) {
      const yaw = 40 + (360 / b.StartCount) * i;
      const flat = headingDirection(yaw, 0);
      const base = this.origin.clone().addScaledVector(flat, this.trunkRadius * BRANCH_BASE_OUT);
      base.y += b.AttachHeights[i] * this.heightScale;
      const limb = new Limb(this.nextId++, 'branch', `Branch ${i + 1}`, b, b.StartRadius, [base, base.clone()], yaw, b.StartPitchDeg);
      this.growFree(limb, b.StartLength, space('branch'));
      this.limbs.push(limb);
    }
  }

  /** Vines that start on the trunk (split tips not counted). */
  vineCount(): number {
    return this.limbs.filter((l) => l.kind === 'vine' && !l.parent).length;
  }

  /**
   * A new vine (Creeping Vines): starts at the trunk base between the roots, heads a little down so it creeps
   * along the ground, and spreads around the trunk by the golden angle so vines do not overlap.
   */
  addVine(space: GrowthSpace): Limb {
    const v = this.g.Vines;
    const n = this.vineCount();
    const yaw = 10 + n * 137.5;
    const flat = headingDirection(yaw, 0);
    const base = this.origin.clone().addScaledVector(flat, this.trunkRadius * ROOT_BASE_OUT);
    base.y = this.ground(base.x, base.z) + v.BaseHeight;
    const limb = new Limb(this.nextId++, 'vine', `Vine ${n + 1}`, v, v.StartRadius, [base, base.clone()], yaw, v.StartPitchDeg);
    this.growFree(limb, v.StartLength, space);
    this.limbs.push(limb);
    this.updateActivity(limb);
    return limb;
  }

  /** Grows without cost (starting shape / split stubs) along the limb's heading. */
  private growFree(limb: Limb, length: number, space: GrowthSpace): void {
    const step = length / START_STEPS;
    for (let i = 0; i < START_STEPS; i++) {
      const dir = headingDirection(limb.yaw, limb.pitch);
      const m = resolveMove(limb.tip(), dir, step, limb.tipRadius(), space);
      if (m.blocked) break;
      limb.extend(m.dir, m.point.distanceTo(limb.tip()));
    }
  }

  maxLength(limb: Limb, rootReachBonus: number, branchReachBonus = 0, vineReachBonus = 0): number {
    return maxLength(limb, rootReachBonus, branchReachBonus, vineReachBonus);
  }

  /** Why the limb cannot be pulled back right now ('' if it can). */
  retractBlock(limb: Limb): string {
    const kids = this.children(limb);
    if (kids.length > 0) return `Pull back ${kids.map((k) => k.name).join(' and ')} first`;
    return '';
  }

  /** Minimum length: split tips can be pulled all the way back into their parent. */
  private minLength(limb: Limb): number {
    return limb.parent ? 0 : limb.t.MinLength;
  }

  /**
   * One frame of control (world time). forward > 0 grows (costs Nature Energy per metre),
   * forward < 0 retracts (heals a damaged limb). While growing with an aim (control mode), the tip
   * turns toward where the player looks; otherwise turn / vertical bend it.
   */
  step(limb: Limb, input: SteerInput, dt: number, ctx: GrowthContext): StepResult {
    const out: StepResult = { grew: 0, retracted: 0, removed: false };
    const t = limb.t;
    limb.blockReason = '';
    if (limb.boostSeconds > 0) limb.boostSeconds = Math.max(0, limb.boostSeconds - dt);
    if ((!limb.withered || this.mods.recoverInPlace) && limb.health < limb.maxHealth) limb.heal(t.HealthRegenPerSecond * (1 + this.mods.regen) * dt, WITHER_RECOVER_FRACTION);
    const homing = limb.retractTo >= 0; // a combined limb going home (Uncombine)
    const forward = limb.autoRetract || homing ? -1 : input.forward;
    if (dt <= 0) return out;
    if (!limb.sealed && !limb.withered && !input.toward) {
      if (input.aim && forward > DEADZONE) [limb.yaw, limb.pitch] = steerToward(limb.yaw, limb.pitch, input.aim.yaw, input.aim.pitch, dt, t);
      else [limb.yaw, limb.pitch] = steerHeading(limb.yaw, limb.pitch, input, dt, t);
    }

    if (forward > DEADZONE) {
      const max = maxLength(limb, ctx.rootReachBonus, ctx.branchReachBonus ?? 0, ctx.vineReachBonus ?? 0);
      if (limb.sealed) limb.blockReason = `Split into ${this.children(limb).map((k) => k.name).join(' and ')}`;
      else if (limb.withered) limb.blockReason = 'Withered - pull it back to heal';
      else if (limb.connection !== null || limb.surfaceConnection !== null) limb.blockReason = 'Connected - disconnect to grow';
      else if (limb.wrapping !== null || limb.surfaceWrap !== null) limb.blockReason = 'Holding a creature - release it to grow';
      else if (limb.length + limb.bulkUsed() >= max - 1e-6) limb.blockReason = `Max length ${max.toFixed(1)} m${limb.bulkFrom >= 0 ? ' (the thick part uses more)' : ''}`;
      else {
        const g = limb.group;
        // Combined (limbGroup.ts): the members' Energy costs summed, and each metre uses 1 + lengthRate of the budget.
        const perMetre = g ? g.energyPerMetre : costPerMetre(t, limb.baseRadius);
        const budget = (max - limb.length - limb.bulkUsed()) / (1 + (g ? g.lengthRate : limb.bulkRate));
        let dist = Math.min(growthSpeed(limb, ctx.boostFactor) * (input.speedScale ?? 1) * Math.min(forward, 1) * dt, budget);
        if (input.toward) dist = Math.min(dist, input.toward.distanceTo(limb.tip()));
        const energy = ctx.resources.get('NatureEnergy');
        if (perMetre > 0) dist = Math.min(dist, energy / perMetre);
        if (dist <= 1e-7) limb.blockReason = 'Not enough Nature Energy';
        else {
          const heading = input.toward ? input.toward.clone().sub(limb.tip()).normalize() : headingDirection(limb.yaw, limb.pitch);
          const m = resolveMove(limb.tip(), heading, dist, limb.tipRadius(), ctx.space(limb.kind, limb));
          if (m.blocked) limb.blockReason = m.blocked;
          else {
            const moved = m.point.distanceTo(limb.tip());
            if (g && g.size > 1) {
              if (limb.bulkFrom < 0) limb.bulkFrom = limb.length;
              limb.bulkExtra = Math.max(limb.bulkExtra, g.radiusAdd);
              limb.bulkRate = Math.max(limb.bulkRate, g.lengthRate);
              limb.bulkStrands = Math.max(limb.bulkStrands, g.size);
            }
            limb.extend(m.dir, moved);
            if (m.slid || input.toward) {
              const d = m.dir;
              limb.yaw = (Math.atan2(d.z, d.x) * 180) / Math.PI;
              limb.pitch = Math.min(Math.max((Math.asin(Math.min(Math.max(d.y, -1), 1)) * 180) / Math.PI, -t.MaxPitchDeg), t.MaxPitchDeg);
            }
            ctx.resources.drain('NatureEnergy', moved * perMetre);
            out.grew = moved;
          }
        }
      }
    } else if (forward < -DEADZONE) {
      const block = this.retractBlock(limb);
      if (block) {
        limb.blockReason = block;
        limb.autoRetract = false;
        limb.retractTo = -1;
      } else {
        const floor = Math.max(this.minLength(limb), homing ? limb.retractTo : 0, input.floor ?? 0);
        const got = limb.retract(t.RetractSpeed * Math.min(-forward, 1) * dt, floor);
        out.retracted = got;
        if (got > 1e-6) {
          limb.connection = null; // pulling back tears the root out of what it was tapped into
          limb.heal(got * t.HealPerRetractMetre, WITHER_RECOVER_FRACTION);
        }
        if (limb.parent && limb.length <= 1e-3 && floor <= 0) {
          this.remove(limb);
          out.removed = true;
          return out;
        }
        if (homing && limb.length <= floor + 1e-4) limb.retractTo = -1; // home
        else if (got <= 1e-6) {
          limb.blockReason = 'Fully pulled back';
          limb.autoRetract = false;
          limb.retractTo = -1;
        }
      }
    }
    this.updateActivity(limb, out);
    return out;
  }

  updateActivity(limb: Limb, r: StepResult = { grew: 0, retracted: 0, removed: false }): void {
    limb.activity = limb.withered
      ? 'withered'
      : limb.sealed
        ? 'split'
        : r.grew > 0
          ? 'growing'
          : r.retracted > 0
            ? 'retracting'
            : limb.wrapping !== null || limb.surfaceWrap !== null
              ? 'wrapping'
              : limb.connection !== null || limb.surfaceConnection !== null
                ? 'connected'
                : limb.held
                  ? 'holding'
                  : 'idle';
  }

  /** Tip limit including Wild Boughs / Hungry Roots; vines: MaxTips per vine on the trunk. */
  maxTips(kind: LimbKind): number {
    if (kind === 'vine') return this.g.Vines.MaxTips * Math.max(1, this.vineCount());
    const t = kind === 'root' ? this.g.Roots : this.g.Branches;
    return t.MaxTips + (kind === 'root' ? this.mods.rootTips : this.mods.branchTips);
  }

  /** Depth (m) of a limb's tip below the ground right above it (0 above ground). */
  tipDepth(limb: Limb): number {
    const p = limb.tip();
    return Math.max(0, this.ground(p.x, p.z) - p.y);
  }

  /** Is this limb the Taproot or split from it? */
  isTaproot(limb: Limb): boolean {
    for (let l: Limb | null = limb; l; l = l.parent) if (l.id === this.taprootId) return true;
    return false;
  }

  /** Puts the current upgrade effects onto every limb (call once per frame, before stepping). */
  applyMods(): void {
    if (this.taprootId !== null && !this.limbs.some((l) => l.id === this.taprootId)) this.taprootId = null;
    const m = this.mods;
    for (const l of this.limbs) {
      const tap = l.kind === 'root' && this.isTaproot(l);
      const was = l.maxHealth;
      l.inTaproot = tap;
      // Roots combined into the Taproot raise all its bonuses (user 2026-12-12: +25% per extra root).
      const combo = tap ? this.taprootCombo(l) : 1;
      l.healthFactor = tap ? 1 + m.taprootHealth * combo : 1;
      l.extraDepth = l.kind !== 'root' ? 0 : tap ? m.rootDepth * this.g.Combine.TaprootDepthScale * combo : m.rootDepth;
      if (l.maxHealth !== was && was > 0) l.health = Math.min(l.maxHealth, l.health * (l.maxHealth / was));
      l.damageFactor = m.damageTaken;
      // Wild Boughs / Fast Boughs, Fast Roots, Fast Vines (new ones never below MIN_GROW_FACTOR).
      l.growFactor = l.kind === 'branch' ? 1 + m.branchGrowSpeed : Math.max(MIN_GROW_FACTOR, 1 + (l.kind === 'root' ? m.rootGrowSpeed : m.vineGrowSpeed));
      l.absorbFactor = tap ? 1 + m.taprootDepth * this.tipDepth(l) * combo : 1;
    }
  }

  /** Taproot bonus multiplier: 1 + TaprootBonusPerLimb per extra root twisted into it (its combined part, or the group
   *  being steered right now, whichever is bigger). */
  taprootCombo(l: Limb): number {
    const roots = Math.max(l.group?.size ?? 1, l.bulkStrands, 1);
    return 1 + this.g.Combine.TaprootBonusPerLimb * (roots - 1);
  }

  /** Deepest any root may reach below the bedrock line now (the drawn floor follows it). */
  deepestExtra(): number {
    let d = 0;
    for (const l of this.limbs) if (l.kind === 'root') d = Math.max(d, l.extraDepth);
    return d;
  }

  /** Why the limb cannot split ('' if it can). */
  splitBlock(limb: Limb, resources: TreeResources): string {
    const t = limb.t;
    if (limb.sealed) return 'Already split';
    if (limb.withered) return 'Withered - pull it back to heal';
    if (limb.length < t.MinSplitLength) return `Grow it to ${t.MinSplitLength.toFixed(1)} m to split`;
    if (splitChildRadius(limb) <= 0) return 'Too thin to split again';
    if (this.tipCount(limb.kind) + this.splitCount(limb) - 1 > this.maxTips(limb.kind)) return `Tip limit reached (${this.maxTips(limb.kind)})`;
    if (resources.get('NatureEnergy') + 1e-9 < t.SplitEnergy) return `Needs ${t.SplitEnergy} Nature Energy`;
    return '';
  }

  /** Tips a split makes: SplitCount, plus Forked Growth's extra sub-branches for a branch. */
  splitCount(limb: Limb): number {
    return Math.max(1, Math.round(limb.t.SplitCount)) + (limb.kind === 'branch' ? this.mods.splitChildren : 0);
  }

  /** Divides the tip into splitCount() thinner tips fanned around its heading. */
  split(limb: Limb, ctx: GrowthContext): { ok: boolean; reason: string; children: Limb[] } {
    const reason = this.splitBlock(limb, ctx.resources);
    if (reason) return { ok: false, reason, children: [] };
    const t = limb.t;
    if (!ctx.resources.spend([{ Resource: 'NatureEnergy', Amount: t.SplitEnergy }])) return { ok: false, reason: 'Not enough Nature Energy', children: [] };
    const radius = splitChildRadius(limb);
    const n = this.splitCount(limb);
    const kids: Limb[] = [];
    const space = ctx.space(limb.kind, limb);
    for (let i = 0; i < n; i++) {
      const offset = n === 1 ? 0 : -t.SplitAngleDeg + (2 * t.SplitAngleDeg * i) / (n - 1);
      const tip = limb.tip().clone();
      const child = new Limb(this.nextId++, limb.kind, this.childName(limb, i), t, radius, [tip, tip.clone()], limb.yaw + offset, limb.pitch, limb, limb.points.length - 1);
      child.type = limb.type;
      this.growFree(child, t.ChildStartLength, space);
      this.limbs.push(child);
      kids.push(child);
    }
    if (limb.held) {
      kids[0].held = limb.held;
      limb.held = null;
    }
    limb.connection = null;
    limb.wrapping = null;
    limb.autoRetract = false;
    limb.sealed = true;
    limb.fruit = 0;
    limb.spirit = false;
    limb.changed();
    for (const l of [limb, ...kids]) this.updateActivity(l);
    return { ok: true, reason: '', children: kids };
  }

  private childName(parent: Limb, i: number): string {
    const endsWithDigit = /\d$/.test(parent.name);
    return endsWithDigit ? `${parent.name}${String.fromCharCode(97 + i)}` : `${parent.name}${i + 1}`;
  }

  /** Removes a fully retracted split tip; what it held passes to the parent. */
  remove(limb: Limb): void {
    if (this.children(limb).length > 0) return;
    const i = this.limbs.indexOf(limb);
    if (i < 0) return;
    this.limbs.splice(i, 1);
    const parent = limb.parent;
    if (parent) {
      if (limb.held && !parent.held) parent.held = limb.held;
      if (this.children(parent).length === 0) {
        parent.sealed = false;
        parent.changed();
      }
      this.updateActivity(parent);
    }
  }

  /** Nearest point on any root to p within maxDist (soil creatures home in on roots). */
  nearestRootPoint(p: THREE.Vector3, maxDist: number): { limb: Limb; point: THREE.Vector3; dist: number } | null {
    let best: { limb: Limb; point: THREE.Vector3; dist: number } | null = null;
    let bestSq = maxDist * maxDist;
    for (const l of this.limbs) {
      if (l.kind !== 'root') continue;
      for (let i = 1; i < l.points.length; i++) {
        const q = l.points[i];
        const d = q.distanceToSquared(p);
        if (d < bestSq) {
          bestSq = d;
          best = { limb: l, point: q, dist: Math.sqrt(d) };
        }
      }
    }
    return best;
  }

  toSave(): LimbSave[] {
    return this.limbs.map((l) => l.toSave());
  }

  /** Rebuilds the network from a save. Returns false (and leaves it unchanged) if the data is bad. */
  restore(saves: LimbSave[] | undefined): boolean {
    if (!Array.isArray(saves) || saves.length === 0) return false;
    const sorted = [...saves].sort((a, b) => a.id - b.id);
    const built: Limb[] = [];
    for (const s of sorted) {
      if ((s.kind !== 'root' && s.kind !== 'branch' && s.kind !== 'vine') || !Array.isArray(s.points) || s.points.length < 6 || s.points.length % 3 !== 0) return false;
      if (!s.points.every(Number.isFinite) || ![s.id, s.radius, s.yaw, s.pitch, s.health].every(Number.isFinite)) return false;
      const t = this.tuning(s.kind);
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < s.points.length && pts.length < t.MaxPoints; i += 3) pts.push(new THREE.Vector3(s.points[i], s.points[i + 1], s.points[i + 2]));
      if (pts.length < 2) return false;
      const parent = s.parent >= 0 ? built.find((b) => b.id === s.parent) ?? null : null;
      if (s.parent >= 0 && !parent) return false;
      const limb = new Limb(s.id, s.kind, String(s.name ?? `Limb ${s.id}`), t, Math.max(s.radius, t.MinRadius), pts, s.yaw, s.pitch, parent, Math.max(0, Math.round(s.attach) || 0));
      limb.health = Math.min(Math.max(s.health, 0), t.MaxHealth);
      limb.withered = !!s.withered;
      limb.sealed = !!s.sealed;
      limb.type = BRANCH_TYPES.includes(s.type) ? s.type : 'none';
      limb.connection = typeof s.connection === 'number' ? s.connection : null;
      limb.held = s.held && (s.held.source === 'underground' || s.held.source === 'surface') && Number.isFinite(s.held.id) ? { source: s.held.source, id: s.held.id } : null;
      limb.fruit = Number.isFinite(s.fruit) ? Math.min(Math.max(s.fruit, 0), 1) : 0;
      limb.spirit = !!s.spirit;
      if (s.bulk && s.bulk.every(Number.isFinite)) {
        [limb.bulkFrom, limb.bulkExtra, limb.bulkRate] = s.bulk;
        // Older saves: work the strand count back from the extra radius (ThicknessPerLimb × (n − 1) / 2).
        limb.bulkStrands = s.bulk.length > 3 ? s.bulk[3]! : Math.round((limb.bulkExtra * 2) / this.g.Combine.ThicknessPerLimb) + 1;
      }
      built.push(limb);
    }
    // Older saves: cut out the loops a tip piled up grinding in one spot (only limbs that can still grow).
    for (const l of built) if (!l.sealed && !built.some((k) => k.parent === l)) l.untangle();
    // A sealed limb must still have children, otherwise it could never grow again.
    for (const l of built) if (l.sealed && !built.some((k) => k.parent === l)) l.sealed = false;
    this.limbs.length = 0;
    this.limbs.push(...built);
    this.nextId = Math.max(...built.map((l) => l.id)) + 1;
    for (const l of built) this.updateActivity(l);
    return true;
  }
}
