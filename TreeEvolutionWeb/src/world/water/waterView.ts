// Draws the open-world water (web only): the lake as one flat disc at its level (the basin's terrain hides
// the parts above it) and the stream as a ribbon laid on the ground along its path. One shared, slightly
// see-through material (Water.Color / Opacity). Placement comes from world/water/waterBodies.ts.
import * as THREE from 'three';
import type { WaterTuning } from '../../data/worldTypes';
import type { Lake, Stream } from './waterBodies';

const LAKE_SEGMENTS = 64;

export function buildWaterView(t: WaterTuning, lake: Lake | null, stream: Stream | null): THREE.Group {
  const group = new THREE.Group();
  group.name = 'open-water';
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(t.Color[0], t.Color[1], t.Color[2]),
    transparent: true,
    opacity: t.Opacity,
    roughness: 0.12,
    metalness: 0.1,
    depthWrite: false,
  });
  if (lake) {
    const geo = new THREE.CircleGeometry(lake.radius, LAKE_SEGMENTS);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(lake.x, lake.level, lake.z);
    mesh.name = 'lake';
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  if (stream && stream.points.length >= 2) {
    const mesh = new THREE.Mesh(ribbon(stream, t.Stream.Lift), mat);
    mesh.name = 'stream';
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/** A flat strip, `width` wide, following the path points (y = ground + lift). */
function ribbon(s: Stream, lift: number): THREE.BufferGeometry {
  const p = s.points;
  const pos: number[] = [];
  const idx: number[] = [];
  const half = s.width / 2;
  for (let i = 0; i < p.length; i++) {
    const a = p[Math.max(i - 1, 0)];
    const b = p[Math.min(i + 1, p.length - 1)];
    let dx = b[0] - a[0];
    let dz = b[2] - a[2];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    // Side vector (perpendicular in the ground plane).
    const sx = -dz * half;
    const sz = dx * half;
    const y = p[i][1] + lift;
    pos.push(p[i][0] + sx, y, p[i][2] + sz, p[i][0] - sx, y, p[i][2] - sz);
    if (i > 0) {
      const k = (i - 1) * 2;
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); // wound to face up
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
