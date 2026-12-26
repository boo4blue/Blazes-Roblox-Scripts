// Fight slow-mo (game/bulletTime.ts, user 2026-12-12): world at 25% during a fight, you at full speed, a foe at
// 25% × its speed ÷ yours (1%..100%), a slower menu slows everyone, and it ends HoldSeconds after the last blow.
import { describe, expect, it } from 'vitest';
import { BulletTime } from '../../src/game/bulletTime';
import { TimeScaleStack } from '../../src/core/timeScaleStack';
import { TIME } from '../../src/data/timeTypes';

const F = TIME.Fight;

describe('bullet time', () => {
  it('slows the world on a blow and lets go HoldSeconds after the last one', () => {
    const stack = new TimeScaleStack();
    const b = new BulletTime(F, stack);
    b.update(10);
    expect(b.active).toBe(false);
    b.blow(4);
    b.update(10.1);
    expect(b.active).toBe(true);
    expect(stack.getTarget()).toBeCloseTo(F.WorldScale, 5);
    b.update(10 + F.HoldSeconds + 0.01);
    expect(b.active).toBe(false);
    expect(stack.getTarget()).toBe(1);
  });

  it('you at full speed; foes by their speed over yours, clamped; others at world speed', () => {
    const b = new BulletTime(F, new TimeScaleStack());
    b.playerIndex = 1;
    b.playerSpeed = 2;
    b.update(0);
    b.blow(4);
    b.update(0.1);
    const w = F.WorldScale;
    expect(b.playerFactor(w) * w).toBeCloseTo(1, 5); // real time
    expect(b.creatureFactor(1, 2, w) * w).toBeCloseTo(1, 5);
    expect(b.creatureFactor(4, 2, w) * w).toBeCloseTo(w, 5); // same speed: world speed
    expect(b.creatureFactor(4, 4, w) * w).toBeCloseTo(w * 2, 5); // twice as fast
    expect(b.creatureFactor(4, 0.001, w) * w).toBeCloseTo(F.MinFoeScale, 5); // you are far faster: 1%
    expect(b.creatureFactor(4, 100, w) * w).toBeCloseTo(F.MaxFoeScale, 5);
    expect(b.creatureFactor(9, 5, w)).toBe(1); // not in the fight
  });

  it('a slower menu slows you and your foes too', () => {
    const b = new BulletTime(F, new TimeScaleStack());
    b.update(0);
    b.blow(3);
    b.update(0.1);
    const menu = 0.05;
    expect(b.playerFactor(menu) * menu).toBeCloseTo(menu / F.WorldScale, 5);
    expect(b.creatureFactor(3, 1, menu) * menu).toBeCloseTo(F.WorldScale * (menu / F.WorldScale), 5);
  });

  it('a creature going for you keeps the fight on', () => {
    const b = new BulletTime(F, new TimeScaleStack());
    b.update(0);
    b.engaged(7);
    b.update(0.1);
    expect(b.active).toBe(true);
    expect(b.isFoe(7)).toBe(true);
  });
});
