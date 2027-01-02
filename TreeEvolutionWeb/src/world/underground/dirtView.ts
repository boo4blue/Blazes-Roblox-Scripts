// Draws the diggable dirt chambers (underground system phase 2; game/underground/dirtVolume.ts): one mesh per chunk
// that has a surface (dirtMesher.ts), remeshed only when a dig touched it. Lambert-lit by the underground ambient and
// tip light, fogged, vertex-coloured (two dirt tones mixed by noise, darker towards the chamber floor, specks), with
// small crumbly lumps pushed along the normals.
// GrowthScene shows the group only underground. Caves (spec.surface, phase 4) go in `above` instead, shown from the
// surface too (through the terrain hole at the mouth): their dirt fades darker with depth under the ground
// (CaveLook) and loses depth ties to the terrain (their dirt ceiling sits just under it). Numbers: DirtLook,
// CaveLook (webTuning.ts).
import * as THREE from 'three';
import { CaveLook, DirtLook as L } from '../../config/webTuning';
import { valueNoise3, type Chamber, type DirtVolume } from '../../game/underground/dirtVolume';
import { meshChunk } from './dirtMesher';

const LIGHT = new THREE.Color(L.light);
const DARK = new THREE.Color(L.dark);

/** Per-vertex colours for a chunk of chamber `ch` (`ground`: caves darken with depth under it). */
function colours(ch: Chamber, pos: Float32Array, ground?: (x: number, z: number) => number): Float32Array {
  const out = new Float32Array(pos.length);
  const c = new THREE.Color();
  const h = (ch.ny - 1) * ch.t.CellSize;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i];
    const y = pos[i + 1];
    const z = pos[i + 2];
    const m = 0.5 + 0.5 * valueNoise3(x * L.mixScale, y * L.mixScale, z * L.mixScale, ch.spec.seed + 7);
    c.copy(DARK).lerp(LIGHT, m);
    // Soil blocks overlap their neighbours: no per-block floor shading, so the overlap draws the same colour twice.
    const up = ch.spec.soil ? 1 : Math.max(0, Math.min(1, (y - ch.origin.y) / h));
    let k = 1 - L.floorDark * (1 - up);
    const s = valueNoise3(x * L.speckleScale, y * L.speckleScale, z * L.speckleScale, ch.spec.seed + 13);
    k *= 1 + L.speckle * (s > 0.6 ? 1.4 : s < -0.6 ? -0.8 : 0);
    if (ch.spec.surface && ground) k *= 1 - (1 - CaveLook.deepDark) * Math.max(0, Math.min(1, (ground(x, z) - y) / CaveLook.fadeDepth));
    out[i] = c.r * k;
    out[i + 1] = c.g * k;
    out[i + 2] = c.b * k;
  }
  return out;
}

/** Daylight falling in through a cave's mouth (spec.tubes[0], the entry shaft): 1 at the shaft fading to 0 at
 *  CaveLook.daylightReach, squared. Drawn as the dirt's own colour added as glow (caveMaterial). */
function daylight(ch: Chamber, pos: Float32Array): Float32Array {
  const out = new Float32Array(pos.length / 3);
  const tb = ch.spec.tubes?.[0];
  if (!tb) return out;
  const a = new THREE.Vector3(tb[0], tb[1], tb[2]);
  const ab = new THREE.Vector3(tb[3], tb[4], tb[5]).sub(a);
  const len2 = Math.max(1e-6, ab.lengthSq());
  const p = new THREE.Vector3();
  for (let i = 0; i < out.length; i++) {
    p.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    const k = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / len2));
    const d = p.distanceTo(a.clone().addScaledVector(ab, k));
    const f = Math.max(0, 1 - d / CaveLook.daylightReach);
    out[i] = CaveLook.daylight * f * f;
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
  /** Nests: shown underground only. */
  readonly group = new THREE.Group();
  /** Caves: shown from the surface too. */
  readonly above = new THREE.Group();
  private readonly material = new THREE.MeshLambertMaterial({ vertexColors: true });
  private readonly caveMaterial = new THREE.MeshLambertMaterial({
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: CaveLook.polygonOffset,
    polygonOffsetUnits: CaveLook.polygonOffset,
  });
  /** chamber id -> chunk key -> mesh */
  private readonly meshes = new Map<string, Map<number, THREE.Mesh>>();
  private seen = -1;

  constructor(
    private readonly dirt: DirtVolume,
    private readonly ground?: (x: number, z: number) => number,
  ) {
    // Cave dirt glows by its `caveGlow` attribute (daylight from the mouth).
    this.caveMaterial.onBeforeCompile = (shader) => {
      shader.vertexShader = 'attribute float caveGlow;\nvarying float vCaveGlow;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vCaveGlow = caveGlow;');
      shader.fragmentShader = 'varying float vCaveGlow;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vCaveGlow;');
    };
    this.caveMaterial.customProgramCacheKey = () => 'cave-dirt';
  }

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
        g.setAttribute('color', new THREE.BufferAttribute(colours(ch, m.positions, this.ground), 3));
        if (ch.spec.surface) g.setAttribute('caveGlow', new THREE.BufferAttribute(daylight(ch, m.positions), 1));
        g.setIndex(new THREE.BufferAttribute(m.indices, 1));
        g.computeBoundingSphere();
        const mesh = new THREE.Mesh(g, ch.spec.surface ? this.caveMaterial : this.material);
        // Soil blocks too (phase D): seen through holes torn in the terrain; the terrain hides them elsewhere.
        (ch.spec.surface || ch.spec.soil ? this.above : this.group).add(mesh);
        chunks.set(key, mesh);
      }
    }
  }

  private drop(m: THREE.Mesh): void {
    m.removeFromParent();
    m.geometry.dispose();
  }
}
