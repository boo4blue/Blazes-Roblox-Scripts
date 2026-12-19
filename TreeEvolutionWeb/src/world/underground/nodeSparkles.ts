// Mineral veins and mana crystals read clearly against the dark soil ("dirty water" overhaul phase B, user
// 2026-12-06): each has a soft halo that pulses and a few sparkles orbiting it, amber for Nutrients, violet for Mana.
// One Points draw for all of them; positions are worked out in the vertex shader from each node's centre, so only a
// drained / broken node needs its points updated (they fade with how full it is). Numbers: NodeSparkleLook.
import * as THREE from 'three';
import { NodeSparkleLook as N } from '../../config/webTuning';
import type { BuriedObject } from './undergroundField';

const f = (n: number) => n.toFixed(4);

/** Nodes that get sparkles: generated mineral veins and mana crystals. */
export function sparkleNodes(objects: readonly BuriedObject[]): BuriedObject[] {
  return objects.filter((o) => o.kind === 'mineral' || o.kind === 'crystal');
}

export class NodeSparkles {
  readonly points: THREE.Points;
  private readonly nodes: BuriedObject[];
  private readonly versions: number[];
  private readonly strength: THREE.BufferAttribute;
  private readonly centre: THREE.BufferAttribute;
  private readonly uniforms = { uTime: { value: 0 }, uFocal: { value: 1 } };
  private readonly per = N.sparklesPerNode + 1; // + the halo

  constructor(objects: readonly BuriedObject[]) {
    this.nodes = sparkleNodes(objects);
    this.versions = this.nodes.map(() => -1);
    const n = this.nodes.length * this.per;
    const centre = new Float32Array(n * 3);
    const orbit = new Float32Array(n * 4); // radius, phase, tilt, halo (1) / sparkle (0)
    const colour = new Float32Array(n * 3);
    const strength = new Float32Array(n);
    const mineral = new THREE.Color(N.mineralColor);
    const crystal = new THREE.Color(N.crystalColor);
    this.nodes.forEach((o, k) => {
      const c = o.kind === 'mineral' ? mineral : crystal;
      for (let j = 0; j < this.per; j++) {
        const i = k * this.per + j;
        centre.set([o.pos.x, o.pos.y, o.pos.z], i * 3);
        const halo = j === this.per - 1;
        const phase = (j / N.sparklesPerNode) * Math.PI * 2 + o.id * 1.7;
        orbit.set([halo ? o.radius * N.haloSize : o.radius * N.orbit, phase, ((j * 37 + o.id * 11) % 10) / 10 - 0.5, halo ? 1 : 0], i * 4);
        colour.set([c.r, c.g, c.b], i * 3);
        strength[i] = 1;
      }
    });
    const g = new THREE.BufferGeometry();
    this.centre = new THREE.BufferAttribute(centre, 3);
    this.strength = new THREE.BufferAttribute(strength, 1);
    g.setAttribute('position', this.centre);
    g.setAttribute('aOrbit', new THREE.BufferAttribute(orbit, 4));
    g.setAttribute('aColour', new THREE.BufferAttribute(colour, 3));
    g.setAttribute('aStrength', this.strength);
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          attribute vec4 aOrbit; attribute vec3 aColour; attribute float aStrength;
          uniform float uTime; uniform float uFocal;
          varying vec3 vColour; varying float vAlpha; varying float vHalo;
          void main() {
            float halo = aOrbit.w;
            float a = aOrbit.y + uTime * ${f(N.orbitSpeed)} * (1.0 + aOrbit.z * 0.6);
            vec3 off = halo > 0.5 ? vec3(0.0) : vec3(cos(a), aOrbit.z * 1.4 + 0.25 * sin(a * 2.0 + aOrbit.y), sin(a)) * aOrbit.x;
            vec4 mv = modelViewMatrix * vec4(position + off, 1.0);
            // The halo sits in front of its node (towards the camera), or the node's own stone would hide half of it.
            if (halo > 0.5) mv.xyz += normalize(-mv.xyz) * aOrbit.x * ${f(1 / N.haloSize)} * 1.1;
            float pulse = 0.6 + 0.4 * sin(uTime * ${f(N.pulseHz * Math.PI * 2)} + aOrbit.y);
            float twinkle = 0.5 + 0.5 * sin(uTime * 3.1 + aOrbit.y * 5.0);
            vColour = aColour;
            vHalo = halo;
            vAlpha = aStrength * (halo > 0.5 ? ${f(N.haloAlpha)} * pulse : ${f(N.sparkleAlpha)} * (0.4 + 0.6 * twinkle));
            vAlpha *= 1.0 - smoothstep(${f(N.fadeStart)}, ${f(N.fadeEnd)}, -mv.z); // into the dark with distance
            float size = halo > 0.5 ? aOrbit.x : ${f(N.sparkleSize)};
            gl_PointSize = size * uFocal / max(-mv.z, 0.05);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          varying vec3 vColour; varying float vAlpha; varying float vHalo;
          void main() {
            float r = length(gl_PointCoord - 0.5) * 2.0;
            float a = vHalo > 0.5 ? pow(max(1.0 - r, 0.0), 2.0) : smoothstep(1.0, 0.0, r) * (0.5 + 0.5 * step(r, 0.35));
            a *= vAlpha;
            if (a < 0.005) discard;
            gl_FragColor = vec4(vColour, a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.points.frustumCulled = false;
    // Point sizes in metres: the focal length in pixels comes from the camera and canvas being drawn.
    const size = new THREE.Vector2();
    this.points.onBeforeRender = (renderer, _scene, camera) => {
      const fov = (camera as THREE.PerspectiveCamera).fov ?? 50;
      this.uniforms.uFocal.value = renderer.getDrawingBufferSize(size).y / (2 * Math.tan((fov * Math.PI) / 360));
    };
  }

  /** Real time. Fades a node's sparkles with how full it is (none when gone / drained). */
  update(realTime: number): void {
    this.uniforms.uTime.value = realTime;
    let dirty = false;
    this.nodes.forEach((o, k) => {
      if (this.versions[k] === o.version) return;
      this.versions[k] = o.version;
      const s = o.gone || o.capacity <= 0 ? 0 : Math.min(1, o.amount / o.capacity);
      for (let j = 0; j < this.per; j++) {
        const i = k * this.per + j;
        this.strength.setX(i, s);
        this.centre.setXYZ(i, o.pos.x, o.pos.y, o.pos.z);
      }
      dirty = true;
    });
    if (dirty) {
      this.strength.needsUpdate = true;
      this.centre.needsUpdate = true;
    }
  }
}
