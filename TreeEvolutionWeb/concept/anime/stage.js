// The dusk stage: grass, a glowing pond ringed with stones, and a willow.
import * as THREE from 'three';
import { T } from './tuning.js';
import { tube } from './geo.js';
import { addOutline } from './genshinShader.js';

function gradTex(levels) {
  const t = new THREE.DataTexture(new Uint8Array(levels), levels.length, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t;
}
const GRAD = gradTex([110, 200, 255]);
const toon = (color) => new THREE.MeshToonMaterial({ color, gradientMap: GRAD });

export function buildStage() {
  const g = new THREE.Group();
  const ground = new THREE.Mesh(new THREE.CircleGeometry(6, 72).rotateX(-Math.PI / 2), toon(0x4a6a38)); ground.receiveShadow = true; g.add(ground);
  const tuft = new THREE.ConeGeometry(0.018, 0.12, 4); tuft.translate(0, 0.06, 0);
  const grass = new THREE.InstancedMesh(tuft, toon(0xffffff), T.grassTufts);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  let rnd = 7; const rand = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < T.grassTufts; i++) {
    let x, z; do { x = (rand() - 0.5) * 9; z = (rand() - 0.5) * 7; } while (Math.hypot(x - 0.7, z + 1.6) < 0.85 || x * x / 20 + z * z / 12 > 1 || (Math.abs(z) < 0.4 && Math.abs(x) < 1.5));
    v.set(x, 0, z); e.set((rand() - 0.5) * 0.4, rand() * 6, (rand() - 0.5) * 0.4); q.setFromEuler(e); const s = 0.6 + rand() * 0.9; sc.set(s, s, s);
    m4.compose(v, q, sc); grass.setMatrixAt(i, m4); grass.setColorAt(i, col.setHSL(0.25 + rand() * 0.06, 0.45, 0.28 + rand() * 0.1));
  }
  grass.receiveShadow = true; g.add(grass);
  const pond = new THREE.Mesh(new THREE.CircleGeometry(0.75, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1f4e7a, roughness: 0.08, metalness: 0.2, emissive: 0x1b6fb0, emissiveIntensity: 0.55 }));
  pond.position.set(0.7, 0.006, -1.6); g.add(pond);
  const stones = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.07, 0), toon(0x7a776e), 20);
  for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; v.set(0.7 + Math.cos(a) * 0.8, 0.02, -1.6 + Math.sin(a) * 0.8); e.set(rand(), rand(), rand()); q.setFromEuler(e); const s = 0.7 + rand() * 0.6; sc.set(s, s * 0.6, s); m4.compose(v, q, sc); stones.setMatrixAt(i, m4); }
  stones.castShadow = stones.receiveShadow = true; g.add(stones);
  const pl = new THREE.PointLight(0x4fb0ff, 1.2, 2.5, 1.8); pl.position.set(0.7, 0.3, -1.6); g.add(pl);
  const willow = new THREE.Group(); willow.position.set(2.1, 0, -1.9); g.add(willow);
  const bark = toon(0x5a4634);
  const trunk = new THREE.Mesh(tube([[0, -0.05, 0], [0.05, 0.6, 0.02], [-0.05, 1.3, 0.05], [0.05, 1.9, 0]], [0.2, 0.15, 0.1, 0.08], { tub: 20, rad: 12 }), bark);
  willow.add(trunk); addOutline(trunk, 0x1c140e, 1.2);
  for (const [dx, dz] of [[-0.6, 0.3], [0.5, 0.2], [0.1, -0.5], [-0.3, -0.4], [0.4, 0.55]]) {
    const b = new THREE.Mesh(tube([[0.02, 1.6, 0.02], [dx * 0.5, 2.05, dz * 0.5], [dx, 2.25, dz]], [0.07, 0.04, 0.025], { tub: 12 }), bark); willow.add(b); addOutline(b, 0x1c140e, 1);
  }
  const leafGeo = new THREE.SphereGeometry(1, 8, 6);
  const leaves = new THREE.InstancedMesh(leafGeo, toon(0xffffff), T.willowStrands * 10);
  const strandMat = toon(0x5c7a3c);
  let li = 0;
  for (let i = 0; i < T.willowStrands; i++) {
    const a = rand() * Math.PI * 2; const r = 0.3 + rand() * 1.0;
    const top = new THREE.Vector3(Math.cos(a) * r, 2.15 + rand() * 0.25 - r * 0.15, Math.sin(a) * r); const len = 1.0 + rand() * 0.9;
    const pts = [top, new THREE.Vector3(top.x * 1.18, top.y + 0.05, top.z * 1.18), new THREE.Vector3(top.x * 1.28, top.y - len * 0.5, top.z * 1.28), new THREE.Vector3(top.x * 1.3, top.y - len, top.z * 1.3)];
    willow.add(new THREE.Mesh(tube(pts, [0.008, 0.003], { tub: 8, rad: 4 }), strandMat));
    const curve = new THREE.CatmullRomCurve3(pts);
    for (let k = 0; k < 10; k++) {
      curve.getPointAt(0.15 + 0.85 * (k / 9), v); e.set(rand() * 0.6, rand() * 6.28, 0.3); q.setFromEuler(e); sc.set(0.012, 0.05, 0.004);
      m4.compose(v, q, sc); leaves.setMatrixAt(li, m4); leaves.setColorAt(li, col.setHSL(0.23 + rand() * 0.06, 0.5, 0.36 + rand() * 0.12)); li++;
    }
  }
  leaves.castShadow = true; willow.add(leaves);
  return g;
}

export function skyTexture() {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256;
  const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#0e1626'); gr.addColorStop(0.55, '#2a3a5c'); gr.addColorStop(0.8, '#6b5a6e'); gr.addColorStop(1, '#c48a6a');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}
