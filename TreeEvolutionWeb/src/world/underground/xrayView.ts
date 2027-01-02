// X-ray (connected underground phase 4, user 2026-12-07: "you can see underground ... and you can see all the dug
// out parts"; the user's pick: real openings + an X-ray toggle). While it is on and the camera is above the soil,
// every dug part near the camera shows faintly through the ground: dirt chambers (caves, nests, hand-dug holes and
// trenches), bug tunnels and the roots' tunnels. Each source mesh gets a ghost twin that shares its geometry (so it
// follows digs and growth for free) drawn with one see-through material: no depth test, additive, brighter where
// you look along a wall (its outline), dimmer with depth under the ground and faded out towards `radius` m from the
// camera. Underground (where the real walls are drawn) it fades out with the atmosphere's blend. The toggle is the
// HUD's X-ray button / the X key (app.ts); it is not saved. Numbers: XrayLook (webTuning.ts).
import * as THREE from 'three';
import { XrayLook as L } from '../../config/webTuning';
import { DISPLAY_COLOR_GLSL } from '../../render/displayColor';

const f = (n: number) => n.toFixed(4);

function ghostMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(L.color) },
      uCentre: { value: new THREE.Vector3() },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float xrayLid;
      varying vec3 vWorld; varying vec3 vNormalW; varying float vLid;
      void main() {
        vLid = xrayLid;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: DISPLAY_COLOR_GLSL + /* glsl */ `
      uniform vec3 uColor; uniform vec3 uCentre; uniform float uOpacity;
      varying vec3 vWorld; varying vec3 vNormalW; varying float vLid;
      void main() {
        if (vLid > 0.5) discard;
        vec3 v = normalize(cameraPosition - vWorld);
        float rim = 1.0 - abs(dot(normalize(vNormalW), v));
        float a = ${f(L.fill)} + ${f(L.rim)} * rim * rim;
        float d = length(vWorld.xz - uCentre.xz);
        a *= 1.0 - smoothstep(${f(L.radius * L.fadeStart)}, ${f(L.radius)}, d);
        a *= mix(1.0, ${f(L.deepDim)}, clamp((uCentre.y - vWorld.y) / ${f(L.dimDepth)}, 0.0, 1.0));
        gl_FragColor = vec4(teDisplayToScene(uColor * a * uOpacity), 1.0);
      }`,
  });
}

export class XrayView {
  readonly group = new THREE.Group();
  /** Toggled by the player. */
  on = false;
  private readonly material = ghostMaterial();
  private readonly twins = new Map<THREE.Mesh, THREE.Mesh>();
  private readonly seen = new Set<THREE.Mesh>();

  /** sources: the groups holding the dug parts' meshes (searched every frame while on). ground: the terrain height,
   *  to leave out the soil's lid (see markLid). */
  constructor(
    private readonly sources: THREE.Object3D[],
    private readonly ground?: (x: number, z: number) => number,
  ) {
    this.group.renderOrder = L.renderOrder;
    this.group.visible = false;
  }

  /** Ghost twins drawn (tests). */
  get count(): number {
    return this.twins.size;
  }

  /** Dirt meshes also have a face where the soil meets the open air above the ground (the lid, LidDepth under the
   *  terrain, facing up): not a dug part, so it gets `xrayLid` 1 (left out). Roots' tubes (their `aRadius`) are
   *  moved every frame and never marked. Geometries without the attribute read 0 (drawn). */
  private markLid(m: THREE.Mesh): void {
    const g = m.geometry;
    const ground = this.ground;
    if (!ground || g.getAttribute('xrayLid') || g.getAttribute('aRadius')) return;
    const pos = g.getAttribute('position');
    const nrm = g.getAttribute('normal');
    if (!pos || !nrm) return;
    const lid = new Float32Array(pos.count);
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      n.fromBufferAttribute(nrm, i).applyMatrix3(nm).normalize();
      if (n.y > L.lidFacing && ground(p.x, p.z) - p.y < L.lidDepth) lid[i] = 1;
    }
    g.setAttribute('xrayLid', new THREE.BufferAttribute(lid, 1));
  }

  /** camera: where it is; groundY: the ground under it; blend: the underground atmosphere's 0 (surface) .. 1. */
  update(camera: THREE.Camera, groundY: number, blend: number): void {
    const show = this.on && blend < 1;
    this.group.visible = show;
    if (!show) return;
    const u = this.material.uniforms;
    u.uOpacity.value = 1 - blend;
    u.uCentre.value.set(camera.position.x, groundY, camera.position.z);
    this.seen.clear();
    for (const s of this.sources) {
      s.updateMatrixWorld(true);
      s.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.visible || (m as unknown as THREE.InstancedMesh).isInstancedMesh) return;
        this.seen.add(m);
        let t = this.twins.get(m);
        if (!t || t.geometry !== m.geometry) {
          if (t) this.group.remove(t);
          this.markLid(m);
          t = new THREE.Mesh(m.geometry, this.material);
          t.matrixAutoUpdate = false;
          t.renderOrder = L.renderOrder;
          this.twins.set(m, t);
          this.group.add(t);
        }
        t.frustumCulled = m.frustumCulled;
        t.matrix.copy(m.matrixWorld);
        t.matrixWorld.copy(m.matrixWorld);
      });
    }
    for (const [m, t] of this.twins) {
      if (this.seen.has(m)) continue;
      this.group.remove(t);
      this.twins.delete(m);
    }
  }
}
