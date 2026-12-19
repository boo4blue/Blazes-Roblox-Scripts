// Soft dark patches on the ground under trees (user, 2026-12-19: "Ground shadow under trees"): one instanced,
// see-through disc per tree, tilted to the slope, darkest under the trunk and fading to nothing at the crown's
// edge. They ground the trees on every quality, Low included where the real shadow map is off; where real shadows
// are on they are fainter (the sun's shadow already darkens the ground). Numbers: TreeGroundShadow in webTuning.ts.
import * as THREE from 'three';
import { TreeGroundShadow } from '../../config/webTuning';

const UP = new THREE.Vector3(0, 1, 0);

/** A white disc texture whose alpha falls from the middle to the rim (smooth, no hard edge). */
function blobTexture(): THREE.DataTexture {
  const n = TreeGroundShadow.texturePx;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = ((x + 0.5) / n) * 2 - 1;
      const dy = ((y + 0.5) / n) * 2 - 1;
      const r = Math.min(1, Math.hypot(dx, dy));
      const a = Math.pow(1 - r * r, TreeGroundShadow.falloff);
      const i = (y * n + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = Math.round(a * 255); // alphaMap reads green
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export class TreeGroundShadows {
  readonly mesh: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly n = new THREE.Vector3();
  private readonly pos = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();

  constructor(capacity: number) {
    const geometry = new THREE.PlaneGeometry(1, 1);
    geometry.rotateX(-Math.PI / 2); // lying flat, facing up
    const material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(...TreeGroundShadow.color),
      alphaMap: blobTexture(),
      transparent: true,
      opacity: TreeGroundShadow.opacity,
      depthWrite: false,
      polygonOffset: true, // drawn on the ground without fighting it
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, capacity));
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false; // instances spread over the whole near circle
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = -1; // under see-through leaves and mist
  }

  /** Fainter while the trees cast real shadows (the sun's shadow already darkens the ground there). */
  setRealShadows(on: boolean): void {
    (this.mesh.material as THREE.MeshBasicMaterial).opacity = on ? TreeGroundShadow.opacityWithShadows : TreeGroundShadow.opacity;
  }

  begin(): void {
    this.mesh.count = 0;
  }

  /** A patch `radius` m round the foot of a tree at (x, ground y, z) on ground sloping by (gx, gz) (dy/dx, dy/dz). */
  add(x: number, y: number, z: number, radius: number, gx: number, gz: number): void {
    if (this.mesh.count >= this.mesh.instanceMatrix.count) return;
    this.n.set(-gx, 1, -gz).normalize();
    this.q.setFromUnitVectors(UP, this.n);
    this.m.compose(this.pos.set(x, y + TreeGroundShadow.lift, z), this.q, this.scale.set(radius * 2, 1, radius * 2));
    this.mesh.setMatrixAt(this.mesh.count++, this.m);
  }

  end(): void {
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
