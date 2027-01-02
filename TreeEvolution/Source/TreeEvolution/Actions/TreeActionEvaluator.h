// Builds the contextual action list for a selected object: which actions appear, which are
// greyed out and why. Pure data + rules (TreeCore::EvaluateActionRule); no side effects.
#pragma once

#include "CoreMinimal.h"
#include "Data/TreeTuningTypes.h"

class UTreeDataSubsystem;
class UTreeInteractableComponent;
class UTreeProgressComponent;
class UTreeResourceComponent;

// The tree's side of an action check.
struct FTreeActorContext
{
	const UTreeResourceComponent* Resources = nullptr;
	const UTreeProgressComponent* Progress = nullptr;
	FVector TrunkLocation = FVector::ZeroVector;
};

struct FTreeActionView
{
	FString ActionId;
	FText Label;
	FText Description;
	ETreeIcon Icon = ETreeIcon::None;
	ETreeActionState State = ETreeActionState::Hidden;
	// Cost when available ("2 Mana"), the reason when unavailable, the ability when locked.
	FText StatusText;
};

namespace TreeActionEvaluator
{
ETreeActionState EvaluateOne(const UTreeDataSubsystem& Data, const FTreeActionDef& Action, const UTreeInteractableComponent& Target,
	const FTreeActorContext& Tree, FText* OutStatus);

// Visible actions only (Hidden ones are dropped), in the object's menu order.
TArray<FTreeActionView> EvaluateActions(const UTreeDataSubsystem& Data, const UTreeInteractableComponent& Target, const FTreeActorContext& Tree);

// Resources a Collect action takes from Target (its Collects list, or everything the object holds).
TArray<ETreeResource> CollectedResources(const FTreeActionDef& Action, const UTreeInteractableComponent& Target);

bool IsInReach(const UTreeDataSubsystem& Data, const UTreeInteractableComponent& Target, const FTreeActorContext& Tree);

FText FormatAmounts(const UTreeDataSubsystem& Data, const TArray<FTreeResourceAmount>& Amounts, bool bSigned);
} // namespace TreeActionEvaluator
