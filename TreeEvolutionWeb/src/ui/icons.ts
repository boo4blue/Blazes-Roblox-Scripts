// Line icons from the shared C++ icon set (Core/IconShapes.cpp via WebAssembly) rendered as SVG.
import type { IconName } from '../data/types';
import type { TreeCoreWasm } from '../wasm/coreBridge';

/** Same order as TreeCore::IconId. */
export const ICON_IDS: IconName[] = [
  'None', 'NatureEnergy', 'Mana', 'Water', 'Nutrients', 'Inspect', 'Analyze', 'Absorb', 'Extract', 'Harvest',
  'Attack', 'Protect', 'Influence', 'ConnectRoot', 'Break', 'Lock', 'Close', 'Settings', 'View', 'Plant',
  'Mushroom', 'Rock', 'Crystal', 'FallenTree', 'Seed', 'Animal',
];

const SVG_NS = 'http://www.w3.org/2000/svg';
const pathCache = new Map<IconName, string>();
let core: TreeCoreWasm | null = null;

export function initIcons(c: TreeCoreWasm): void {
  core = c;
}

function pathData(name: IconName): string {
  const cached = pathCache.get(name);
  if (cached !== undefined) return cached;
  const id = ICON_IDS.indexOf(name);
  let d = '';
  if (core && id > 0) {
    for (const s of core.iconStrokes(id)) {
      const pts = s.points;
      if (pts.length < 4) continue;
      d += `M${pts[0].toFixed(4)} ${pts[1].toFixed(4)}`;
      for (let i = 2; i < pts.length; i += 2) d += `L${pts[i].toFixed(4)} ${pts[i + 1].toFixed(4)}`;
      if (s.closed) d += 'Z';
    }
  }
  pathCache.set(name, d);
  return d;
}

/** Icon drawn in currentColor. sizeUnits / strokeUnits are UI units (1080-unit screen). */
export function createIcon(name: IconName, sizeUnits: number, strokeUnits = 3): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('viewBox', '0 0 1 1');
  svg.setAttribute('width', String(sizeUnits));
  svg.setAttribute('height', String(sizeUnits));
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('stroke-width', String(strokeUnits / sizeUnits));
  svg.appendChild(path);
  setIcon(svg, name);
  return svg;
}

export function setIcon(svg: SVGSVGElement, name: IconName): void {
  if (svg.dataset.icon === name) return;
  svg.dataset.icon = name;
  svg.querySelector('path')!.setAttribute('d', pathData(name));
}
