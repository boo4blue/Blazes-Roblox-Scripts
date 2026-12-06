// Scenery trees between the follow camera and the body it follows are see-through: a dithered hole
// around the camera -> focus segment (materials.ts, 'foliage' with occlude). The camera sets the
// segment each frame (possessionCamera.ts) and clears it when it hands back to the tree view.
import * as THREE from 'three';

export const occluderUniforms = {
  uOccOn: { value: 0 },
  uOccCam: { value: new THREE.Vector3() },
  uOccFocus: { value: new THREE.Vector3() },
};

export function setOccluder(camera: THREE.Vector3, focus: THREE.Vector3): void {
  occluderUniforms.uOccOn.value = 1;
  occluderUniforms.uOccCam.value.copy(camera);
  occluderUniforms.uOccFocus.value.copy(focus);
}

export function clearOccluder(): void {
  occluderUniforms.uOccOn.value = 0;
}
