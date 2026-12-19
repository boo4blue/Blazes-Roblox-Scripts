// Spirit Servant body animation, made in code on her model's skeleton (normalized VRM humanoid bones; the
// model faces +Z, her left is +X). Each frame every pose adds a rotation offset to the rest pose, scaled by
// its weight:
//  - float-walk: legs stride and knees bend in step with how far she moved, arms swing, a slight lean;
//  - idle: a slow arm drift (breathing / blinking / head sway stay in concept/anime/characters.js);
//  - flying: hover (legs dangle, arms out) blending into a fast flying lean (body forward, legs trailing,
//    arms back, head up) by speed, banking into turns, tilting up into a climb and down into a dive, a soft
//    leg flutter;
//  - crouch: the takeoff squat and the landing settle (spiritFlight.crouch());
//  - casts: Spirit Bolt (right arm thrust toward the target, upper body turns to it), Haunt (both arms
//    sweep wide, a lean back), Wisp Ward (arms cross over the chest).
// The bones characters.js animates every frame keep those axes (chest / upper chest x, shoulders z, neck y,
// head z): this file never writes them. Call update() BEFORE the character's own update (it copies the
// normalized bones to the mesh). All numbers: spiritTuning.json Anim. Real-time seconds (only the look).
import * as THREE from 'three';
import type { SpiritAnimTuning } from '../data/spiritTypes';

export type CastKind = 'bolt' | 'haunt' | 'ward';

export interface AnimInput {
  dt: number;
  time: number;
  /** m/s she moves across the ground right now (measured). */
  speed: number;
  /** m/s that counts as her full speed now (flying included). */
  maxSpeed: number;
  /** rad/s of heading change (positive = turning to her right). */
  turnRate: number;
  /** 0 on the ground .. 1 flying (spiritFlight.lift()). */
  lift: number;
  /** 0..1 takeoff / landing squat. */
  crouch: number;
  /** -1 (diving at full speed) .. 1 (climbing at full speed); 0 when level or not given. */
  climb?: number;
}

const BONES = [
  'hips',
  'spine',
  'neck',
  'leftUpperLeg',
  'rightUpperLeg',
  'leftLowerLeg',
  'rightLowerLeg',
  'leftFoot',
  'rightFoot',
  'leftUpperArm',
  'rightUpperArm',
  'leftLowerArm',
  'rightLowerArm',
] as const;
type BoneName = (typeof BONES)[number];
type Vec = [number, number, number];

const DEG = Math.PI / 180;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Frame-rate independent approach of `cur` to `to` (reaches ~63% in `seconds`). */
const ease = (cur: number, to: number, dt: number, seconds: number) => cur + (to - cur) * (1 - Math.exp(-dt / seconds));

export class SpiritAnimator {
  private bones = new Map<BoneName, THREE.Object3D>();
  private rest = new Map<BoneName, THREE.Euler>();
  private hipsRestY = 0;
  private off = new Map<BoneName, Vec>();
  private phase = 0;
  private walk = 0;
  private fly = 0;
  private fast = 0;
  private bank = 0;
  private tilt = 0;
  private cast: { kind: CastKind; t: number; dur: number; yaw: number } | null = null;

  constructor(
    private t: SpiritAnimTuning,
    bone: (name: string) => THREE.Object3D | null | undefined,
  ) {
    for (const n of BONES) {
      const b = bone(n);
      if (!b) continue;
      this.bones.set(n, b);
      this.rest.set(n, b.rotation.clone());
      this.off.set(n, [0, 0, 0]);
    }
    this.hipsRestY = this.bones.get('hips')?.position.y ?? 0;
  }

  /** A skill cast; yaw = radians from where she faces to the target (Spirit Bolt). */
  play(kind: CastKind, yaw = 0): void {
    const A = this.t;
    const dur = kind === 'bolt' ? A.CastSeconds : kind === 'haunt' ? A.HauntSeconds : A.WardSeconds;
    this.cast = { kind, t: 0, dur, yaw };
  }

  /** Current cast for tests / debug ('' when none). */
  get casting(): string {
    return this.cast?.kind ?? '';
  }

  /** Pose weights for tests / debug. */
  weights(): { walk: number; fly: number; fast: number; tilt: number } {
    return { walk: this.walk, fly: this.fly, fast: this.fast, tilt: this.tilt };
  }

  private add(n: BoneName, x: number, y = 0, z = 0): void {
    const o = this.off.get(n);
    if (!o) return;
    o[0] += x;
    o[1] += y;
    o[2] += z;
  }

  update(i: AnimInput): void {
    const A = this.t;
    const dt = Math.max(0, i.dt);
    for (const o of this.off.values()) o.fill(0);
    const speedFrac = clamp01(i.speed / Math.max(i.maxSpeed * A.FullSpeedFraction, 1e-6));
    this.walk = ease(this.walk, (1 - i.lift) * speedFrac, dt, A.MoveBlendSeconds);
    this.fly = ease(this.fly, i.lift, dt, A.FlyBlendSeconds);
    this.fast = ease(this.fast, i.lift * speedFrac, dt, A.FlyBlendSeconds);
    this.bank = ease(this.bank, Math.max(-1, Math.min(1, i.turnRate * A.FlyBankPerTurnRate)), dt, A.FlyBlendSeconds);
    this.tilt = ease(this.tilt, Math.max(-1, Math.min(1, i.climb ?? 0)) * i.lift, dt, A.FlyBlendSeconds);
    // One stride cycle = two steps.
    this.phase = (this.phase + i.speed * dt * A.StepsPerMeter * Math.PI) % (2 * Math.PI);

    // Float-walk.
    const w = this.walk * (1 - this.fly);
    if (w > 0) {
      const s = Math.sin(this.phase);
      const c = Math.cos(this.phase);
      this.add('leftUpperLeg', -A.WalkStrideDeg * DEG * s * w);
      this.add('rightUpperLeg', A.WalkStrideDeg * DEG * s * w);
      this.add('leftLowerLeg', A.WalkKneeDeg * DEG * Math.max(0, c) * w);
      this.add('rightLowerLeg', A.WalkKneeDeg * DEG * Math.max(0, -c) * w);
      this.add('leftUpperArm', A.WalkArmSwingDeg * DEG * s * w);
      this.add('rightUpperArm', -A.WalkArmSwingDeg * DEG * s * w);
      this.add('spine', A.WalkLeanDeg * DEG * w);
    }

    // Idle arm drift (fades out while moving or flying).
    const still = (1 - this.walk) * (1 - this.fly);
    const drift = A.IdleArmDriftDeg * DEG * still;
    this.add('leftUpperArm', drift * Math.sin(i.time * 2 * Math.PI * A.IdleArmDriftHz), 0, drift * 0.5);
    this.add('rightUpperArm', drift * Math.sin(i.time * 2 * Math.PI * A.IdleArmDriftHz + 1.3), 0, -drift * 0.5);

    // Flying: hover → fast flight by speed.
    const f = this.fly;
    if (f > 0) {
      const fast = Math.min(1, this.fast / Math.max(f, 1e-6));
      const lean = A.FlyHoverLeanDeg + (A.FlyLeanDeg - A.FlyHoverLeanDeg) * fast;
      this.add('hips', (lean * f - A.FlyClimbTiltDeg * this.tilt) * DEG, 0, A.FlyBankDeg * DEG * this.bank * f);
      const flutter = A.FlyLegFlutterDeg * DEG * Math.sin(i.time * 2 * Math.PI * A.FlyFlutterHz) * f;
      const thigh = (-A.HoverLegsDeg * (1 - fast) + A.FlyLegTrailDeg * fast) * DEG * f;
      const knee = (A.HoverKneeDeg * (1 - fast) + A.FlyKneeDeg * fast) * DEG * f;
      this.add('leftUpperLeg', thigh + flutter);
      this.add('rightUpperLeg', thigh - flutter);
      this.add('leftLowerLeg', knee);
      this.add('rightLowerLeg', knee);
      const out = A.FlyArmOutDeg * DEG * f;
      const back = A.FlyArmBackDeg * DEG * fast * f;
      this.add('leftUpperArm', back, 0, out);
      this.add('rightUpperArm', back, 0, -out);
      this.add('neck', -A.FlyHeadUpDeg * DEG * fast * f);
    }

    // Takeoff squat / landing settle: thighs forward, knees bent, feet kept flat, hips drop.
    const cr = clamp01(i.crouch);
    if (cr > 0) {
      const th = A.CrouchThighDeg * DEG * cr;
      const kn = A.CrouchKneeDeg * DEG * cr;
      for (const side of ['left', 'right'] as const) {
        this.add(`${side}UpperLeg`, -th);
        this.add(`${side}LowerLeg`, kn);
        this.add(`${side}Foot`, th - kn);
      }
      this.add('spine', A.CrouchLeanDeg * DEG * cr);
    }

    // Skill casts.
    if (this.cast) {
      const c = this.cast;
      c.t += dt;
      const k = clamp01(c.t / c.dur);
      const e = Math.sin(Math.PI * k);
      if (c.kind === 'bolt') {
        this.add('rightUpperArm', -A.CastArmDeg * DEG * e);
        const restElbow = this.rest.get('rightLowerArm')?.y ?? 0;
        this.add('rightLowerArm', 0, -restElbow * e);
        const tw = A.CastTwistDeg * DEG;
        this.add('spine', 0, Math.max(-tw, Math.min(tw, c.yaw)) * e);
      } else if (c.kind === 'haunt') {
        const a = A.HauntArmDeg * DEG * e;
        this.add('leftUpperArm', -a * 0.3, 0, a);
        this.add('rightUpperArm', -a * 0.3, 0, -a);
        this.add('spine', -A.HauntLeanBackDeg * DEG * e);
      } else {
        const a = A.WardArmDeg * DEG * e;
        const el = A.WardElbowDeg * DEG * e;
        this.add('leftUpperArm', -a);
        this.add('rightUpperArm', -a);
        this.add('leftLowerArm', 0, -el);
        this.add('rightLowerArm', 0, el);
      }
      if (k >= 1) this.cast = null;
    }

    for (const [n, b] of this.bones) {
      const r = this.rest.get(n)!;
      const o = this.off.get(n)!;
      if (n === 'neck') b.rotation.x = r.x + o[0]; // y belongs to the idle head sway
      else b.rotation.set(r.x + o[0], r.y + o[1], r.z + o[2]);
    }
    const hips = this.bones.get('hips');
    if (hips) hips.position.y = this.hipsRestY - A.CrouchDrop * cr;
  }
}
