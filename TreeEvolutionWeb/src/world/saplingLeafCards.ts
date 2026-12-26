// The player's tree in the forest's leaf-picture style (user, 2026-12-20: all trees "look flat, fix with the new
// leaf style"). The core still builds the leaves; stylizeLeaves (saplingFoliage.ts) groups them into clumps and
// colours them. Here each clump becomes a cluster of leaf cards (treeShapes.ts leafCardCrown, the forest's own
// builder) in that clump's colour, round the clump's centre, shaded round the whole crown. The flat core leaves are
// then not drawn (add-ons still read their arrays). Numbers: SaplingLeafCards in webTuning.ts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SaplingLeafCards as L, TreeShape } from '../config/webTuning';
import { leafCardCrown } from './terrain/treeShapes';

interface ClumpInfo {
  centre: THREE.Vector3;
  r: number;
  colour: [number, number, number];
  n: number;
}

/** The clumps of a stylised leaf geometry (its `clump` attribute): centre, radius and mean colour. */
export function leafClumps(leaves: THREE.BufferGeometry): ClumpInfo[] {
  const pos = leaves.getAttribute('position');
  const col = leaves.getAttribute('color');
  const clump = leaves.getAttribute('clump');
  if (!clump) throw new Error('sapling leaf cards: leaves are not stylised (no clump attribute)');
  const map = new Map<string, ClumpInfo>();
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const key = `${clump.getX(i).toFixed(4)},${clump.getY(i).toFixed(4)},${clump.getZ(i).toFixed(4)}`;
    let c = map.get(key);
    if (!c) {
      c = { centre: new THREE.Vector3(clump.getX(i), clump.getY(i), clump.getZ(i)), r: 0, colour: [0, 0, 0], n: 0 };
      map.set(key, c);
    }
    v.fromBufferAttribute(pos, i);
    c.r = Math.max(c.r, v.distanceTo(c.centre));
    c.colour[0] += col.getX(i);
    c.colour[1] += col.getY(i);
    c.colour[2] += col.getZ(i);
    c.n++;
  }
  const out = [...map.values()];
  for (const c of out) {
    c.r = Math.max(L.minRadius, c.r * L.radiusPad);
    c.colour = [c.colour[0] / c.n, c.colour[1] / c.n, c.colour[2] / c.n];
  }
  return out;
}

/** Leaf-card clusters for every clump of the stylised core leaves (same space as `leaves`), with uv, colour, leaf,
 *  clump, crown and wind attributes for the leaf-picture foliage material. null when there are no leaves. */
export function saplingLeafCards(leaves: THREE.BufferGeometry, seed: number): THREE.BufferGeometry | null {
  const clumps = leafClumps(leaves);
  if (clumps.length === 0) return null;
  leaves.computeBoundingBox();
  const box = leaves.boundingBox!;
  const crown = box.getCenter(new THREE.Vector3());
  const height = Math.max(box.max.y, 1e-3); // the tree stands on y = 0
  // clusterPlan sizes cards as TreeShape.leafCardMetres / metres in model units; the sapling is in metres already.
  const metres = TreeShape.leafCardMetres / L.cardMetres;
  const parts = clumps.map((c, k) => leafCardCrown(c.centre, c.r, 1, { trunk: c.colour, low: c.colour, high: c.colour }, L.clustersPerClump, box.min.y, (seed + k * 7919) >>> 0, metres, crown));
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  if (!merged) throw new Error('sapling leaf cards: parts do not merge');
  // Wind by height on this tree (finish() assumes a 1 m model).
  const pos = merged.getAttribute('position');
  const wind = merged.getAttribute('wind') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) wind.setX(i, Math.pow(Math.min(1, Math.max(0, pos.getY(i) / height)), L.windPower));
  merged.computeBoundingSphere();
  return merged;
}

/** The sapling's leaf-picture material fades its cards out near the camera (SaplingLeafCards.nearFade), so the eye
 *  view inside the crown still sees out. Call after withLeafPicture. Main pass only; shadows keep every card. */
export function withNearFade(m: THREE.Material): THREE.Material {
  const [a, b] = L.nearFade;
  const base = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    const inc = '#include <alphatest_fragment>';
    if (!shader.fragmentShader.includes(inc)) throw new Error(`sapling near fade: missing ${inc}`);
    shader.fragmentShader = shader.fragmentShader.replace(inc, `diffuseColor.a *= smoothstep(${a.toFixed(3)}, ${b.toFixed(3)}, length(vViewPosition));\n${inc}`);
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `${key()}-nearfade`;
  m.needsUpdate = true;
  return m;
}
