// Draws New Hope City's crowd (cityCrowd.ts): three instanced meshes (legs, coat, head) for every pedestrian, so
// the whole crowd is three draw calls (phones). Each walker bobs a little with every step. update() moves them and
// shows only as many as are out at this time of day.
import * as THREE from 'three';
import type { CityTuning } from '../../data/cityTypes';
import { buildCrowd, crowdOut, walkerAt, type Walker } from './cityCrowd';
import type { CityLayout } from './cityLayout';

export class CityCrowdView {
  readonly group = new THREE.Group();
  readonly walkers: Walker[];
  private legs: THREE.InstancedMesh;
  private bodies: THREE.InstancedMesh;
  private heads: THREE.InstancedMesh;
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private up = new THREE.Vector3(0, 1, 0);
  private p = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);
  /** Walkers drawn at the last update. */
  shown = 0;

  constructor(
    private t: CityTuning,
    private layout: CityLayout,
    private y0: number, // sidewalk top
  ) {
    const C = t.Crowd;
    this.walkers = buildCrowd(t, layout);
    const n = Math.max(1, this.walkers.length);
    const legGeo = new THREE.CylinderGeometry(C.LegRadius[0], C.LegRadius[1], C.LegHeight, 6);
    legGeo.translate(0, C.LegHeight / 2, 0);
    const bodyGeo = new THREE.CylinderGeometry(C.BodyRadius, C.WaistRadius, C.BodyHeight, 8);
    bodyGeo.translate(0, C.LegHeight + C.BodyHeight / 2, 0);
    const headGeo = new THREE.SphereGeometry(C.HeadRadius, 8, 6);
    headGeo.translate(0, C.LegHeight + C.BodyHeight + C.HeadRadius, 0);
    this.legs = new THREE.InstancedMesh(legGeo, new THREE.MeshStandardMaterial({ color: C.Legs, roughness: 0.9 }), n);
    this.bodies = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({ roughness: 0.85 }), n);
    this.heads = new THREE.InstancedMesh(headGeo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), n);
    const clothes = C.Clothes.map((c) => new THREE.Color(c));
    const skin = C.Skin.map((c) => new THREE.Color(c));
    this.walkers.forEach((w, i) => {
      this.bodies.setColorAt(i, clothes[w.clothes]);
      this.heads.setColorAt(i, skin[w.skin]);
    });
    for (const m of [this.legs, this.bodies, this.heads]) {
      m.frustumCulled = false; // instances spread over the whole city
      m.count = 0;
      this.group.add(m);
    }
    this.legs.name = 'city-crowd';
  }

  /** time: seconds (real time is fine: the crowd is scenery); night 0..1. */
  update(time: number, night: number): void {
    const C = this.t.Crowd;
    const n = Math.min(this.walkers.length, crowdOut(this.t, night));
    for (let i = 0; i < n; i++) {
      const w = this.walkers[i];
      const at = walkerAt(this.layout, w, time);
      const bob = Math.abs(Math.sin((time * C.StepHz + w.phase) * Math.PI)) * C.Bob;
      this.q.setFromAxisAngle(this.up, -at.heading + Math.PI / 2);
      this.m4.compose(this.p.set(at.x, this.y0 + bob, at.z), this.q, this.one);
      this.legs.setMatrixAt(i, this.m4);
      this.bodies.setMatrixAt(i, this.m4);
      this.heads.setMatrixAt(i, this.m4);
    }
    for (const m of [this.legs, this.bodies, this.heads]) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
    }
    this.shown = n;
  }
}
