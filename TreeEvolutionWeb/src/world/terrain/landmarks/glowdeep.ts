// Glowdeep's landmarks (the novel's spirit-stone mine and underground spirit river, original names):
// dark spirit-stone outcrops with glowing crystal shards growing on and round them, the spirit river
// glowing on the Glowdeep Stream out of the cave (water/spiritRiver.ts) and wisps drifting over it.
// Built once. Numbers in worldTuning.json (Landmarks.Glowdeep).
import * as THREE from 'three';
import type { WorldTuning } from '../../../data/worldTypes';
import { sharedMaterial } from '../../../render/materials';
import { createSpiritRiver, type SpiritRiver } from '../../water/spiritRiver';
import { streamDistance, type Stream } from '../../water/waterBodies';
import { boulderGeometry, crystalGeometry } from '../areaDecorModels';
import type { Area } from '../areas';
import { createGlowMotes, type GlowMotes } from '../glowMotes';
import type { Land } from '../worldHeight';
import { rngFor, scatterInArea } from './place';

const ROCK_SEED = 11; // boulder shape
const ROCK_SQUASH: [number, number] = [0.7, 0.85]; // height, depth per width
const ROCK_TOP = 0.25; // boulder centre lift (areaDecorModels BOULDER_LIFT), per m
const ROCK_TINT: [number, number] = [0.8, 1.15];
const ON_ROCK = 0.55; // share of shards growing on the rock (the rest round its foot)
const ON_ROCK_REACH = 0.7; // of the rock's half width
const FOOT_RING: [number, number] = [0.55, 0.95]; // of the rock's width, from its centre
const EMBED = 0.15; // of a shard's size, sunk into what it grows from
const TILT = 0.7; // rad of outward lean at the rock's edge
const SLOPE_STEP = 1.5; // m
const WISP_SPREAD = 1.6; // m either side of the river
const UP = new THREE.Vector3(0, 1, 0);

export class GlowdeepLandmarks {
  readonly group = new THREE.Group();
  readonly glow: GlowMotes;
  readonly river: SpiritRiver | null;
  readonly counts: { seams: number; crystals: number; wisps: number; river: number };
  /** Where the spirit-stone outcrops are (x, z), for tests and screenshots. */
  readonly seamAt: [number, number][];

  constructor(t: WorldTuning, land: Land, stream: Stream | null, cave: { x: number; z: number } | null) {
    const g = t.Landmarks.Glowdeep;
    const a = land.areas.find((it) => it.t.Id === g.Area) as Area;
    const seed = t.Landmarks.Seed;
    const se = g.Seams;
    const mat = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const colour = new THREE.Color();
    const axis = new THREE.Vector3();

    // Spirit-stone outcrops: on flat-enough ground, off the stream, outside the cave mouth's clearing.
    const r = rngFor(seed, 31);
    const keepCave = t.Decor.CaveMouth.KeepClear;
    const ok = (x: number, z: number) => {
      const gx = (land.height(x + SLOPE_STEP, z) - land.height(x - SLOPE_STEP, z)) / (2 * SLOPE_STEP);
      const gz = (land.height(x, z + SLOPE_STEP) - land.height(x, z - SLOPE_STEP)) / (2 * SLOPE_STEP);
      if (1 / Math.hypot(gx, 1, gz) < se.MinNy) return false;
      if (stream && streamDistance(stream, x, z) < se.KeepOff + se.RockSize[1]) return false;
      return !(cave && Math.hypot(x - cave.x, z - cave.z) < keepCave);
    };
    const spots = scatterInArea(a, se.Count, r, se.From, ok);
    const rocks = new THREE.InstancedMesh(boulderGeometry(1, ROCK_SEED), sharedMaterial('surface'), Math.max(1, spots.length));
    const maxShards = Math.max(1, spots.length * Math.ceil(se.Crystals[1]));
    const shards = new THREE.InstancedMesh(crystalGeometry(), spiritStoneMaterial(se.FogShare), maxShards);
    const c0 = new THREE.Color(...se.Colors[0]);
    const c1 = new THREE.Color(...se.Colors[1]);
    let n = 0;
    spots.forEach(([x, z], i) => {
      const w = r.range(se.RockSize[0], se.RockSize[1]);
      const yaw = r.range(0, Math.PI * 2);
      const base = land.height(x, z) - se.Sink;
      mat.compose(pos.set(x, base, z), q.setFromAxisAngle(UP, yaw), scale.set(w, w * ROCK_SQUASH[0], w * ROCK_SQUASH[1]));
      rocks.setMatrixAt(i, mat);
      const k = r.range(ROCK_TINT[0], ROCK_TINT[1]);
      rocks.setColorAt(i, colour.setRGB(se.RockColor[0] * k, se.RockColor[1] * k, se.RockColor[2] * k));
      // Shards: on the rock's upper face, leaning out more toward its edge, and round its foot.
      const count = Math.round(r.range(se.Crystals[0], se.Crystals[1]));
      const hue = r.next(); // one outcrop keeps one colour family
      for (let s = 0; s < count && n < maxShards; s++) {
        const ang = r.range(0, Math.PI * 2);
        const dx = Math.cos(ang);
        const dz = Math.sin(ang);
        const size = r.range(se.CrystalSize[0], se.CrystalSize[1]);
        let px: number;
        let pz: number;
        let py: number;
        let tilt: number;
        if (r.next() < ON_ROCK) {
          const f = Math.sqrt(r.next()) * ON_ROCK_REACH; // of the half width
          px = x + dx * f * w * 0.5;
          pz = z + dz * f * w * 0.5;
          py = base + w * ROCK_SQUASH[0] * (ROCK_TOP + 0.5 * Math.sqrt(1 - f * f)) - EMBED * size;
          tilt = f * TILT;
        } else {
          const d = r.range(FOOT_RING[0], FOOT_RING[1]) * w;
          px = x + dx * d;
          pz = z + dz * d;
          py = land.height(px, pz) - EMBED * size;
          tilt = TILT * 0.6;
        }
        q.setFromAxisAngle(axis.set(dz, 0, -dx), tilt).multiply(new THREE.Quaternion().setFromAxisAngle(UP, r.range(0, Math.PI * 2)));
        mat.compose(pos.set(px, py, pz), q, scale.set(size, size, size));
        shards.setMatrixAt(n, mat);
        shards.setColorAt(n, colour.copy(c0).lerp(c1, Math.min(1, Math.max(0, hue + r.range(-0.15, 0.15)))));
        n++;
      }
    });
    rocks.count = spots.length;
    rocks.castShadow = true;
    rocks.receiveShadow = true;
    rocks.computeBoundingSphere();
    shards.count = n;
    shards.computeBoundingSphere();
    this.group.add(rocks, shards);

    // The spirit river and the wisps over it (only past the cave mouth, where it can be seen).
    this.river = stream && stream.points.length >= 2 ? createSpiritRiver(stream, g.River, land.height) : null;
    const wisps: [number, number, number][] = [];
    if (this.river) {
      this.group.add(this.river.mesh);
      const p = stream!.points;
      const wr = rngFor(seed, 32);
      for (let i = 0; i < g.Wisps.Count; i++) {
        const at = p[Math.floor(wr.next() * p.length)];
        const x = at[0] + wr.range(-WISP_SPREAD, WISP_SPREAD);
        const z = at[2] + wr.range(-WISP_SPREAD, WISP_SPREAD);
        wisps.push([x, Math.max(land.height(x, z), at[1]), z]);
      }
    }
    this.glow = createGlowMotes(wisps, g.Wisps, seed + 33);
    this.group.add(this.glow.points);
    this.seamAt = spots;
    this.counts = { seams: spots.length, crystals: n, wisps: wisps.length, river: this.river ? this.river.length : 0 };
  }
}

/** Unlit shards in their own colour that take only fogShare of the scene fog, so they glow through it. */
function spiritStoneMaterial(fogShare: number): THREE.Material {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true });
  const share = fogShare.toFixed(3);
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <fog_fragment>',
      `#ifdef USE_FOG
        #ifdef FOG_EXP2
          float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
        #else
          float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
        #endif
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor * ${share});
      #endif`,
    );
  };
  m.customProgramCacheKey = () => `spirit-stone-${share}`;
  return m;
}
