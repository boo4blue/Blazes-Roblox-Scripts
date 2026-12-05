// Reshapes the shared base face for one character, so the sisters don't share a face.
// Works on the bind-pose geometry (base body: facing +Z, eyes at about y 1.447, chin at about y 1.355).
// Morph-target deltas get the same per-vertex scaling, so blinking and expressions still line up.
import * as THREE from 'three';

const FACE_PARTS = ['Face_00_SKIN', 'FaceMouth_00_FACE', 'EyeIris_00_EYE', 'EyeWhite_00_EYE', 'FaceEyeline_00_FACE', 'FaceBrow_00_FACE', 'EyeHighlight_00_EYE'];
const EYE_PARTS = new Set(['EyeIris_00_EYE', 'EyeWhite_00_EYE', 'FaceEyeline_00_FACE', 'EyeHighlight_00_EYE']);
const EYE_Y = 1.447, CHIN_Y = 1.355, HEAD_TOP = 1.62;
const sstep = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

/** Add `weight` × morph target `name` into the base shape of every face part, permanently. */
function bakeMorph(byMat, name, weight) {
  for (const part of FACE_PARTS) {
    const m = byMat[part]; if (!m?.morphTargetDictionary) continue;
    const i = m.morphTargetDictionary[name]; if (i === undefined) continue;
    const g = m.geometry, p = g.attributes.position, d = g.morphAttributes.position[i];
    for (let v = 0; v < p.count; v++) p.setXYZ(v, p.getX(v) + d.getX(v) * weight, p.getY(v) + d.getY(v) * weight, p.getZ(v) + d.getZ(v) * weight);
  }
}

/**
 * f: { chinDrop, jawNarrow, cheekNarrow, eyeScale, eyeLift, morphs: { 'Face_Blendshape.Fcl_...': weight } }
 *  chinDrop    – lower face stretched downward by this fraction (eyes stay put)
 *  jawNarrow   – x squeeze at the chin, fading to 0 at eye level
 *  cheekNarrow – x squeeze of the whole face front below the brow
 *  eyeScale    – eye parts scaled about each eye's centre
 */
export function sculptFace(byMat, f) {
  for (const [name, w] of Object.entries(f.morphs ?? {})) bakeMorph(byMat, name, w);
  // eye centres from the iris
  const iris = byMat.EyeIris_00_EYE?.geometry.attributes.position; const cen = { l: new THREE.Vector3(), r: new THREE.Vector3() }; const n = { l: 0, r: 0 };
  if (iris) for (let i = 0; i < iris.count; i++) { const s = iris.getX(i) > 0 ? 'l' : 'r'; cen[s].x += iris.getX(i); cen[s].y += iris.getY(i); cen[s].z += iris.getZ(i); n[s]++; }
  for (const s of ['l', 'r']) if (n[s]) cen[s].divideScalar(n[s]);

  for (const part of FACE_PARTS) {
    const m = byMat[part]; if (!m) continue;
    const g = m.geometry, p = g.attributes.position, morphs = g.morphAttributes.position ?? [];
    const isEye = EYE_PARTS.has(part);
    for (let v = 0; v < p.count; v++) {
      let x = p.getX(v), y = p.getY(v), z = p.getZ(v);
      if (y > HEAD_TOP || y < 1.2) continue; // stray helper vertices far from the face
      const front = sstep(-0.06, 0.02, z); // only the front of the head changes; the back and the neck seam stay put
      let sx = 1, sy = 1;
      if (isEye && f.eyeScale && f.eyeScale !== 1) {
        const c = x > 0 ? cen.l : cen.r, k = f.eyeScale;
        x = c.x + (x - c.x) * k; y = c.y + (y - c.y) * k + (f.eyeLift ?? 0); sx = sy = k;
      }
      const below = sstep(EYE_Y, CHIN_Y, y); // 0 at the eyes → 1 at the chin
      const xs = 1 - front * ((f.jawNarrow ?? 0) * below + (f.cheekNarrow ?? 0) * sstep(1.5, EYE_Y, y));
      x *= xs; sx *= xs;
      if (y < EYE_Y) { const ys = 1 + front * (f.chinDrop ?? 0); y = EYE_Y - (EYE_Y - y) * ys; sy *= ys; }
      p.setXYZ(v, x, y, z);
      for (const d of morphs) d.setXY(v, d.getX(v) * sx, d.getY(v) * sy);
    }
    p.needsUpdate = true; for (const d of morphs) d.needsUpdate = true;
    g.computeBoundingBox(); g.computeBoundingSphere(); // normals kept: the base face has hand-tuned anime normals
  }
}
