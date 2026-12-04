// The particle sprite atlas, drawn once on a canvas at start-up (no image files): a 4 × 3 grid of
// white shapes in SPRITES order (soft dot, spark, leaf, ring, z, heart, dust, star, thorn, shard, mist,
// spore). Particles tint them. Canvas top is the top of the sprite on screen.
import * as THREE from 'three';
import { SPRITES } from '../../data/fxTypes';

export const ATLAS_COLS = 4;
export const ATLAS_ROWS = 3;
const CELL = 64; // px per cell

type Draw = (g: CanvasRenderingContext2D, c: number) => void; // c = cell centre / half size

const DRAW: Record<(typeof SPRITES)[number], Draw> = {
  soft: (g, c) => {
    const grad = g.createRadialGradient(c, c, 0, c, c, c);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, c * 2, c * 2);
  },
  spark: (g, c) => {
    DRAW.soft(g, c);
    g.fillStyle = 'rgba(255,255,255,1)';
    for (const [w, h] of [[c * 0.12, c * 0.95], [c * 0.95, c * 0.12]]) {
      g.beginPath();
      g.ellipse(c, c, w, h, 0, 0, Math.PI * 2);
      g.fill();
    }
  },
  leaf: (g, c) => {
    g.fillStyle = 'rgba(255,255,255,1)';
    g.beginPath();
    g.moveTo(c, c * 0.1);
    g.quadraticCurveTo(c * 1.8, c, c, c * 1.9);
    g.quadraticCurveTo(c * 0.2, c, c, c * 0.1);
    g.fill();
    g.strokeStyle = 'rgba(160,160,160,1)';
    g.lineWidth = c * 0.07;
    g.beginPath();
    g.moveTo(c, c * 0.2);
    g.lineTo(c, c * 1.8);
    g.stroke();
  },
  ring: (g, c) => {
    g.strokeStyle = 'rgba(255,255,255,1)';
    g.lineWidth = c * 0.16;
    g.shadowColor = 'white';
    g.shadowBlur = c * 0.2;
    g.beginPath();
    g.arc(c, c, c * 0.78, 0, Math.PI * 2);
    g.stroke();
  },
  z: (g, c) => {
    g.fillStyle = 'rgba(255,255,255,1)';
    g.font = `bold ${Math.round(c * 1.6)}px sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('z', c, c * 1.05);
  },
  heart: (g, c) => {
    g.fillStyle = 'rgba(255,255,255,1)';
    g.beginPath();
    g.moveTo(c, c * 1.7);
    g.bezierCurveTo(c * 0.1, c * 1.1, c * 0.2, c * 0.3, c, c * 0.7);
    g.bezierCurveTo(c * 1.8, c * 0.3, c * 1.9, c * 1.1, c, c * 1.7);
    g.fill();
  },
  dust: (g, c) => {
    // A lumpy soft cloud: a few overlapping soft blobs.
    for (const [ox, oy, r] of [[0, 0, 0.75], [0.3, -0.2, 0.5], [-0.3, 0.15, 0.55], [0.1, 0.35, 0.45]]) {
      const x = c + ox * c;
      const y = c + oy * c;
      const grad = g.createRadialGradient(x, y, 0, x, y, r * c);
      grad.addColorStop(0, 'rgba(255,255,255,0.8)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, c * 2, c * 2);
    }
  },
  star: (g, c) => {
    const glow = g.createRadialGradient(c, c, 0, c, c, c);
    glow.addColorStop(0, 'rgba(255,255,255,0.6)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, c * 2, c * 2);
    g.fillStyle = 'rgba(255,255,255,1)';
    g.beginPath();
    for (let k = 0; k < 10; k++) {
      const r = k % 2 ? c * 0.38 : c * 0.95;
      const a = -Math.PI / 2 + (k * Math.PI) / 5;
      g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
  },
  thorn: (g, c) => {
    // A curved spike, point at the top: lighter at the tip, darker at the base, with a dark edge.
    const shade = g.createLinearGradient(0, 0, 0, c * 2);
    shade.addColorStop(0, 'rgba(255,255,255,1)');
    shade.addColorStop(1, 'rgba(150,150,150,1)');
    g.fillStyle = shade;
    g.strokeStyle = 'rgba(90,90,90,1)';
    g.lineWidth = c * 0.06;
    g.beginPath();
    g.moveTo(c * 0.62, c * 1.95);
    g.quadraticCurveTo(c * 0.8, c * 0.9, c * 1.12, c * 0.05);
    g.quadraticCurveTo(c * 1.1, c * 1.0, c * 1.4, c * 1.95);
    g.closePath();
    g.fill();
    g.stroke();
  },
  shard: (g, c) => {
    g.fillStyle = 'rgba(255,255,255,1)';
    g.beginPath();
    for (const [x, y] of [[0.35, 0.3], [1.2, 0.2], [1.75, 0.9], [1.35, 1.7], [0.5, 1.45], [0.25, 0.8]]) g.lineTo(c * x, c * y);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(190,190,190,1)'; // a shaded face
    g.beginPath();
    for (const [x, y] of [[1.2, 0.2], [1.75, 0.9], [1.35, 1.7], [1.0, 0.95]]) g.lineTo(c * x, c * y);
    g.closePath();
    g.fill();
  },
  mist: (g, c) => {
    // A wide, faint cloud (low alpha so many can overlap without turning solid).
    for (const [ox, oy, r] of [[0, 0.1, 0.9], [-0.4, 0, 0.6], [0.4, -0.05, 0.6], [0.05, -0.3, 0.55]]) {
      const x = c + ox * c;
      const y = c + oy * c;
      const grad = g.createRadialGradient(x, y, 0, x, y, r * c);
      grad.addColorStop(0, 'rgba(255,255,255,0.3)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, c * 2, c * 2);
    }
  },
  spore: (g, c) => {
    const glow = g.createRadialGradient(c, c, 0, c, c, c);
    glow.addColorStop(0, 'rgba(255,255,255,0.45)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, c * 2, c * 2);
    g.fillStyle = 'rgba(255,255,255,1)';
    for (const [x, y, r] of [[1, 1, 0.22], [0.62, 0.75, 0.12], [1.35, 0.8, 0.1], [0.8, 1.35, 0.1], [1.3, 1.3, 0.13]]) {
      g.beginPath();
      g.arc(c * x, c * y, c * r, 0, Math.PI * 2);
      g.fill();
    }
  },
};

/** Builds the atlas texture (call once). */
export function createSpriteAtlas(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = CELL * ATLAS_COLS;
  canvas.height = CELL * ATLAS_ROWS;
  const g = canvas.getContext('2d')!;
  SPRITES.forEach((name, i) => {
    g.save();
    g.translate((i % ATLAS_COLS) * CELL, Math.floor(i / ATLAS_COLS) * CELL);
    g.beginPath();
    g.rect(0, 0, CELL, CELL);
    g.clip();
    DRAW[name](g, CELL / 2);
    g.restore();
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}
