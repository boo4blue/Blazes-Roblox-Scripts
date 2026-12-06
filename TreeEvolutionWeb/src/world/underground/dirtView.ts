// Draws the diggable dirt chambers (underground system phase 2; game/underground/dirtVolume.ts): one mesh per chunk
// that has a surface (dirtMesher.ts), remeshed only when a dig touched it. Lambert-lit by the underground ambient and
// tip light, fogged, vertex-coloured (two dirt tones mixed by noise, darker towards the chamber floor, specks), with
// small crumbly lumps pushed along the normals.
// GrowthScene shows the group only underground. Numbers: DirtLook (webTuning.ts).
import * as THREE from 'three';
import { DirtLook as L } from '../../config/webTuning';
import { valueNoise3, type Chamber, type DirtVolume } from '../../game/underground/dirtVolume';
import { meshChunk } from './dirtMesher';

const LIGHT = new THREE.Color(L.light);
const DARK = new THREE.Color(L.dark);

/** Per-vertex colours for a chunk of chamber `ch`. */
function colours(ch: Chamber, pos: Float32Array): Float32Array {
  const out = new Float32Array(pos.length);
  const c = new THREE.Color();
  const h = (ch.ny - 1) * ch.t.CellSize;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i];
    const y = pos[i + 1];
    const z = pos[i + 2];
    const m = 0.5 + 0.5 * valueNoise3(x * L.mixScale, y * L.mixScale, z * L.mixScale, ch.spec.seed + 7);
    c.copy(DARK).lerp(LIGHT, m);
    const up = Math.max(0, Math.min(1, (y - ch.origin.y) / h));
    let k = 1 - L.floorDark * (1 - up);
    const s = valueNoise3(x * L.speckleScale, y * L.speckleScale, z * L.speckleScale, ch.spec.seed + 13);
    k *= 1 + L.speckle * (s > 0.6 ? 1.4 : s < -0.6 ? -0.8 : 0);
    out[i] = c.r * k;
    out[i + 1] = c.g * k;
    out[i + 2] = c.b * k;
  }
  return out;
}

/** Crumbly lumps: pushes each vertex along its normal by seeded noise of its position (same vertex, same push, so
 *  neighbouring chunks still meet). */
function bump(ch: Chamber, pos: Float32Array, nrm: Float32Array): void {
  for (let i = 0; i < pos.length; i += 3) {
    const k = L.bump * valueNoise3(pos[i] * L.bumpScale, pos[i + 1] * L.bumpScale, pos[i + 2] * L.bumpScale, ch.spec.seed + 29);
    pos[i] += nrm[i] * k;
    pos[i + 1] += nrm[i + 1] * k;
    pos[i + 2] += nrm[i + 2] * k;
  }
}

export class DirtView {
  readonly group = new THREE.Group();
  private readonly material = new THREE.MeshLambertMaterial({ vertexColors: true });
  /** chamber id -> chunk key -> mesh */
  private readonly meshes = new Map<string, Map<number, THREE.Mesh>>();
  private seen = -1;

  constructor(private readonly dirt: DirtVolume) {}

  /** Chunk meshes drawn (tests). */
  get count(): number {
    let n = 0;
    for (const m of this.meshes.values()) n += m.size;
    return n;
  }

  update(): void {
    if (this.dirt.version === this.seen) return;
    this.seen = this.dirt.version;
    for (const [id, chunks] of this.meshes) {
      if (this.dirt.chambers.has(id)) continue;
      for (const m of chunks.values()) this.drop(m);
      this.meshes.delete(id);
    }
    for (const ch of this.dirt.chambers.values()) {
      let chunks = this.meshes.get(ch.id);
      if (!chunks) this.meshes.set(ch.id, (chunks = new Map()));
      for (const key of ch.takeDirty()) {
        const old = chunks.get(key);
        if (old) {
          this.drop(old);
          chunks.delete(key);
        }
        const cx = key % ch.chunksX;
        const cy = Math.floor(key / ch.chunksX) % ch.chunksY;
        const cz = Math.floor(key / (ch.chunksX * ch.chunksY));
        const m = meshChunk(ch, cx, cy, cz);
        if (!m) continue;
        bump(ch, m.positions, m.normals);
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
        g.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3));
        g.setAttribute('color', new THREE.BufferAttribute(colours(ch, m.positions), 3));
        g.setIndex(new THREE.BufferAttribute(m.indices, 1));
        g.computeBoundingSphere();
        const mesh = new THREE.Mesh(g, this.material);
        this.group.add(mesh);
        chunks.set(key, mesh);
      }
    }
  }

  private drop(m: THREE.Mesh): void {
    this.group.remove(m);
    m.geometry.dispose();
  }
}
