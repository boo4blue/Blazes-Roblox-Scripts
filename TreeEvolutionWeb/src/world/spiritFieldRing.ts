// The visible Verdant Aura: a softly pulsing green band on the ground at the aura's edge plus a faint
// fill inside, following the terrain. Rebuilt only when the radius changes; hidden at level 0.
import * as THREE from 'three';
import { SpiritFieldLook as L } from '../config/webTuning';

export class SpiritFieldRing {
  readonly group = new THREE.Group();
  private band: THREE.Mesh;
  private fill: THREE.Mesh;
  private bandMat: THREE.MeshBasicMaterial;
  private fillMat: THREE.MeshBasicMaterial;
  private builtRadius = -1;

  constructor(
    private centre: () => { x: number; z: number },
    private ground: (x: number, z: number) => number,
  ) {
    const common = { color: L.color, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true };
    this.bandMat = new THREE.MeshBasicMaterial({ ...common, opacity: L.opacity });
    this.fillMat = new THREE.MeshBasicMaterial({ ...common, opacity: L.innerOpacity });
    this.band = new THREE.Mesh(new THREE.BufferGeometry(), this.bandMat);
    this.fill = new THREE.Mesh(new THREE.BufferGeometry(), this.fillMat);
    this.band.renderOrder = 2;
    this.fill.renderOrder = 1;
    this.group.add(this.fill, this.band);
    this.group.visible = false;
    this.group.name = 'verdant-aura';
  }

  /** radius 0 hides it. */
  update(radius: number, realTime: number): void {
    this.group.visible = radius > 0;
    if (!this.group.visible) return;
    if (Math.abs(radius - this.builtRadius) > 1e-4) this.build(radius);
    const pulse = 1 - L.pulseDepth * 0.5 * (1 + Math.sin(realTime * Math.PI * 2 * L.pulseHz));
    this.bandMat.opacity = L.opacity * pulse;
    this.fillMat.opacity = L.innerOpacity * pulse;
  }

  private build(radius: number): void {
    this.builtRadius = radius;
    const c = this.centre();
    const n = L.segments;
    const at = (r: number, a: number) => {
      const x = c.x + Math.cos(a) * r;
      const z = c.z + Math.sin(a) * r;
      return [x, this.ground(x, z) + L.lift, z];
    };
    // Band: two rings of points (inner / outer edge), quads between them.
    const band: number[] = [];
    const bandIdx: number[] = [];
    // Fill: centre + inner edge, a triangle fan.
    const fill: number[] = [c.x, this.ground(c.x, c.z) + L.lift * 0.5, c.z];
    const fillIdx: number[] = [];
    const inner = Math.max(0, radius - L.bandWidth);
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      band.push(...at(inner, a), ...at(radius, a));
      const f = at(inner, a);
      fill.push(f[0], f[1] - L.lift * 0.5, f[2]);
      if (i < n) {
        const k = i * 2;
        bandIdx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
        fillIdx.push(0, i + 1, i + 2);
      }
    }
    this.setGeom(this.band, band, bandIdx);
    this.setGeom(this.fill, fill, fillIdx);
  }

  private setGeom(m: THREE.Mesh, pos: number[], idx: number[]): void {
    m.geometry.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    m.geometry = g;
  }
}
