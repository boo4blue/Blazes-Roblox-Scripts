import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { crownOf, pullOutOfCrowns } from '../../src/game/canopyAvoid';
import { CanopyCamera } from '../../src/config/webTuning';

describe('canopyAvoid (possession camera vs tree crowns)', () => {
  it('builds crowns for conifers and broadleaves, none for dead trees', () => {
    const c = crownOf({ x: 1, y: 2, z: 3, height: 10, kind: 1 })!;
    expect(c).toEqual({ x: 1, y: 2 + 10 * CanopyCamera.broadleaf.centre, z: 3, r: 10 * CanopyCamera.broadleaf.radius });
    expect(crownOf({ x: 0, y: 0, z: 0, height: 10, kind: 2 })).toBeNull();
  });
  it('pulls the camera in front of a crown on the line', () => {
    const pivot = new THREE.Vector3(0, 5, 0);
    const pos = new THREE.Vector3(10, 5, 0);
    const moved = pullOutOfCrowns(pivot, pos, [{ x: 8, y: 5, z: 0, r: 2 }]);
    expect(moved).toBe(true);
    expect(pos.x).toBeLessThan(8 - 2 - CanopyCamera.margin + 0.5);
    expect(pos.x).toBeGreaterThanOrEqual(CanopyCamera.minDistance - 1e-6);
  });
  it('leaves a clear line, and ignores crowns that hold the creature', () => {
    const pivot = new THREE.Vector3(0, 5, 0);
    const pos = new THREE.Vector3(10, 5, 0);
    expect(pullOutOfCrowns(pivot, pos, [{ x: 5, y: 20, z: 0, r: 2 }])).toBe(false);
    expect(pullOutOfCrowns(pivot, pos, [{ x: 0, y: 5, z: 0, r: 3 }])).toBe(false);
    expect(pos.x).toBe(10);
  });
  it('never comes closer than minDistance', () => {
    const pivot = new THREE.Vector3(0, 0, 0);
    const pos = new THREE.Vector3(6, 0, 0);
    pullOutOfCrowns(pivot, pos, [{ x: 3, y: 0, z: 0, r: 2.5 }]);
    expect(pos.x).toBeCloseTo(CanopyCamera.minDistance, 5);
  });
});
