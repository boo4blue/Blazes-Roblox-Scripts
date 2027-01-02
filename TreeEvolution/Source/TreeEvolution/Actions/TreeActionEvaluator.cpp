#include "Actions/TreeActionEvaluator.h"

#include "Core/ActionRules.h"
#include "Data/TreeDataSubsystem.h"
#include "Interaction/TreeInteractableComponent.h"
#include "Player/TreeProgressComponent.h"
#include "Resources/TreeResourceComponent.h"

#define LOCTEXT_NAMESPACE "TreeActions"

namespace TreeActionEvaluator
{
TArray<ETreeResource> CollectedResources(const FTreeActionDef& Action, const UTreeInteractableComponent& Target)
{
	TArray<ETreeResource> Result;
	for (int32 R = 0; R < TreeTypes::kResourceCount; ++R)
	{
		const ETreeResource Resource = TreeTypes::ResourceFromIndex(R);
		const bool bListed = Action.Collects.Num() == 0 || Action.Collects.Contains(Resource);
		if (bListed && Target.GetCapacity(Resource) > 0.0f)
		{
			Result.Add(Resource);
		}
	}
	return Result;
}

bool IsInReach(const UTreeDataSubsystem& Data, const UTreeInteractableComponent& Target, const FTreeActorContext& Tree)
{
	return Target.HorizontalDistanceFrom(Tree.TrunkLocation) <= Data.GetTuning().Interaction.RootReach;
}

FText FormatAmounts(const UTreeDataSubsystem& Data, const TArray<FTreeResourceAmount>& Amounts, bool bSigned)
{
	FString Joined;
	for (const FTreeResourceAmount& Entry : Amounts)
	{
		if (Entry.Amount <= 0.0f)
		{
			continue;
		}
		if (!Joined.IsEmpty())
		{
			Joined += TEXT(", ");
		}
		Joined += FString::Printf(TEXT("%s%d %s"), bSigned ? TEXT("+") : TEXT(""), FMath::RoundToInt(Entry.Amount),
			*Data.GetResource(Entry.Resource).DisplayName);
	}
	return FText::FromString(Joined);
}

ETreeActionState EvaluateOne(const UTreeDataSubsystem& Data, const FTreeActionDef& Action, const UTreeInteractableComponent& Target,
	const FTreeActorContext& Tree, FText* OutStatus)
{
	TreeCore::ActionRuleInput In;
	In.bListedOnObject = true;
	In.bHasRequiredAbility = Action.RequiredAbility.IsEmpty() || (Tree.Progress && Tree.Progress->HasAbility(Action.RequiredAbility));
	In.bHideWhenUnavailable = Action.bHideWhenUnavailable;
	In.bTargetValid = Target.IsAvailable();
	In.bRequiresReach = Action.bRequiresReach;
	In.bInReach = IsInReach(Data, Target, Tree);
	In.bCanAffordCost = !Tree.Resources || Tree.Resources->CanAfford(Action.Cost);

	switch (Action.Effect)
	{
	case ETreeActionEffect::Analyze:
		In.bAlreadyDone = Target.IsAnalyzed();
		break;
	case ETreeActionEffect::Protect:
		In.bAlreadyDone = Target.IsProtected();
		break;
	case ETreeActionEffect::Attack:
		In.bTargetValid = In.bTargetValid && Target.GetHealth() > 0.0f;
		break;
	case ETreeActionEffect::Collect:
	{
		In.bCollectsResources = true;
		for (const ETreeResource Resource : CollectedResources(Action, Target))
		{
			In.CollectableAmount += Target.GetAmount(Resource);
			In.StorageRoom += Tree.Resources ? Tree.Resources->GetRoom(Resource) : 0.0f;
		}
		break;
	}
	case ETreeActionEffect::None:
	case ETreeActionEffect::Inspect:
		break;
	}

	const TreeCore::ActionRuleResult Result = TreeCore::EvaluateActionRule(In);
	const ETreeActionState State = TreeTypes::FromCore(Result.State);
	if (OutStatus)
	{
		if (State == ETreeActionState::Locked)
		{
			const FTreeAbilityDef* Ability = Data.FindAbility(Action.RequiredAbility);
			*OutStatus = FText::Format(LOCTEXT("Requires", "Requires {0}"),
				FText::FromString(Ability ? Ability->DisplayName : Action.RequiredAbility));
		}
		else if (Result.Reason == TreeCore::ActionBlockReason::CannotAfford)
		{
			*OutStatus = FText::Format(LOCTEXT("Needs", "Needs {0}"), FormatAmounts(Data, Action.Cost, false));
		}
		else if (State == ETreeActionState::Unavailable)
		{
			*OutStatus = FText::FromString(UTF8_TO_TCHAR(TreeCore::ActionBlockReasonText(Result.Reason)));
		}
		else
		{
			*OutStatus = Action.Cost.Num() > 0 ? FText::Format(LOCTEXT("Costs", "Costs {0}"), FormatAmounts(Data, Action.Cost, false))
											   : FText::GetEmpty();
		}
	}
	return State;
}

TArray<FTreeActionView> EvaluateActions(const UTreeDataSubsystem& Data, const UTreeInteractableComponent& Target, const FTreeActorContext& Tree)
{
	TArray<FTreeActionView> Views;
	const FTreeObjectDef* Object = Target.GetDefinition();
	if (!Object)
	{
		return Views;
	}
	for (const FString& ActionId : Object->Actions)
	{
		const FTreeActionDef* Action = Data.FindAction(ActionId);
		if (!Action)
		{
			continue;
		}
		FTreeActionView View;
		View.State = EvaluateOne(Data, *Action, Target, Tree, &View.StatusText);
		if (View.State == ETreeActionState::Hidden)
		{
			continue;
		}
		View.ActionId = Action->Id;
		View.Label = FText::FromString(Action->DisplayName);
		View.Description = FText::FromString(Action->ShortDescription);
		View.Icon = Action->Icon;
		Views.Add(View);
	}
	return Views;
}
} // namespace TreeActionEvaluator

#undef LOCTEXT_NAMESPACE
