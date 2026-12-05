// Types for genshinShader.js (only what the game uses).
import type * as THREE from 'three';

/** Points the cel shading light at the camera's view space; call once per frame before rendering. */
export function updateLighting(camera: THREE.Camera): void;
