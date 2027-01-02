// Every balance / feel number in the game, loaded from Content/Data/TreeTuning.json.
// The defaults here are only a safety net; the JSON is the single source of truth.
// Tests/Data/validate_tuning.py checks that every JSON key matches a UPROPERTY below.
#pragma once

#include "CoreMinimal.h"
#include "Data/TreeTypes.h"

#include "TreeTuningTypes.generated.h"

USTRUCT(BlueprintType)
struct FTreeCameraTuning
{
	GENERATED_BODY()

	// Eye view: pivot above the crown, camera pulled back along the look direction so the
	// tree's own branches and leaves stay in view.
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float EyeHeightAboveCrown = 18.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float EyePullBack = 30.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float EyeMinPitch = -70.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float EyeMaxPitch = 55.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float EyeFieldOfView = 80.0f;

	// Canopy view: looks at the whole sapling from above and behind.
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float CanopyPivotHeight = 250.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float CanopyDistance = 260.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float CanopyMinPitch = -60.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float CanopyMaxPitch = 20.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float CanopyFieldOfView = 70.0f;

	UPROPERTY(EditAnywhere, BlueprintReadOnly) float StartYaw = 0.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float StartPitch = -10.0f;

	// Seconds (exponential time constants, real time).
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float RotationSmoothing = 0.06f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float ModeTransitionSmoothing = 0.18f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float FocusSmoothing = 0.16f;

	// Selected objects are framed at this fraction of the screen width (panel goes to the right).
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float FocusScreenX = 0.32f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float FocusScreenY = 0.52f;

	UPROPERTY(EditAnywhere, BlueprintReadOnly) float DegreesPerScreenHeight = 110.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float DefaultSensitivity = 1.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float MinSensitivity = 0.3f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float MaxSensitivity = 2.5f;
};

USTRUCT(BlueprintType)
struct FTreeInputTuning
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadOnly) float TapSlopFraction = 0.018f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float TapMaxSeconds = 0.35f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float LookZoneStartFraction = 0.35f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float SelectionMaxDistance = 6000.0f;
	// Fallback sphere sweep for fat-finger taps that miss every collider by a little.
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float SelectionSweepRadius = 35.0f;
};

USTRUCT(BlueprintType)
struct FTreeTimeTuning
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadOnly) float SelectionTimeScale = 0.25f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float SettingsTimeScale = 0.05f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float SlowEaseSeconds = 0.18f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float RestoreEaseSeconds = 0.25f;
};

USTRUCT(BlueprintType)
struct FTreeResourceDef
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadOnly) ETreeResource Resource = ETreeResource::NatureEnergy;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString DisplayName;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString Description;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FLinearColor Color = FLinearColor::White;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float Capacity = 100.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float Start = 0.0f;
	// The tree's own passive regeneration (photosynthesis etc.), per second of world time.
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float RegenPerSecond = 0.0f;
};

USTRUCT(BlueprintType)
struct FTreeResourceAmount
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadOnly) ETreeResource Resource = ETreeResource::NatureEnergy;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float Amount = 0.0f;
};

USTRUCT(BlueprintType)
struct FTreeResourceHold
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadOnly) ETreeResource Resource = ETreeResource::NatureEnergy;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float Capacity = 0.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float StartFraction = 1.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float RegenPerSecond = 0.0f;
};

USTRUCT(BlueprintType)
struct FTreeAbilityDef
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString Id;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString DisplayName;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString Description;
};

USTRUCT(BlueprintType)
struct FTreeActionDef
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString Id;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString DisplayName;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString ShortDescription;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) ETreeIcon Icon = ETreeIcon::None;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) ETreeActionEffect Effect = ETreeActionEffect::None;
	// Empty = always unlocked. Otherwise an FTreeAbilityDef id the tree must have.
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString RequiredAbility;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) bool bRequiresReach = false;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) bool bHideWhenUnavailable = false;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) TArray<FTreeResourceAmount> Cost;

	// Collect: which resources (empty = everything the object holds), how much of the object's
	// capacity one use takes, and whether the object is used up (harvested / shattered).
	UPROPERTY(EditAnywhere, BlueprintReadOnly) TArray<ETreeResource> Collects;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float CollectFraction = 0.35f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) bool bConsumesTarget = false;

	UPROPERTY(EditAnywhere, BlueprintReadOnly) float Damage = 0.0f;          // Attack
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float ProtectSeconds = 0.0f;  // Protect
};

USTRUCT(BlueprintType)
struct FTreeCreatureLevelDef
{
	GENERATED_BODY()

	// Each spawn rolls a level in [MinLevel, MaxLevel] (0 = no levels). Stats = Base + PerLevel * (Level - 1).
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 MinLevel = 0;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 MaxLevel = 0;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float HealthBase = 1.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float HealthPerLevel = 0.0f;
	// Fraction of each hit's damage ignored (capped at MaxDefense).
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float DefenseBase = 0.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float DefensePerLevel = 0.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float MaxDefense = 0.6f;
	// Movement speed multiplier (hop time / flight speed).
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float SpeedBase = 1.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float SpeedPerLevel = 0.0f;
	// Evolution points: killing pays KillPointsPerLevel * Level; fully absorbing the remains pays
	// RemainsPointsPerLevel * Level more, in proportion to the amount absorbed.
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float KillPointsPerLevel = 0.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float RemainsPointsPerLevel = 0.0f;
};

USTRUCT(BlueprintType)
struct FTreeObjectDef
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString Id;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString DisplayName;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString Category;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) ETreeIcon CategoryIcon = ETreeIcon::None;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString Description;
	// Extra lore shown by Inspect.
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString InspectText;
	// Action ids, in menu order.
	UPROPERTY(EditAnywhere, BlueprintReadOnly) TArray<FString> Actions;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) TArray<FTreeResourceHold> Holds;
	// After being consumed, the object regrows after this many seconds (0 = never).
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float RespawnSeconds = 0.0f;
	// Creatures only (0 = cannot be hurt).
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float MaxHealth = 0.0f;
	// Creatures only: object definition the creature turns into when its health reaches 0.
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString RemainsId;
	// Creatures only: level range, stats and Evolution rewards.
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FTreeCreatureLevelDef Level;
	// Remains only: the body disappears after this many seconds if not fully absorbed (0 = never).
	// The creature then respawns at home after its own RespawnSeconds.
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float RemainsTimeoutSeconds = 0.0f;
};

USTRUCT(BlueprintType)
struct FTreeInteractionTuning
{
	GENERATED_BODY()

	// Horizontal distance from the trunk the roots reach (plus the object's footprint).
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float RootReach = 1600.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FLinearColor HighlightColor = FLinearColor(0.55f, 1.0f, 0.6f, 1.0f);
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float HighlightPulseSpeed = 3.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float MinSelectRadius = 45.0f;
	// Seconds the tree's crown glows after gaining resources.
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float GainPulseSeconds = 0.6f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float WispFlightSeconds = 0.8f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float RegrowSeconds = 2.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float ToastSeconds = 2.6f;
};

USTRUCT(BlueprintType)
struct FTreeCreatureTuning
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadOnly) float HareWanderRadius = 900.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float HareHopDistance = 70.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float HareHopSeconds = 0.32f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float HareHopHeight = 18.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float HareRestMin = 1.2f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float HareRestMax = 4.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float HareFleeHops = 6.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float MothOrbitRadius = 60.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float MothOrbitSpeed = 0.7f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float MothBobHeight = 25.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float MothWingFlapHz = 7.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float MothWingFlapDegrees = 55.0f;
};

USTRUCT(BlueprintType)
struct FTreeWorldTuning
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 Seed = 2026;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float TerrainHalfExtent = 6000.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float TerrainCellSize = 100.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float ClearingRadius = 1500.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float EdgeRise = 160.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float NoiseAmplitude = 30.0f;

	UPROPERTY(EditAnywhere, BlueprintReadOnly) float SaplingHeight = 140.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float SaplingTrunkRadius = 4.2f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 SaplingBranches = 7;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 SaplingRoots = 7;

	UPROPERTY(EditAnywhere, BlueprintReadOnly) float SaplingKeepOut = 220.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float InnerPropRadius = 1350.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float EdgePropMin = 1750.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float EdgePropMax = 2100.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float ForestInnerRadius = 1750.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float ForestOuterRadius = 5200.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float PondRadius = 320.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float SpringRadius = 120.0f;

	// Prop counts.
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 Sunpetals = 5;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 Dewferns = 3;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 Thornberries = 3;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 Glowcaps = 4;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 Puffballs = 3;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 MossyBoulders = 3;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 VeinedBoulders = 2;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 Crystals = 3;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 FallenLogs = 2;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 SeedPods = 5;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 LeyMotes = 3;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 Hares = 2;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 Glowmoths = 5;

	// Decor counts (merged into chunk meshes).
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 GrassClumps = 2000;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 TinyFlowerPatches = 140;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 Pebbles = 90;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 SmallFerns = 70;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 BroadleafTrees = 70;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 ConiferTrees = 55;

	// Chunking / static LOD.
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float SmallChunkSize = 1000.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float SmallCullDistance = 4000.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 TreeSectors = 12;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float TreeLowDetailDistance = 2600.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float PropCullDistance = 7000.0f;

	// Ambient magic motes floating over the clearing.
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 MagicMotes = 48;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float MagicMoteRadius = 1300.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float MagicMoteUpdateHz = 30.0f;
};

USTRUCT(BlueprintType)
struct FTreeAtmosphereTuning
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadOnly) float SunPitch = -32.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float SunYaw = -35.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float SunIntensityLux = 8.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FLinearColor SunColor = FLinearColor(1.0f, 0.88f, 0.7f, 1.0f);
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float SkyLightIntensity = 1.2f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float FogDensity = 0.03f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float FogHeightFalloff = 0.25f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FLinearColor FogColor = FLinearColor(0.42f, 0.52f, 0.5f, 1.0f);
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float FogStartDistance = 600.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float BloomIntensity = 0.6f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float Saturation = 1.08f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float VignetteIntensity = 0.3f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float ShadowDistance = 3500.0f;
};

USTRUCT(BlueprintType)
struct FTreeDayNightTuning
{
	GENERATED_BODY()

	// In-game seconds of daylight and of night (one day = both).
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float DaySeconds = 600.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float NightSeconds = 600.0f;
	// A new game starts this many seconds after dawn.
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float StartSeconds = 45.0f;
	// Seconds over which light fades in after dawn / dusk and out before them.
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float TwilightSeconds = 60.0f;
	// Sun / moon arc: elevation (degrees above the horizon) at the ends and the middle, yaw at rise and set.
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float HorizonElevation = 18.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float NoonElevation = 58.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float RiseYaw = 45.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float SetYaw = -115.0f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float MoonIntensityLux = 1.4f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FLinearColor MoonColor = FLinearColor(0.55f, 0.65f, 1.0f, 1.0f);
	// Sky light at night as a fraction of Atmosphere.SkyLightIntensity.
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float NightSkyLightFraction = 0.16f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FLinearColor NightFogColor = FLinearColor(0.025f, 0.04f, 0.09f, 1.0f);
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FLinearColor NightSkyTopColor = FLinearColor(0.01f, 0.015f, 0.05f, 1.0f);
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FLinearColor NightSkyHorizonColor = FLinearColor(0.04f, 0.06f, 0.14f, 1.0f);
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FLinearColor NightSkyLightColor = FLinearColor(0.2f, 0.3f, 0.85f, 1.0f);
};

USTRUCT(BlueprintType)
struct FTreeEvolutionTuning
{
	GENERATED_BODY()

	// Evolution points received at every dawn (the first after one full day).
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float PointsPerDay = 0.1f;
	// Seconds a kill / absorb / sunrise notice stays on screen.
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float NoticeSeconds = 3.2f;
};

// Permanent tree upgrade bought with Evolution points. Level n costs BaseCost * CostGrowth^(n-1).
USTRUCT(BlueprintType)
struct FTreeUpgradeDef
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString Id;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString DisplayName;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FString Description;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) ETreeIcon Icon = ETreeIcon::None;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) ETreeUpgradeEffect Effect = ETreeUpgradeEffect::RootReach;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) int32 MaxLevel = 5;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float BaseCost = 0.3f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float CostGrowth = 1.6f;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) float ValuePerLevel = 0.0f;
};

USTRUCT(BlueprintType)
struct FTreeTuning
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadOnly) FTreeCameraTuning Camera;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FTreeInputTuning Input;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FTreeTimeTuning Time;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FTreeInteractionTuning Interaction;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FTreeCreatureTuning Creatures;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FTreeWorldTuning World;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FTreeAtmosphereTuning Atmosphere;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FTreeDayNightTuning DayNight;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) FTreeEvolutionTuning Evolution;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) TArray<FTreeResourceDef> Resources;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) TArray<FTreeAbilityDef> Abilities;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) TArray<FString> StartingAbilities;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) TArray<FTreeActionDef> Actions;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) TArray<FTreeObjectDef> Objects;
	UPROPERTY(EditAnywhere, BlueprintReadOnly) TArray<FTreeUpgradeDef> Upgrades;
};
