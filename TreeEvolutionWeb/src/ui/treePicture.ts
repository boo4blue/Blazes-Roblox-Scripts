// The drawn tree in Tree Status > Upgrades: an SVG of a tree in cross-section (roots under the ground line, trunk,
// branches, sub-branches, leaf clusters, and vines once that part exists). Each part is a group with a wide
// invisible stroke on top so it is easy to tap on a phone. select(id) lights that part (gold glow) and dims the rest;
// select(null) shows the whole tree plain. Shapes are layout only (viewBox units), not game numbers.
import type { TreePartId } from '../data/treePartsTypes';

const NS = 'http://www.w3.org/2000/svg';

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent?: Element): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent?.appendChild(e);
  return e;
}

/** viewBox 0 0 400 360; the ground line is at y = GROUND. */
const GROUND = 228;

const ROOTS = [
  'M196 230 C 180 260, 150 270, 112 300',
  'M200 232 C 196 270, 204 300, 196 346',
  'M204 230 C 222 258, 252 270, 292 296',
  'M192 232 C 168 244, 120 246, 70 262',
  'M208 232 C 236 244, 286 244, 334 262',
  'M150 280 C 140 300, 126 316, 120 336',
  'M262 280 C 276 300, 286 318, 300 334',
];
const BRANCHES = [
  'M200 124 C 182 98, 150 78, 112 62',
  'M200 124 C 220 98, 252 78, 290 62',
  'M200 128 C 198 96, 202 70, 200 38',
  'M196 158 C 172 146, 146 138, 106 134',
  'M204 158 C 228 146, 256 138, 296 134',
];
const SUBS = [
  'M150 80 C 140 64, 132 52, 128 36',
  'M126 68 C 108 72, 92 80, 76 92',
  'M252 80 C 262 64, 270 52, 274 36',
  'M276 68 C 294 72, 310 80, 326 92',
  'M200 64 C 186 52, 176 42, 166 30',
  'M200 60 C 214 50, 224 40, 236 30',
  'M140 138 C 124 122, 112 112, 96 106',
  'M262 138 C 278 122, 290 112, 306 106',
];
// Leaf clusters sit on the sub-branch tips (small enough that the sub-branches still show).
const LEAVES: [number, number, number][] = [
  [128, 34, 15], [76, 92, 15], [112, 60, 12], [274, 34, 15], [326, 92, 15], [290, 60, 12],
  [166, 30, 14], [236, 30, 14], [200, 36, 13], [96, 106, 14], [306, 106, 14], [104, 134, 12], [298, 134, 12],
];
// Vines creep along the ground from the trunk base (as they do in the world).
const VINES = [
  'M184 226 C 166 218, 150 230, 132 222 C 116 216, 100 228, 82 220 C 70 216, 60 222, 48 218',
  'M216 226 C 234 218, 250 230, 268 222 C 284 216, 300 228, 318 220 C 330 216, 340 222, 352 218',
];

export interface TreePictureOptions {
  /** Draw the vines part (phase 4 adds it). */
  vines: boolean;
  onTap(id: TreePartId): void;
}

export class TreePicture {
  readonly element: SVGSVGElement;
  private groups = new Map<TreePartId, SVGGElement>();

  constructor(parent: HTMLElement, o: TreePictureOptions) {
    const root = svg('svg', { viewBox: '0 0 400 360', class: 'tree-picture', role: 'img', 'aria-label': 'Your tree: tap a part' });
    parent.appendChild(root);
    this.element = root;
    const defs = svg('defs', {}, root);
    const glow = svg('filter', { id: 'tp-glow', x: '-30%', y: '-30%', width: '160%', height: '160%' }, defs);
    svg('feGaussianBlur', { stdDeviation: 4, result: 'b' }, glow);
    const merge = svg('feMerge', {}, glow);
    svg('feMergeNode', { in: 'b' }, merge);
    svg('feMergeNode', { in: 'SourceGraphic' }, merge);
    // Sky and soil.
    svg('rect', { x: 0, y: 0, width: 400, height: GROUND, class: 'tp-sky' }, root);
    svg('rect', { x: 0, y: GROUND, width: 400, height: 360 - GROUND, class: 'tp-soil' }, root);
    svg('line', { x1: 0, y1: GROUND, x2: 400, y2: GROUND, class: 'tp-ground' }, root);

    const part = (id: TreePartId, draw: (g: SVGGElement) => void, hit: (g: SVGGElement) => void): void => {
      const g = svg('g', { class: 'tp-part', 'data-part': id }, root);
      draw(g);
      hit(g);
      // Same tap rule as dom.ts onTap: down and up on the part (a scroll that starts elsewhere does not count).
      g.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        g.classList.add('pressed');
      });
      const clear = () => g.classList.remove('pressed');
      g.addEventListener('pointerleave', clear);
      g.addEventListener('pointercancel', clear);
      g.addEventListener('pointerup', (e) => {
        e.stopPropagation();
        if (!g.classList.contains('pressed')) return;
        clear();
        o.onTap(id);
      });
      this.groups.set(id, g);
    };
    const strokes = (paths: string[], cls: string, width: number) => (g: SVGGElement) => {
      for (const d of paths) svg('path', { d, class: cls, 'stroke-width': width }, g);
    };
    const hitStrokes = (paths: string[], width: number) => (g: SVGGElement) => {
      for (const d of paths) svg('path', { d, class: 'tp-hit', 'stroke-width': width }, g);
    };

    part('roots', strokes(ROOTS, 'tp-root', 8), hitStrokes(ROOTS, 26));
    part(
      'trunk',
      (g) => svg('path', { d: 'M180 232 C 186 200, 188 160, 190 118 L 210 118 C 212 160, 214 200, 220 232 Z', class: 'tp-trunk' }, g),
      (g) => svg('rect', { x: 176, y: 116, width: 48, height: 116, class: 'tp-hit-fill' }, g),
    );
    part('branches', strokes(BRANCHES, 'tp-branch', 9), hitStrokes(BRANCHES, 24));
    part('subbranches', strokes(SUBS, 'tp-sub', 4.5), hitStrokes(SUBS, 18));
    part(
      'leaves',
      (g) => {
        for (const [cx, cy, r] of LEAVES) svg('circle', { cx, cy, r, class: 'tp-leaf' }, g);
      },
      () => undefined, // the leaf discs are their own target
    );
    if (o.vines) part('vines', strokes(VINES, 'tp-vine', 5), hitStrokes(VINES, 20));
  }

  /** Lights one part (null: none lit, none dimmed). */
  select(id: TreePartId | null): void {
    for (const [k, g] of this.groups) {
      g.classList.toggle('on', k === id);
      g.classList.toggle('dim', id !== null && k !== id);
    }
  }
}
