// Types for fx.js.
import type * as THREE from 'three';

/** Motes, a halo and a soft light around the spirit; returns the per-frame update. */
export function spiritFx(anchor: THREE.Object3D): (dt: number, t: number) => void;
export function fireFx(): { group: THREE.Group; update(dt: number, t: number): void };
