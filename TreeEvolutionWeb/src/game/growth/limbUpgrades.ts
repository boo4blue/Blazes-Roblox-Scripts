// What the Evolution upgrades do to roots and branches, read once per frame from TreeUpgrades.bonus():
// extra tip caps, faster branch growth, faster healing (and withered limbs recovering where they are),
// less damage taken (Ironbark: damage x 1 / (1 + bonus), never 0), stronger Wrap / Impale and Mana from
// them, and the Taproot (one chosen root and its split tips: more health, absorbs more the deeper its tip).
import type { UpgradeEffect } from '../../data/types';

export interface LimbMods {
  branchTips: number;
  rootTips: number;
  branchGrowSpeed: number; // fraction
  regen: number; // fraction
  recoverInPlace: boolean;
  damageTaken: number; // multiplier, 0 < x <= 1
  drain: number; // Wrap / Impale multiplier
  drainMana: number; // Mana per second of Wrap, and per Impale
  taprootDepth: number; // absorb fraction per metre of depth
  taprootHealth: number; // fraction
  paralyse: number; // seconds
  splitChildren: number; // extra sub-branches per branch split (Forked Growth)
  leafDensity: number; // extra leaves per metre, fraction (Lush Canopy)
  vineCount: number; // vines growing from the trunk base (Creeping Vines)
  rootGrowSpeed: number; // fraction (Fast Roots)
  vineGrowSpeed: number; // fraction (Fast Vines)
  rootDepth: number; // m below the bedrock line roots may dig (Digging Roots)
  /** Strong Grip: grip strength +fraction for Grab (limbGrab.ts). */
  gripStrength: number;
}

export const NO_MODS: LimbMods = {
  branchTips: 0,
  rootTips: 0,
  branchGrowSpeed: 0,
  regen: 0,
  recoverInPlace: false,
  damageTaken: 1,
  drain: 1,
  drainMana: 0,
  taprootDepth: 0,
  taprootHealth: 0,
  paralyse: 0,
  splitChildren: 0,
  leafDensity: 0,
  vineCount: 0,
  rootGrowSpeed: 0,
  vineGrowSpeed: 0,
  rootDepth: 0,
  gripStrength: 0,
};

export function limbMods(bonus: (e: UpgradeEffect) => number): LimbMods {
  return {
    branchTips: Math.floor(bonus('BranchTips')),
    rootTips: Math.floor(bonus('RootTips')),
    branchGrowSpeed: bonus('BranchGrowSpeed'),
    regen: bonus('LimbRegen'),
    recoverInPlace: bonus('RecoverInPlace') > 0,
    damageTaken: 1 / (1 + Math.max(0, bonus('Ironbark'))),
    drain: 1 + bonus('DrainBonus'),
    drainMana: bonus('DrainMana'),
    taprootDepth: bonus('TaprootDepth'),
    taprootHealth: bonus('TaprootHealth'),
    paralyse: bonus('ParalyseSeconds'),
    splitChildren: Math.floor(bonus('SplitChildren')),
    leafDensity: Math.max(0, bonus('LeafDensity')),
    vineCount: Math.max(0, Math.floor(bonus('VineCount'))),
    rootGrowSpeed: bonus('RootGrowSpeed'),
    vineGrowSpeed: bonus('VineGrowSpeed'),
    rootDepth: Math.max(0, bonus('RootDepth')),
    gripStrength: Math.max(0, bonus('GripStrength')),
  };
}
