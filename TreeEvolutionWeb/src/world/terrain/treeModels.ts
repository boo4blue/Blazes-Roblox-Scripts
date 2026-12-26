// Tree models for the open-world forest, 1 m tall (instances scale them): conifers, broadleaves and bare
// dead trees, each in a detailed version and a simple one for distance and in a few seeded variants
// (shapes: treeShapes.ts), drawn with the shared stylised foliage material. Colours come from
// worldTuning.json. `paint` is the plain colour-by-height helper the other scenery models use.
import * as THREE from 'three';
import type { WorldTreeTuning } from '../../data/worldTypes';
import { buildLeafCards, buildTree, leafCardTexture, variantCount, type TreePalette } from './treeShapes';
import { TreeShape } from '../../config/webTuning';
import { cardTreeMaterial, sceneryTreeMaterial } from '../../render/materials';

export type TreeKind = 'conifer' | 'broadleaf' | 'dead';
export type TreeDetail = 'near' | 'far';

type Rgb = [number, number, number];
const DEAD_TOP_SHADE = 1.25; // dead trees are a little lighter (weathered) towards the top

/** Gives a part flat colour by height (bottom -> top of the crown) and a wind weight. */
export function paint(g: THREE.BufferGeometry, bottom: Rgb, top: Rgb, y0: number, y1: number, wind: number): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  geo.deleteAttribute('uv');
  const p = geo.getAttribute('position');
  const col = new Float32Array(p.count * 3);
  const w = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const t = Math.min(1, Math.max(0, (p.getY(i) - y0) / Math.max(y1 - y0, 1e-6)));
    for (let k = 0; k < 3; k++) col[i * 3 + k] = bottom[k] + (top[k] - bottom[k]) * t;
    w[i] = wind * t;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('wind', new THREE.BufferAttribute(w, 1));
  return geo;
}

/** The palette a kind is painted with (dead trees: bark at the base, weathered lighter at the top). */
function paletteFor(kind: TreeKind, t: WorldTreeTuning): TreePalette {
  if (kind === 'dead') {
    const c = t.DeadColor;
    return { trunk: c, low: c, high: [c[0] * DEAD_TOP_SHADE, c[1] * DEAD_TOP_SHADE, c[2] * DEAD_TOP_SHADE] };
  }
  const [low, high] = kind === 'conifer' ? t.ConiferColors : t.BroadleafColors;
  return { trunk: t.TrunkColor, low, high };
}

/** A scenery tree model (variant 0 .. variantCount(kind) - 1; landmarks use variant 0), built for a tree drawn
 *  `metres` tall so its leaves are the same size as every other tree's (treeShapes.ts buildTree). */
export function treeGeometry(kind: TreeKind, detail: TreeDetail, t: WorldTreeTuning, variant = 0, metres?: number): THREE.BufferGeometry {
  return buildTree(kind, detail, variant, paletteFor(kind, t), metres);
}

/** Leaf cards for a near tree of this variant (TreeShape.cardQualities), or null (dead trees). */
export function treeCards(kind: TreeKind, t: WorldTreeTuning, variant = 0): THREE.BufferGeometry | null {
  return buildLeafCards(kind, variant, paletteFor(kind, t));
}

/** The material for leafy scenery trees from treeGeometry: made only of leaf cards (TreeShape.leafPuffs off) or
 *  puffs. Dead trees can use either. */
export function leafyTreeMaterial(): THREE.Material {
  return TreeShape.leafPuffs ? sceneryTreeMaterial() : cardTreeMaterial(leafCardTexture());
}

export { variantCount, leafCardTexture };
