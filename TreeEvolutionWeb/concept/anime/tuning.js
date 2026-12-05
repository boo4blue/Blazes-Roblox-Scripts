// All tuning numbers for the anime character viewer live here.
export const T = {
  // ---- placement ----
  slots: { elder: -0.95, younger: 0, spirit: 0.95 },
  facing: { elder: 0.28, younger: 0, spirit: -0.28 },
  scale: { elder: 1.0, younger: 0.96, spirit: 1.03 },
  spiritFloat: 0.12, spiritBob: 0.035, spiritBobSpeed: 1.1,

  // ---- camera ----
  camAll: { pos: [0, 1.35, 4.4], target: [0, 0.85, 0] },
  camAllTall: { pos: [0, 1.4, 9.8], target: [0, -0.55, 0] },
  camOne: { dist: 3.0, height: 1.12, targetY: 0.9 },
  camFace: { dist: 0.55, height: 1.4, targetY: 1.38 },
  autoRotateSpeed: 0.6,

  // ---- light (one key light drives the cel shading) ----
  sunDir: [0.45, 0.75, 0.6],        // toward the light, world space
  sunColor: 0xfff1de, sunIntensity: 1.0,
  ambient: 0x5d6680,                // flat sky fill added on top of the ramp
  backLight: 0x9db8ff,

  // ---- cel shading (Genshin-style) ----
  shadowPos: 0.5,     // where on the half-lambert (0..1) the lit/shadow edge sits
  shadowSoft: 0.035,  // half-width of the soft edge
  shadowTint: { skin: 0xf0b3a6, cloth: 0xa7a4c8, hair: 0x9b8ab0 }, // multiplied into albedo in shadow
  castShadowStrength: 0.85,
  rim: { width: 0.18, strength: 0.38, color: 0xfff4e6 },
  hairRing: { strength: 0.32, y0: 0.42, y1: 0.62 }, // view-space normal.y band for the "angel ring"
  faceShadow: { soft: 0.07, nose: 0.12 },
  outline: { width: 0.0011, face: 0.55 },

  // ---- pose (radians on normalized VRM bones) ----
  pose: {
    upperArmZ: 1.18, lowerArmZ: 0.12, lowerArmY: 0.25, handZ: 0.08, fingersCurl: 0.25,
  },
  breath: 0.015, headSway: 0.03, blinkEvery: [2.2, 5.0], blinkTime: 0.14,

  // ---- per-character face/head shape (sculpt.js); characters not listed keep the base face ----
  faces: {
    elder: {
      headScale: 0.94,      // a smaller head reads older
      chinDrop: 0.08, jawNarrow: 0.12, cheekNarrow: 0.04, eyeScale: 0.9, eyeLift: 0,
      brow: { thin: 0.6, length: 1.1, tilt: 0.16, lift: 0.004 }, // thin, straight, outer ends swept up
      morphs: { 'Face_Blendshape.Fcl_MTH_Small': 0.35 },
      // her hair is entirely the added hair (outfits.js spikyHair; the base model's hair is hidden); counts per region, lengths in metres.
      // front: long locks hanging in front of the shoulders; hairline: cap edge latitude in degrees at [front, side, back]
      spikes: { seed: 11, top: 12, side: 10, bangs: 13, bangTipY: 1.485, bangW: [0.03, 0.042], back: 26, topLen: [0.1, 0.17], sideLen: [0.12, 0.2], backLen: [0.46, 0.66],
        front: 14, frontLen: [0.22, 0.38], hairline: [30, -12, -38], lift: [0.12, 0.22], backDrift: 0.006, backJitter: 0.01 }, // lift: how far locks stand off the skull (0 = flat); back strands hang straight
    },
  },

  // ---- stage ----
  grassTufts: 520, willowStrands: 70, motes: 70, flames: 16, embers: 40,
};
