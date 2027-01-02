// Ambient occlusion (High quality only, inside the bloom chain right after the scene render): soft
// contact shadows where things meet — trunks into the ground, rocks, roots, creatures' feet, crevices.
// three's GTAOPass (it renders the scene's normals and depth once more), run at a reduced resolution
// for cost. Points and lines are left out by the pass; swaying foliage is drawn unswayed in its normal
// pass, so its AO can lag the wind by a few centimetres. Numbers: `AmbientOcclusion` in webTuning.ts.
import * as THREE from 'three';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { AmbientOcclusion } from '../config/webTuning';

class ScaledGTAOPass extends GTAOPass {
  setSize(width: number, height: number): void {
    const s = AmbientOcclusion.resolutionScale;
    super.setSize(Math.max(1, Math.round(width * s)), Math.max(1, Math.round(height * s)));
  }
}

export function createAmbientOcclusion(width: number, height: number): GTAOPass {
  const pass = new ScaledGTAOPass(new THREE.Scene(), new THREE.PerspectiveCamera(), width, height);
  pass.updateGtaoMaterial({
    radius: AmbientOcclusion.radius,
    distanceExponent: AmbientOcclusion.distanceExponent,
    thickness: AmbientOcclusion.thickness,
    scale: AmbientOcclusion.scale,
    samples: AmbientOcclusion.samples,
    distanceFallOff: AmbientOcclusion.distanceFallOff,
    screenSpaceRadius: false,
  });
  pass.updatePdMaterial({ samples: AmbientOcclusion.denoiseSamples, radius: AmbientOcclusion.denoiseRadius });
  pass.blendIntensity = AmbientOcclusion.intensity;
  pass.setSize(width, height);
  return pass;
}

/** Points the pass at this frame's scene and camera. */
export function aimAmbientOcclusion(pass: GTAOPass, scene: THREE.Scene, camera: THREE.Camera): void {
  if (pass.scene !== scene || pass.camera !== camera) {
    pass.scene = scene;
    pass.camera = camera;
    pass.gtaoMaterial.defines.PERSPECTIVE_CAMERA = (camera as THREE.PerspectiveCamera).isPerspectiveCamera ? 1 : 0;
    pass.gtaoMaterial.needsUpdate = true;
  }
}
