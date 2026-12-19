// New Hope City's neon signs (Phase D, step 1). Every ordinary sign samples one canvas atlas: 32 tall banner
// cells (words stacked letter by letter, the Tokyo way) and 32 wide shop-sign cells, each a dark panel with a
// glowing border and glowing text in one of the neon colours. The main buildings get their own big sign texture.
// All signs share one draw (plus one per main sign); brightness follows night (cityScene sets it).
// Tall banners stick out from the facade (both sides readable); shop signs lie flat on it.
import * as THREE from 'three';
import type { CityTuning } from '../../data/cityTypes';
import { FACE_DIR, type Sign } from './cityLayout';

const CELLS = 32; // per orientation
const V_CELL = { w: 128, h: 512 }; // 16 × 2 tall cells in the top half
const H_CELL = { w: 512, h: 128 }; // 4 × 8 wide cells in the bottom half
const ATLAS = 2048;
const PANEL = '#0c0a14';

/** Word and colour of atlas cell `k`. */
export function cellDesign(t: CityTuning, k: number): { word: string; color: string } {
  const N = t.Neon;
  return { word: N.Words[(k * 7) % N.Words.length], color: N.Colors[k % N.Colors.length] };
}

function glowText(g: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, size: number): void {
  g.font = `bold ${size}px "Hiragino Sans", "Noto Sans JP", "Yu Gothic", "WenQuanYi Zen Hei", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = color;
  g.shadowBlur = size * 0.35;
  g.fillStyle = color;
  g.fillText(text, x, y);
  g.shadowBlur = 0;
  g.fillStyle = '#ffffff';
  g.globalAlpha = 0.55;
  g.fillText(text, x, y);
  g.globalAlpha = 1;
}

function panel(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  const pad = 6;
  g.fillStyle = PANEL;
  g.fillRect(x + 2, y + 2, w - 4, h - 4);
  g.strokeStyle = color;
  g.lineWidth = 5;
  g.shadowColor = color;
  g.shadowBlur = 10;
  g.strokeRect(x + pad, y + pad, w - pad * 2, h - pad * 2);
  g.shadowBlur = 0;
}

function atlasTexture(t: CityTuning): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = ATLAS;
  cv.height = ATLAS;
  const g = cv.getContext('2d')!;
  g.fillStyle = PANEL;
  g.fillRect(0, 0, ATLAS, ATLAS);
  for (let k = 0; k < CELLS; k++) {
    const { word, color } = cellDesign(t, k);
    // tall
    const vx = (k % 16) * V_CELL.w;
    const vy = Math.floor(k / 16) * V_CELL.h;
    panel(g, vx, vy, V_CELL.w, V_CELL.h, color);
    const chars = [...word];
    const step = Math.min(84, (V_CELL.h - 40) / chars.length);
    const top = vy + V_CELL.h / 2 - (step * (chars.length - 1)) / 2;
    chars.forEach((ch, i) => glowText(g, ch, vx + V_CELL.w / 2, top + i * step, color, Math.min(80, step * 0.95)));
    // wide
    const hx = (k % 4) * H_CELL.w;
    const hy = ATLAS / 2 + Math.floor(k / 4) * H_CELL.h;
    panel(g, hx, hy, H_CELL.w, H_CELL.h, color);
    glowText(g, word, hx + H_CELL.w / 2, hy + H_CELL.h / 2, color, Math.min(76, (H_CELL.w - 40) / Math.max(2, chars.length) * 1.6));
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** UV rect [u0, v0, u1, v1] (three's v goes up) of a sign's atlas cell. */
function cellUv(s: Sign): [number, number, number, number] {
  const k = s.design % CELLS;
  const [x, y, w, h] = s.vertical ? [(k % 16) * V_CELL.w, Math.floor(k / 16) * V_CELL.h, V_CELL.w, V_CELL.h] : [(k % 4) * H_CELL.w, ATLAS / 2 + Math.floor(k / 4) * H_CELL.h, H_CELL.w, H_CELL.h];
  return [x / ATLAS, 1 - (y + h) / ATLAS, (x + w) / ATLAS, 1 - y / ATLAS];
}

/** One side of a sign. Wall signs lie on the facade and face out; banners stand out from it, one quad per side
 *  (`back`), each reading left to right for someone looking at that side. */
function quad(s: Sign, uv: [number, number, number, number], back: boolean, pos: number[], uvs: number[], index: number[]): void {
  const [fx, fz] = FACE_DIR[s.face];
  const across: [number, number] = s.vertical ? [fx, fz] : [-fz, fx]; // the quad's horizontal axis
  const normal: [number, number] = s.vertical ? [-fz, fx] : [fx, fz]; // the side this quad shows
  const sideSign = back ? -1 : 1;
  const hw = s.w / 2;
  const hh = s.h / 2;
  const base = pos.length / 3;
  const lift = 0.02 * sideSign; // the two banner sides sit a hair apart
  const cx = s.x + (s.vertical ? fx * hw : 0) + normal[0] * lift;
  const cz = s.z + (s.vertical ? fz * hw : 0) + normal[1] * lift;
  for (const [a, b] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]] as const) pos.push(cx + across[0] * a, s.y + b, cz + across[1] * a);
  // across × up points along +normal for banners and -normal (into the wall) for wall signs.
  const windingOut = s.vertical ? !back : false;
  const readsForward = s.vertical ? !back : false; // the viewer's right is +across only on a banner's front side
  const [u0, v0, u1, v1] = uv;
  const L = readsForward ? u0 : u1;
  const R = readsForward ? u1 : u0;
  uvs.push(L, v0, R, v0, R, v1, L, v1);
  if (windingOut) index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  else index.push(base, base + 2, base + 1, base, base + 3, base + 2);
}

function mainTexture(text: string, color: string): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 160;
  const g = cv.getContext('2d')!;
  panel(g, 0, 0, cv.width, cv.height, color);
  glowText(g, text, cv.width / 2, cv.height / 2, color, Math.min(96, (cv.width - 60) / Math.max(4, [...text].length) * 1.7));
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class NeonSigns {
  readonly group = new THREE.Group();
  private materials: THREE.MeshBasicMaterial[] = [];

  constructor(t: CityTuning, signs: Sign[]) {
    const pos: number[] = [];
    const uvs: number[] = [];
    const index: number[] = [];
    for (const s of signs) {
      if (s.main) continue;
      quad(s, cellUv(s), false, pos, uvs, index);
      if (s.vertical) quad(s, cellUv(s), true, pos, uvs, index);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(index);
    const m = new THREE.MeshBasicMaterial({ map: atlasTexture(t), toneMapped: false });
    this.materials.push(m);
    this.group.add(new THREE.Mesh(g, m));
    for (const s of signs) {
      if (!s.main) continue;
      const def = t.MainBuildings.find((b) => b.Id === s.main)!;
      const mm = new THREE.MeshBasicMaterial({ map: mainTexture(def.SignText, def.SignColor), toneMapped: false });
      this.materials.push(mm);
      const p: number[] = [];
      const u: number[] = [];
      const ix: number[] = [];
      quad(s, [0, 0, 1, 1], false, p, u, ix);
      const mg = new THREE.BufferGeometry();
      mg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      mg.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
      mg.setIndex(ix);
      const mesh = new THREE.Mesh(mg, mm);
      mesh.name = `sign-${s.main}`;
      this.group.add(mesh);
    }
  }

  /** 1 = as drawn; above 1 the signs feed bloom. */
  setBrightness(b: number): void {
    for (const m of this.materials) m.color.setScalar(b);
  }
}
