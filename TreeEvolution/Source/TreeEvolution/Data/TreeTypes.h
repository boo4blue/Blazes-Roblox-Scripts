// Reflected enums shared by data, gameplay and UI. Each mirrors a TreeCore enum one-to-one
// (same order) so values convert with a cast; TreeTypes.cpp static_asserts the counts.
#pragma once

#include "CoreMinimal.h"
#include "Core/ActionRules.h"
#include "Core/IconShapes.h"
#include "Core/ResourceLedger.h"

#include "TreeTypes.generated.h"

UENUM(BlueprintType)
enum class ETreeResource : uint8
{
	NatureEnergy,
	Mana,
	Water,
	Nutrients,
	Count UMETA(Hidden)
};

UENUM(BlueprintType)
enum class ETreeIcon : uint8
{
	None,
	NatureEnergy,
	Mana,
	Water,
	Nutrients,
	Inspect,
	Analyze,
	Absorb,
	Extract,
	Harvest,
	Attack,
	Protect,
	Influence,
	ConnectRoot,
	Break,
	Lock,
	Close,
	Settings,
	View,
	Plant,
	Mushroom,
	Rock,
	Crystal,
	FallenTree,
	Seed,
	Animal,
	Count UMETA(Hidden)
};

// What executing an action does. Actions whose RequiredAbility is not unlocked show as Locked
// and never execute, so future abilities (Break, Connect Root, Influence) use Effect = None.
UENUM(BlueprintType)
enum class ETreeActionEffect : uint8
{
	None,
	Inspect,
	Analyze,
	Collect, // Absorb / Harvest / Extract: moves resources from the object into the tree
	Attack,
	Protect
};

UENUM(BlueprintType)
enum class ETreeUpgradeEffect : uint8
{
	RootReach,     // +ValuePerLevel x RootReach per level (fraction)
	AttackDamage,  // +ValuePerLevel damage per Attack per level
	EnergyRegen,   // +ValuePerLevel x Nature Energy regeneration per level (fraction)
	Capacity       // +ValuePerLevel capacity of every resource per level
};

UENUM(BlueprintType)
enum class ETreeActionState : uint8
{
	Hidden,
	Locked,
	Unavailable,
	Available
};

UENUM(BlueprintType)
enum class ETreeCameraMode : uint8
{
	Eye,    // first person from the crown
	Canopy  // higher, pulled back: sees the whole sapling
};

namespace TreeTypes
{
constexpr int32 kResourceCount = static_cast<int32>(ETreeResource::Count);

inline TreeCore::ResourceId ToCore(ETreeResource R) { return static_cast<TreeCore::ResourceId>(static_cast<int32>(R)); }
inline TreeCore::IconId ToCore(ETreeIcon I) { return static_cast<TreeCore::IconId>(static_cast<int32>(I)); }
inline ETreeActionState FromCore(TreeCore::ActionState S) { return static_cast<ETreeActionState>(static_cast<int32>(S)); }
inline ETreeResource ResourceFromIndex(int32 Index) { return static_cast<ETreeResource>(Index); }
inline ETreeIcon ResourceIcon(ETreeResource R) { return static_cast<ETreeIcon>(static_cast<int32>(ETreeIcon::NatureEnergy) + static_cast<int32>(R)); }
} // namespace TreeTypes
