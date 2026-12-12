// Fight slow-mo (user 2026-12-12): "when you get in a fight the world goes in slowmo ... depending on your speed and the
// speed of any monster in a fight with you the slowmo for the monster is less or more ... if you have a crapton more speed
// they might move at 1%".
//  - A blow (you hit something, something hits you) starts or extends a fight; it lasts HoldSeconds real seconds after
//    the last one. Creatures that go for you (their fight's foe is you) keep it going too.
//  - While it lasts the world runs at WorldScale (pushed on the clock's TimeScaleStack, so a slower menu wins).
//  - You (whatever you steer: a possessed creature, the spirit, a limb) move at full speed.
//  - A creature fighting you moves at WorldScale × (its speed ÷ your speed), clamped MinFoeScale..MaxFoeScale.
//  - Everything else runs at the world speed.
// Pure logic with a clock; app.ts feeds it blows and asks it for per-thing time multipliers. Numbers: timeTuning.json.
import type { FightTimeTuning } from '../data/timeTypes';
import type { TimeScaleStack } from '../core/timeScaleStack';

export class BulletTime {
  private lastBlow = -Infinity;
  /** Creature index -> real time it last fought you. */
  private readonly foes = new Map<number, number>();
  private pushId = -1;
  private now = 0;
  /** Your speed stat (whatever you steer), set every frame. */
  playerSpeed = 1;
  /** Creature index of the body you steer (a possessed creature), or -1. */
  playerIndex = -1;

  constructor(private readonly t: FightTimeTuning, private readonly stack: TimeScaleStack) {}

  /** A blow between you and `foe` (a creature index, or -1 when it is not a creature). */
  blow(foe = -1): void {
    this.lastBlow = this.now;
    if (foe >= 0 && foe !== this.playerIndex) this.foes.set(foe, this.now);
  }

  /** A creature is going for you this frame (keeps the fight on without a blow landing). */
  engaged(foe: number): void {
    if (foe < 0 || foe === this.playerIndex) return;
    this.foes.set(foe, this.now);
    this.lastBlow = Math.max(this.lastBlow, this.now - this.t.HoldSeconds + this.t.FoeMemorySeconds);
  }

  get active(): boolean {
    return this.now - this.lastBlow < this.t.HoldSeconds;
  }

  /** Real seconds of slow-mo left (HUD / tests). */
  get left(): number {
    return Math.max(0, this.t.HoldSeconds - (this.now - this.lastBlow));
  }

  /** Call once per frame with real time (s). Pushes / releases the world slow-mo. */
  update(realTime: number): void {
    this.now = realTime;
    for (const [i, at] of this.foes) if (realTime - at > this.t.FoeMemorySeconds) this.foes.delete(i);
    if (this.active && this.pushId < 0) this.pushId = this.stack.push(this.t.WorldScale, this.t.EaseSeconds);
    else if (!this.active && this.pushId >= 0) {
      this.stack.release(this.pushId);
      this.pushId = -1;
    }
  }

  isFoe(i: number): boolean {
    return this.active && this.foes.has(i);
  }

  foeCount(): number {
    return this.active ? this.foes.size : 0;
  }

  /** Fraction of real time a creature with this speed fighting you moves at. */
  foeScale(foeSpeed: number): number {
    const t = this.t;
    const ratio = foeSpeed / Math.max(this.playerSpeed, 1e-6);
    return Math.min(Math.max(t.WorldScale * ratio, t.MinFoeScale), t.MaxFoeScale);
  }

  /** A menu slower than the fight slows you and your foes too (by world scale ÷ WorldScale). */
  private menuFactor(worldScale: number): number {
    return Math.min(1, worldScale / this.t.WorldScale);
  }

  /** Multiplier on the world dt for the thing you steer: back to real time while the fight slows the world. */
  playerFactor(worldScale: number): number {
    if (!this.active || worldScale <= 1e-6) return 1;
    return this.menuFactor(worldScale) / worldScale;
  }

  /** Multiplier on the world dt for creature `i` with speed `speed` (1 = world speed). */
  creatureFactor(i: number, speed: number, worldScale: number): number {
    if (!this.active || worldScale <= 1e-6) return 1;
    if (i === this.playerIndex) return this.playerFactor(worldScale);
    if (!this.foes.has(i)) return 1;
    return (this.foeScale(speed) * this.menuFactor(worldScale)) / worldScale;
  }

  /** Ends any fight (leaving the game, a reload). */
  clear(): void {
    this.lastBlow = -Infinity;
    this.foes.clear();
    if (this.pushId >= 0) this.stack.release(this.pushId);
    this.pushId = -1;
  }
}
