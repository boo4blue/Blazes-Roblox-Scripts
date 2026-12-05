// Types for characters.js, so the game (TypeScript) can load the same anime characters.
import type * as THREE from 'three';

export interface LoadedCharacter {
  root: THREE.Group;
  vrm: unknown;
  update(dt: number, time: number): void;
  repaint(texFn: (name: string, orig: THREE.Texture | null) => THREE.Texture | null): void;
  tris: number;
  byMat: Record<string, THREE.Mesh>;
  extras: { parts: THREE.Object3D[]; update: ((dt: number, t: number) => void) | null };
}

export function loadCharacter(url: string, look: unknown): Promise<LoadedCharacter>;
