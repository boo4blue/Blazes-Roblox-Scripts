// Spirit animator: poses move the right bones, casts finish, the idle head-sway axis is left alone.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SPIRIT } from '../../src/data/spiritTypes';
import { SpiritAnimator, type AnimInput } from '../../src/world/spiritAnimator';

function rig() {
  const bones = new Map<string, THREE.Object3D>();
  const anim = new SpiritAnimator(SPIRIT.Anim, (n) => {
    if (!bones.has(n)) bones.set(n, new THREE.Object3D());
    return bones.get(n)!;
  });
  return { anim, b: (n: string) => bones.get(n)! };
}
const input = (o: Partial<AnimInput>): AnimInput => ({ dt: 1 / 60, time: 0, speed: 0, maxSpeed: 4, turnRate: 0, lift: 0, crouch: 0, ...o });

describe('spirit animator', () => {
  it('strides when she moves on the ground', () => {
    const { anim, b } = rig();
    let maxThigh = 0;
    for (let i = 0; i < 120; i++) {
      anim.update(input({ time: i / 60, speed: 4 }));
      maxThigh = Math.max(maxThigh, Math.abs(b('leftUpperLeg').rotation.x));
    }
    expect(anim.weights().walk).toBeGreaterThan(0.9);
    expect(maxThigh).toBeGreaterThan(0.2);
  });

  it('leans forward into flight and banks into turns', () => {
    const { anim, b } = rig();
    for (let i = 0; i < 180; i++) anim.update(input({ time: i / 60, speed: 6, maxSpeed: 6, lift: 1, turnRate: 2 }));
    expect(anim.weights().fly).toBeGreaterThan(0.95);
    expect(b('hips').rotation.x).toBeGreaterThan((SPIRIT.Anim.FlyLeanDeg * 0.8 * Math.PI) / 180);
    expect(b('hips').rotation.z).toBeGreaterThan(0);
    expect(b('neck').rotation.x).toBeLessThan(0); // head up
  });

  it('tilts up into a climb and down into a dive, not on the ground', () => {
    const level = rig();
    const up = rig();
    const down = rig();
    const ground = rig();
    for (let i = 0; i < 180; i++) {
      const base = { time: i / 60, speed: 6, maxSpeed: 6, lift: 1 };
      level.anim.update(input(base));
      up.anim.update(input({ ...base, climb: 1 }));
      down.anim.update(input({ ...base, climb: -1 }));
      ground.anim.update(input({ time: i / 60, speed: 4, climb: 1 }));
    }
    const tilt = (SPIRIT.Anim.FlyClimbTiltDeg * Math.PI) / 180;
    expect(level.b('hips').rotation.x - up.b('hips').rotation.x).toBeCloseTo(tilt, 2);
    expect(down.b('hips').rotation.x - level.b('hips').rotation.x).toBeCloseTo(tilt, 2);
    expect(ground.anim.weights().tilt).toBe(0);
  });

  it('plays a bolt cast on the right arm and ends it', () => {
    const { anim, b } = rig();
    b('neck').rotation.y = 0.3; // idle head sway owns neck y
    anim.play('bolt', 0.2);
    let maxArm = 0;
    for (let i = 0; i < 60; i++) {
      anim.update(input({ time: i / 60 }));
      maxArm = Math.max(maxArm, -b('rightUpperArm').rotation.x);
    }
    expect(maxArm).toBeGreaterThan((SPIRIT.Anim.CastArmDeg * 0.9 * Math.PI) / 180);
    expect(anim.casting).toBe('');
    expect(b('neck').rotation.y).toBe(0.3);
  });

  it('squats on takeoff', () => {
    const { anim, b } = rig();
    anim.update(input({ crouch: 1 }));
    expect(b('leftLowerLeg').rotation.x).toBeCloseTo((SPIRIT.Anim.CrouchKneeDeg * Math.PI) / 180, 6);
    expect(b('hips').position.y).toBeCloseTo(-SPIRIT.Anim.CrouchDrop, 6);
  });
});
