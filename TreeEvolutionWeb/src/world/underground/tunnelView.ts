// Open tunnels in the soil (underground system phase 1, user 2026-12-06): one tube mesh per tunnel path
// (game/underground/tunnelNetwork.ts), rebuilt only when that path changes. Only the inside is drawn (the far wall:
// outward-wound triangles drawn BackSide), dark towards the edges and lighter with crumbly specks where you look
// straight at the wall, so a tunnel reads as a hollow in the dirt even after its root is pulled back. Walls are
// jittered per vertex (seeded by path and node, so they do not flicker). Stretches with radius 0 (too near the
// surface) are skipped. Fogged. GrowthScene shows the group only underground. Numbers: TunnelLook (webTuning.ts).
import * as THREE from 'three';
import { TunnelLook as L } from '../../config/webTuning';
import type { TunnelNetwork, TunnelPath } from '../../game/underground/tunnelNetwork';

const f = (n: number) => n.toFixed(4);
const UP = new THREE.Vector3(0, 1, 0);
const SIDE = new THREE.Vector3(1, 0, 0);

/** Repeatable 0..1 noise for a path / node / side. */
function hash(a: number, b: number, c: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c + 0x27d4eb2f, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

export function tunnelMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uWall: { value: new THREE.Color(L.wall) }, uDeep: { value: new THREE.Color(L.deep) } }]),
    side: THREE.BackSide,
    fog: true,
    vertexShader: /* glsl */ `
      varying vec3 vNormalV; varying vec3 vViewDir; varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vec4 mvPosition = viewMatrix * world;
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPosition.xyz);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uWall; uniform vec3 uDeep;
      varying vec3 vNormalV; varying vec3 vViewDir; varying vec3 vWorld;
      #include <fog_pars_fragment>
      float h3(vec3 p) { return fract(sin(dot(floor(p), vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      void main() {
        float facing = abs(dot(normalize(vNormalV), normalize(vViewDir)));
        vec3 col = mix(uDeep, uWall, pow(facing, 1.5));
        float s = h3(vWorld * ${f(L.speckleScale)});
        col *= 1.0 + ${f(L.speckle)} * (step(0.82, s) * 1.6 - step(s, 0.2) * 0.6);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

/** Tube geometry for one path's open stretches (null if it has none). */
export function tunnelGeometry(path: TunnelPath): THREE.BufferGeometry | null {
  const n = path.nodes.length;
  const sides = L.sides;
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const t = new THREE.Vector3();
  const nv = new THREE.Vector3();
  const b = new THREE.Vector3();
  const v = new THREE.Vector3();
  let i = 0;
  while (i < n) {
    // One open run: consecutive nodes with radius > 0 (at least two).
    while (i < n && !(path.radii[i] > 0)) i++;
    let j = i;
    while (j < n && path.radii[j] > 0) j++;
    if (j - i >= 2) {
      const first = pos.length / 3;
      for (let k = i; k < j; k++) {
        const a = path.nodes[Math.max(k - 1, i)];
        const c = path.nodes[Math.min(k + 1, j - 1)];
        t.subVectors(c, a);
        if (t.lengthSq() < 1e-12) t.set(1, 0, 0);
        t.normalize();
        if (k === i) nv.copy(Math.abs(t.dot(UP)) > 0.95 ? SIDE : UP).cross(t).normalize();
        else {
          nv.addScaledVector(t, -nv.dot(t)); // parallel transport: no twisting
          if (nv.lengthSq() < 1e-10) nv.copy(Math.abs(t.dot(UP)) > 0.95 ? SIDE : UP).cross(t);
          nv.normalize();
        }
        b.crossVectors(t, nv).normalize();
        const p = path.nodes[k];
        for (let s = 0; s < sides; s++) {
          const ang = (s / sides) * Math.PI * 2;
          v.copy(nv).multiplyScalar(Math.cos(ang)).addScaledVector(b, Math.sin(ang));
          const r = path.radii[k] * (1 + (hash(path.id, k, s) * 2 - 1) * L.jitter);
          pos.push(p.x + v.x * r, p.y + v.y * r, p.z + v.z * r);
          nrm.push(v.x, v.y, v.z);
        }
      }
      for (let k = 0; k < j - i - 1; k++) {
        for (let s = 0; s < sides; s++) {
          const a0 = first + k * sides + s;
          const a1 = first + k * sides + ((s + 1) % sides);
          const c0 = a0 + sides;
          const c1 = a1 + sides;
          // Outward-facing (counter-clockwise seen from outside), so BackSide draws the inside.
          idx.push(a0, a1, c0, a1, c1, c0);
        }
      }
    }
    i = j;
  }
  if (idx.length === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export class TunnelView {
  readonly group = new THREE.Group();
  private readonly material = tunnelMaterial();
  private readonly meshes = new Map<number, { mesh: THREE.Mesh | null; version: number }>();
  private seen = -1;

  constructor(private readonly tunnels: TunnelNetwork) {}

  /** Meshes drawn (tests). */
  get count(): number {
    let n = 0;
    for (const m of this.meshes.values()) if (m.mesh) n++;
    return n;
  }

  update(): void {
    if (this.tunnels.version === this.seen) return;
    this.seen = this.tunnels.version;
    const alive = new Set<number>();
    for (const p of this.tunnels.paths) {
      alive.add(p.id);
      const m = this.meshes.get(p.id);
      if (m && m.version === p.version) continue;
      if (m?.mesh) {
        this.group.remove(m.mesh);
        m.mesh.geometry.dispose();
      }
      const g = tunnelGeometry(p);
      const mesh = g ? new THREE.Mesh(g, this.material) : null;
      if (mesh) this.group.add(mesh);
      this.meshes.set(p.id, { mesh, version: p.version });
    }
    for (const [id, m] of this.meshes) {
      if (alive.has(id)) continue;
      if (m.mesh) {
        this.group.remove(m.mesh);
        m.mesh.geometry.dispose();
      }
      this.meshes.delete(id);
    }
  }
}
