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
      headScale: 0.97,      // a slightly smaller head reads older (0.94 made the head look small inside the hair)
      chinDrop: 0.08, jawNarrow: 0.12, cheekNarrow: 0.04, eyeScale: 0.9, eyeLift: 0,
      brow: { thin: 0.6, length: 1.1, tilt: 0.16, lift: 0.004 }, // thin, straight, outer ends swept up
      morphs: { 'Face_Blendshape.Fcl_MTH_Small': 0.35 },
      // her own base hair, restyled in place (hairRestyle.js); heights are bind-pose metres
      hairRestyle: {
        minStrandVerts: 20,                       // smaller pieces are caps/fillers, left alone
        longer: { fromY: 1.34, stretch: 1.6 },    // below shoulder height, strands and bone chains are 1.6x longer (waist -> hip)
        messy: { seed: 7, lengthJitter: 0.1, flick: 0.035, taper: 0.6, tipLength: 0.08, binSize: 0.008, pairDist: 0.02 },
        bangs: { minY: 1.3, minZ: -0.05, dir: 1, sweep: 0.045, curve: 1.3, sideWidth: 0.06, extraLength: 0.035, forward: 0.006,
          boneTop: 1.6, boneBottom: 1.45, boneMinY: 1.49 },
      },
    },
  },

  // ---- stage ----
  grassTufts: 520, willowStrands: 70, motes: 70, flames: 16, embers: 40,
};
