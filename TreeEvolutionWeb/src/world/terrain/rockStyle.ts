// The stylised rock look from the tree tutorial, baked into a rock's vertex colours: big soft colour splotches,
// lighter "painted" edges where facets meet at a sharp angle, a darker foot, and a grass cap on the faces that
// look up (the `cap` attribute, drawn by render/rockLook.ts in the grass colour). Works on any flat-shaded
// (non-indexed) rock geometry that already has a `color` attribute; colours are multiplied, so white rocks
// tinted per instance keep their tint. Numbers: StoneStyle in webTuning.ts.
import * as THREE from 'three';
import { StoneStyle } from '../../config/webTuning';

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const key = (x: number, y: number, z: number) => `${Math.round(x * 2000)},${Math.round(y * 2000)},${Math.round(z * 2000)}`;

/** A smooth 3D value-ish noise from sines (cheap, seeded by `salt`), about -1..1. */
function splotch(x: number, y: number, z: number, salt: number): number {
  const f = StoneStyle.splotchScale;
  return (Math.sin(x * f + salt) * Math.sin(y * f * 1.3 + salt * 1.7) + Math.sin(z * f * 0.9 - salt * 0.6) * Math.sin(x * f * 0.7 + y * f * 0.5)) * 0.5;
}

/** Bakes the look into the geometry (made non-indexed / flat first if it is not) and returns it. `cap`: grass on top (false for stones
 *  that already carry moss). `bottom` / `top`: the rock's height range for the darker foot. */
export function stylizeRock(geometry: THREE.BufferGeometry, opts: { cap?: boolean; salt?: number; bottom?: number; top?: number } = {}): THREE.BufferGeometry {
  let g = geometry;
  if (g.index) {
    g = g.toNonIndexed(); // flat facets, the look this needs
    g.computeVertexNormals();
  }
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const col = g.getAttribute('color');
  if (!nor || !col) throw new Error('stylizeRock: needs normals and colours');
  const n = pos.count;
  // Smooth normal per corner: the average of the face normals that meet there.
  const sum = new Map<string, THREE.Vector3>();
  for (let i = 0; i < n; i++) {
    const k = key(pos.getX(i), pos.getY(i), pos.getZ(i));
    const v = sum.get(k) ?? sum.set(k, new THREE.Vector3()).get(k)!;
    v.x += nor.getX(i);
    v.y += nor.getY(i);
    v.z += nor.getZ(i);
  }
  for (const v of sum.values()) v.normalize();
  g.computeBoundingBox();
  const y0 = opts.bottom ?? g.boundingBox!.min.y;
  const y1 = opts.top ?? g.boundingBox!.max.y;
  const salt = opts.salt ?? 0;
  const capOn = opts.cap ?? true;
  const cap = new Float32Array(n);
  const face = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    face.set(nor.getX(i), nor.getY(i), nor.getZ(i));
    const smooth = sum.get(key(x, y, z))!;
    // 0 on a flat run of faces .. 1 on a sharp corner.
    const edge = clamp01((1 - face.dot(smooth)) * StoneStyle.edgeGain);
    const foot = clamp01((y - y0) / Math.max(y1 - y0, 1e-6) / StoneStyle.footHeight);
    const k = (1 + splotch(x, y, z, salt) * StoneStyle.splotch) * (1 + edge * StoneStyle.edgeLight) * (StoneStyle.footShade + (1 - StoneStyle.footShade) * foot);
    col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
    // Grass on faces looking up, fading in over a soft band; ragged by the splotch noise.
    if (capOn) cap[i] = clamp01((face.y - StoneStyle.capFromNy + splotch(x * 2.3, y, z * 2.3, salt + 5) * StoneStyle.capRagged) / StoneStyle.capSoftness);
  }
  col.needsUpdate = true;
  g.setAttribute('cap', new THREE.BufferAttribute(cap, 1));
  return g;
}
