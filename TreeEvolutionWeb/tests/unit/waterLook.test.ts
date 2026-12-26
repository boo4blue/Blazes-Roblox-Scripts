import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { applyWaterLook, markPondEdges, waveGradient } from '../../src/render/waterLook';
import { lakeGeometry, streamGeometry } from '../../src/world/water/waterView';
import type { Lake, Stream } from '../../src/world/water/waterBodies';

function markPondEdgesOn(g: THREE.BufferGeometry): THREE.BufferAttribute {
  markPondEdges(g);
  return g.getAttribute('waterDisc') as THREE.BufferAttribute;
}

describe('better water (visual upgrade 7)', () => {
  it('ripples move with time and drift with the flow', () => {
    const a = waveGradient(3, 4, 0);
    const b = waveGradient(3, 4, 1.5);
    expect(a).not.toEqual(b);
    expect(Math.hypot(...a)).toBeLessThan(1); // gentle slopes, not spikes
    // Flowing water at time t looks like still water shifted back along the flow.
    const t = 2;
    const flowing = waveGradient(3, 4, t, 0.9, 0);
    const shifted = waveGradient(3 - 0.9 * t, 4, t);
    expect(flowing[0]).toBeCloseTo(shifted[0], 6);
    expect(flowing[1]).toBeCloseTo(shifted[1], 6);
  });

  it('patches the shader: waves into the normal, reflection + foam before the output', () => {
    const shader = {
      uniforms: {},
      vertexShader: 'void main() {\n#include <project_vertex>\n}',
      fragmentShader: 'void main() {\n#include <normal_fragment_maps>\n#include <aomap_fragment>\n#include <opaque_fragment>\n}',
    } as unknown as THREE.WebGLProgramParametersWithUniforms;
    const time = { value: 0 };
    applyWaterLook(shader, time);
    expect(shader.uniforms.uWaterTime).toBe(time);
    expect(shader.vertexShader).toContain('vWaterEdge = waterEdge;');
    expect(shader.fragmentShader).toContain('normal = normalize((viewMatrix * vec4(wN, 0.0)).xyz);');
    expect(shader.fragmentShader).toContain('wFoam');
    expect(shader.fragmentShader).toContain('reflectedLight.directSpecular = min(');
    expect(shader.fragmentShader.indexOf('wFoam')).toBeLessThan(shader.fragmentShader.indexOf('#include <opaque_fragment>'));
  });

  it("the lake covers only its wet ground and foams where it is shallow", () => {
    // A bowl: ground rises from -2 at the centre; water level 0, so the shore is a circle of radius 10.
    const ground = (x: number, z: number) => -2 + (x * x + z * z) / 50;
    const lake = { x: 0, z: 0, radius: 20, level: 0 } as Lake;
    const g = lakeGeometry(lake, ground, 1, 0.6)!;
    const pos = g.getAttribute('position');
    const edge = g.getAttribute('waterEdge');
    let maxR = 0;
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getZ(i));
      maxR = Math.max(maxR, r);
      expect(pos.getY(i)).toBe(0);
      const depth = -ground(pos.getX(i), pos.getZ(i));
      expect(edge.getX(i)).toBeCloseTo(1 - Math.min(Math.max(depth / 0.6, 0), 1), 5);
    }
    expect(maxR).toBeLessThan(12.5); // dry ground beyond the shore is left out
    expect(maxR).toBeGreaterThan(10); // ... but the grid reaches the shore
    const centre = [...Array(pos.count).keys()].find((i) => pos.getX(i) === 0 && pos.getZ(i) === 0)!;
    expect(edge.getX(centre)).toBe(0); // deep water: no foam
    // Faces up.
    const n = g.index!;
    const p = (k: number) => new THREE.Vector3().fromBufferAttribute(pos, n.getX(k));
    const up = new THREE.Vector3().subVectors(p(1), p(0)).cross(new THREE.Vector3().subVectors(p(2), p(0)));
    expect(up.y).toBeGreaterThan(0);
    // No water at all: nothing to draw.
    expect(lakeGeometry({ ...lake, level: -5 }, ground, 1, 0.6)).toBeNull();
  });

  it('the stream has banks that foam, a calm middle and flows downstream', () => {
    const s = { name: 's', width: 3, length: 20, points: [[0, 1, 0], [10, 0.5, 0], [20, 0, 0]] } as Stream;
    const g = streamGeometry(s, 0.1, 0.9, 0.2, 0.35);
    expect(g.getAttribute('position').count).toBe(15);
    expect(Array.from(g.getAttribute('waterEdge').array).slice(0, 5)).toEqual([1, 0.35, 0, 0.35, 1].map((v) => Math.fround(v)));
    // The banks are the full width apart; the band points sit 0.2 × the half width in.
    const pos = g.getAttribute('position');
    expect(pos.getZ(0) - pos.getZ(4)).toBeCloseTo(3, 5);
    expect(pos.getZ(0) - pos.getZ(1)).toBeCloseTo(0.3, 5);
    const flow = g.getAttribute('waterFlow');
    expect(flow.getX(7)).toBeCloseTo(0.9, 5); // along +x, the way the path runs
    expect(flow.getY(7)).toBeCloseTo(0, 5);
    expect(g.index!.count).toBe(2 * 4 * 2 * 3);
    const nrm = g.getAttribute('normal');
    for (let i = 0; i < nrm.count; i++) expect(nrm.getY(i)).toBeGreaterThan(0.9);
  });

  it("a core pond foams round its rim, even an uneven one", () => {
    // A fan: the centre and an uneven rim (radius 2 or 2.5 by turns).
    const g = new THREE.BufferGeometry();
    const p = [0, 0, 0];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = i % 2 ? 2.5 : 2;
      p.push(Math.cos(a) * r, 0, Math.sin(a) * r);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    const u = markPondEdgesOn(g);
    expect(u.getZ(0)).toBeCloseTo(2.25, 5); // the centre: the rim's mean
    expect(u.getZ(1)).toBeCloseTo(2, 5); // each rim point: its own distance
    expect(u.getZ(2)).toBeCloseTo(2.5, 5);
  });

  it('every water mesh carries all three water attributes (a missing one would read garbage)', () => {
    const ground = (x: number, z: number) => -2 + (x * x + z * z) / 50;
    const lake = lakeGeometry({ x: 0, z: 0, radius: 20, level: 0 } as Lake, ground, 1, 0.6)!;
    const stream = streamGeometry({ name: 's', width: 3, length: 10, points: [[0, 0, 0], [10, 0, 0]] } as Stream, 0.1, 0.9, 0.2, 0.35);
    const pond = new THREE.CircleGeometry(2, 8);
    markPondEdges(pond);
    for (const g of [lake, stream, pond]) {
      const n = g.getAttribute('position').count;
      expect(g.getAttribute('waterEdge').count).toBe(n);
      expect(g.getAttribute('waterFlow').count).toBe(n);
      expect(g.getAttribute('waterDisc').count).toBe(n);
    }
    expect(Array.from(lake.getAttribute('waterDisc').array).every((v) => v === 0)).toBe(true);
    expect(Array.from(pond.getAttribute('waterEdge').array).every((v) => v === 0)).toBe(true);
  });

  it("a core pond's centre is the middle of its bounds", () => {
    const g = new THREE.CircleGeometry(2, 16);
    g.rotateX(-Math.PI / 2);
    g.translate(5, 0.2, -3);
    markPondEdges(g);
    const d = g.getAttribute('waterDisc');
    for (let i = 0; i < d.count; i++) {
      expect(d.getX(i)).toBeCloseTo(5, 5); // centre x
      expect(d.getY(i)).toBeCloseTo(-3, 5); // centre z
      if (i > 0) expect(d.getZ(i)).toBeCloseTo(2, 5); // the rim's radius
    }
  });
});
