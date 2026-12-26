// Shape of TreeTuning.json (same file as the Unreal project's Content/Data/TreeTuning.json).
// Keys mirror the UPROPERTY names in TreeEvolution/Source/TreeEvolution/Data/TreeTuningTypes.h.
// Distances are Unreal centimetres; convert with UE_TO_M where used.
import type { ResourceId } from '../core/resourceLedger';

export interface LinearColor { R: number; G: number; B: number; A: number }

export type IconName =
  | 'None' | 'NatureEnergy' | 'Mana' | 'Water' | 'Nutrients' | 'Inspect' | 'Analyze' | 'Absorb' | 'Extract'
  | 'Harvest' | 'Attack' | 'Protect' | 'Influence' | 'ConnectRoot' | 'Break' | 'Lock' | 'Close' | 'Settings'
  | 'View' | 'Plant' | 'Mushroom' | 'Rock' | 'Crystal' | 'FallenTree' | 'Seed' | 'Animal';

export type ActionEffect = 'None' | 'Inspect' | 'Analyze' | 'Collect' | 'Attack' | 'Protect';

export interface CameraTuning {
  EyeHeightAboveCrown: number; EyePullBack: number; EyeMinPitch: number; EyeMaxPitch: number; EyeFieldOfView: number;
  CanopyPivotHeight: number; CanopyDistance: number; CanopyMinPitch: number; CanopyMaxPitch: number; CanopyFieldOfView: number;
  StartYaw: number; StartPitch: number; RotationSmoothing: number; ModeTransitionSmoothing: number; FocusSmoothing: number;
  FocusScreenX: number; FocusScreenY: number; DegreesPerScreenHeight: number;
  DefaultSensitivity: number; MinSensitivity: number; MaxSensitivity: number;
}
export interface InputTuning { TapSlopFraction: number; TapMaxSeconds: number; LookZoneStartFraction: number; SelectionMaxDistance: number; SelectionSweepRadius: number }
export interface TimeTuning { SelectionTimeScale: number; SettingsTimeScale: number; SlowEaseSeconds: number; RestoreEaseSeconds: number }
export interface InteractionTuning {
  RootReach: number; HighlightColor: LinearColor; HighlightPulseSpeed: number; MinSelectRadius: number;
  GainPulseSeconds: number; WispFlightSeconds: number; RegrowSeconds: number; ToastSeconds: number;
}
export interface CreatureTuning {
  HareWanderRadius: number; HareHopDistance: number; HareHopSeconds: number; HareHopHeight: number; HareRestMin: number;
  HareRestMax: number; HareFleeHops: number; MothOrbitRadius: number; MothOrbitSpeed: number; MothBobHeight: number;
  MothWingFlapHz: number; MothWingFlapDegrees: number;
}
export interface WorldTuning {
  Seed: number; TerrainHalfExtent: number; TerrainCellSize: number; ClearingRadius: number; EdgeRise: number; NoiseAmplitude: number;
  SaplingHeight: number; SaplingTrunkRadius: number; SaplingBranches: number; SaplingRoots: number;
  SaplingKeepOut: number; InnerPropRadius: number; EdgePropMin: number; EdgePropMax: number; ForestInnerRadius: number;
  ForestOuterRadius: number; PondRadius: number; SpringRadius: number;
  Sunpetals: number; Dewferns: number; Thornberries: number; Glowcaps: number; Puffballs: number; MossyBoulders: number;
  VeinedBoulders: number; Crystals: number; FallenLogs: number; SeedPods: number; LeyMotes: number; Hares: number; Glowmoths: number;
  GrassClumps: number; TinyFlowerPatches: number; Pebbles: number; SmallFerns: number; BroadleafTrees: number; ConiferTrees: number;
  SmallChunkSize: number; SmallCullDistance: number; TreeSectors: number; TreeLowDetailDistance: number; PropCullDistance: number;
  MagicMotes: number; MagicMoteRadius: number; MagicMoteUpdateHz: number;
}
export interface AtmosphereTuning {
  SunPitch: number; SunYaw: number; SunIntensityLux: number; SunColor: LinearColor; SkyLightIntensity: number;
  FogDensity: number; FogHeightFalloff: number; FogColor: LinearColor; FogStartDistance: number;
  BloomIntensity: number; Saturation: number; VignetteIntensity: number; ShadowDistance: number;
}
export interface DayNightTuning {
  DaySeconds: number; NightSeconds: number; StartSeconds: number; TwilightSeconds: number;
  HorizonElevation: number; NoonElevation: number; RiseYaw: number; SetYaw: number;
  MoonIntensityLux: number; MoonColor: LinearColor; NightSkyLightFraction: number;
  NightFogColor: LinearColor; NightSkyTopColor: LinearColor; NightSkyHorizonColor: LinearColor; NightSkyLightColor: LinearColor;
}
export interface EvolutionTuning { PointsPerDay: number; NoticeSeconds: number }
export interface CreatureLevelDef {
  MinLevel: number; MaxLevel: number; HealthBase: number; HealthPerLevel: number;
  DefenseBase: number; DefensePerLevel: number; MaxDefense: number; SpeedBase: number; SpeedPerLevel: number;
  KillPointsPerLevel: number; RemainsPointsPerLevel: number;
}
export type UpgradeEffect =
  | 'RootReach' | 'AttackDamage' | 'EnergyRegen' | 'Capacity'
  // Web-only effects (data/upgradeTuning.json); bonus() sums PerLevel x level for each.
  | 'BranchTips' | 'BranchGrowSpeed' | 'ParalyseSeconds'
  | 'RootTips' | 'DrainBonus' | 'DrainMana'
  | 'TaprootDepth' | 'TaprootHealth'
  | 'LimbRegen' | 'RecoverInPlace'
  | 'Ironbark' | 'SpiritField' | 'SeedNurture'
  // Tree picture upgrades (user 2026-12-06): branch length, leaves per metre, sub-branches per split.
  | 'BranchReach' | 'LeafDensity' | 'SplitChildren'
  | 'VineCount' | 'VineReach'
  | 'RootGrowSpeed' | 'VineGrowSpeed'
  // Digging Roots (user 2026-12-12): metres roots may dig below the bedrock line (Taproot double).
  | 'RootDepth'
  // Strong Grip (user 2026-12-12): vine / branch grip strength for Grab, +fraction per level.
  | 'GripStrength'
  // Advanced Tree Evolution (speciesTuning.json): Mana regen scale, like EnergyRegen.
  | 'ManaRegen';
export interface UpgradeEffectValue { Effect: UpgradeEffect; PerLevel: number }
/** Unreal's shape has one Effect + ValuePerLevel and a MaxLevel; the web list has Effects and no cap. */
export interface UpgradeDef {
  Id: string; DisplayName: string; Description: string; Icon: IconName;
  Effect?: UpgradeEffect; ValuePerLevel?: number; Effects?: UpgradeEffectValue[];
  /** Missing = no level cap. */
  MaxLevel?: number; BaseCost: number; CostGrowth: number;
}
export interface ResourceDef { Resource: ResourceId; DisplayName: string; Description: string; Color: LinearColor; Capacity: number; Start: number; RegenPerSecond: number }
export interface ResourceAmount { Resource: ResourceId; Amount: number }
export interface ResourceHold { Resource: ResourceId; Capacity: number; StartFraction?: number; RegenPerSecond?: number }
export interface AbilityDef { Id: string; DisplayName: string; Description: string }
export interface ActionDef {
  Id: string; DisplayName: string; ShortDescription: string; Icon: IconName; Effect: ActionEffect;
  RequiredAbility?: string; bRequiresReach?: boolean; bHideWhenUnavailable?: boolean; Cost?: ResourceAmount[];
  Collects?: ResourceId[]; CollectFraction?: number; bConsumesTarget?: boolean; Damage?: number; ProtectSeconds?: number;
}
export interface ObjectDef {
  Id: string; DisplayName: string; Category: string; CategoryIcon: IconName; Description: string; InspectText: string;
  Actions: string[]; Holds?: ResourceHold[]; RespawnSeconds?: number; MaxHealth?: number; RemainsId?: string;
  Level?: CreatureLevelDef; RemainsTimeoutSeconds?: number;
}
export interface Tuning {
  Camera: CameraTuning; Input: InputTuning; Time: TimeTuning; Interaction: InteractionTuning; Creatures: CreatureTuning;
  World: WorldTuning; Atmosphere: AtmosphereTuning; DayNight: DayNightTuning; Evolution: EvolutionTuning; Resources: ResourceDef[]; Abilities: AbilityDef[];
  StartingAbilities: string[]; Actions: ActionDef[]; Objects: ObjectDef[]; Upgrades: UpgradeDef[];
}
