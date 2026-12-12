// A column of light where a fallen friend is revived: an open additive cylinder, bright at the
// ground and fading upward, soft at its edges, that grows up, then fades and narrows. Numbers in
// fxTuning.json (Pillar). Real time. A few at once at most, so each is its own mesh.
import * as THREE from 'three';
import type { PillarDef } from '../../data/fxTypes';

const SEGMENTS = 24;

const VERTEX = /* glsl */ `
  varying float vH;
  varying float vFace;
  void main() {
    vH = uv.y;
    // How squarely the side faces the camera: 1 in the middle of the column, 0 at its edges.
    vFace = abs(normalize(normalMatrix * normal).z);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAlpha;
  varying float vH;
  varying float vFace;
  void main() {
    float a = uAlpha * (1.0 - vH) * vFace * vFace;
    gl_FragColor = vec4(uColor * a, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

interface Live {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  age: number;
}

/** 0..1 brightness and height of a pillar `age` seconds old (exported for tests). */
export function pillarShape(p: PillarDef, age: number): { alpha: number; height: number; width: number } {
  const k = age / p.Seconds;
  if (k >= 1) return { alpha: 0, height: 1, width: 0 };
  if (k < p.GrowFraction) {
    const g = k / p.GrowFraction;
    return { alpha: g, height: g, width: 1 };
  }
  const f = 1 - (k - p.GrowFraction) / (1 - p.GrowFraction);
  return { alpha: f, height: 1, width: f };
}

export class LightPillars {
  readonly group = new THREE.Group();
  private live: Live[] = [];
  private geo: THREE.CylinderGeometry;

  constructor(private p: PillarDef) {
    // Base at y = 0 so scaling y grows it upward.
    this.geo = new THREE.CylinderGeometry(1, 1, 1, SEGMENTS, 1, true);
    this.geo.translate(0, 0.5, 0);
  }

  /** Starts a pillar standing on (x, y, z). */
  play(x: number, y: number, z: number): void {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(...this.p.Color) }, uAlpha: { value: 0 } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(this.geo, mat);
    mesh.position.set(x, y, z);
    mesh.renderOrder = 2;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.live.push({ mesh, mat, age: 0 });
    this.apply(this.live[this.live.length - 1]);
  }

  private apply(l: Live): void {
    const s = pillarShape(this.p, l.age);
    l.mat.uniforms.uAlpha.value = s.alpha * this.p.Opacity;
    const r = this.p.Radius * Math.max(s.width, 0.01);
    l.mesh.scale.set(r, this.p.Height * Math.max(s.height, 0.01), r);
  }

  update(realDt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const l = this.live[i];
      l.age += realDt;
      if (l.age >= this.p.Seconds) {
        this.group.remove(l.mesh);
        l.mat.dispose();
        this.live.splice(i, 1);
        continue;
      }
      this.apply(l);
    }
  }

  get count(): number {
    return this.live.length;
  }
}
