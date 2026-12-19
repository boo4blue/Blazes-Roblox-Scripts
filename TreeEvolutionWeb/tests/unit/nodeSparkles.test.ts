import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { sparkleNodes } from '../../src/world/underground/nodeSparkles';
import type { BuriedObject } from '../../src/world/underground/undergroundField';

const obj = (kind: BuriedObject['kind'], id: number): BuriedObject =>
  ({ id, kind, label: kind, pos: new THREE.Vector3(), radius: 0.3, cracked: false, resource: null, amount: 1, capacity: 1, gone: false, path: null, sensedUntil: 0, version: 0, link: null }) as BuriedObject;

describe('node sparkles', () => {
  it('sparkle on mineral veins and mana crystals only', () => {
    const list = [obj('rock', 0), obj('mineral', 1), obj('water', 2), obj('crystal', 3), obj('bone', 4)];
    expect(sparkleNodes(list).map((o) => o.id)).toEqual([1, 3]);
  });
});
