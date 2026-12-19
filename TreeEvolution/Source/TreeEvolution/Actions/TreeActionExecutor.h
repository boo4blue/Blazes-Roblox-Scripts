// Executes one action on one object. Re-checks the rules first, so a stale button press can
// never spend resources on an action that is no longer possible.
#pragma once

#include "Actions/TreeActionEvaluator.h"
#include "CoreMinimal.h"

class UTreeResourceComponent;

struct FTreeActionOutcome
{
	bool bSucceeded = false;
	FText Message;                         // toast text (may be empty)
	TArray<FTreeResourceAmount> Gained;     // resources moved into the tree
	bool bShowInspectDetails = false;
	bool bTargetGone = false;              // consumed: the selection should close
};

namespace TreeActionExecutor
{
FTreeActionOutcome Execute(const UTreeDataSubsystem& Data, const FString& ActionId, UTreeInteractableComponent& Target,
	UTreeResourceComponent& TreeResources, const FTreeActorContext& Tree);
} // namespace TreeActionExecutor
