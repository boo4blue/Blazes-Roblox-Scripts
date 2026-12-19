#include "Actions/TreeActionExecutor.h"

#include "Data/TreeDataSubsystem.h"
#include "Interaction/TreeInteractableComponent.h"
#include "Resources/TreeResourceComponent.h"

#define LOCTEXT_NAMESPACE "TreeActions"

namespace TreeActionExecutor
{
namespace TreeActionExecutorInternal
{
void ExecuteCollect(const UTreeDataSubsystem& Data, const FTreeActionDef& Action, UTreeInteractableComponent& Target,
	UTreeResourceComponent& TreeResources, FTreeActionOutcome& Out)
{
	float Total = 0.0f;
	for (const ETreeResource Resource : TreeActionEvaluator::CollectedResources(Action, Target))
	{
		const float Held = Target.GetAmount(Resource);
		const float Want = Action.bConsumesTarget ? Held : Target.GetCapacity(Resource) * Action.CollectFraction;
		const float Moved = FMath::Min3(Want, Held, TreeResources.GetRoom(Resource));
		if (Moved <= 0.0f)
		{
			continue;
		}
		Target.Take(Resource, Moved);
		const float Stored = TreeResources.Add(Resource, Moved);
		Total += Stored;
		FTreeResourceAmount Entry;
		Entry.Resource = Resource;
		Entry.Amount = Stored;
		Out.Gained.Add(Entry);
	}
	const FTreeObjectDef* Object = Target.GetDefinition();
	const FText ObjectName = FText::FromString(Object ? Object->DisplayName : FString());
	if (Action.bConsumesTarget)
	{
		Target.Consume();
		Out.bTargetGone = true;
	}
	else
	{
		Target.NotifyCollected(Total);
	}
	Out.Message = FText::Format(LOCTEXT("Collected", "{0} - {1}"), TreeActionEvaluator::FormatAmounts(Data, Out.Gained, true), ObjectName);
}
} // namespace TreeActionExecutorInternal

FTreeActionOutcome Execute(const UTreeDataSubsystem& Data, const FString& ActionId, UTreeInteractableComponent& Target,
	UTreeResourceComponent& TreeResources, const FTreeActorContext& Tree)
{
	FTreeActionOutcome Out;
	const FTreeActionDef* Action = Data.FindAction(ActionId);
	if (!Action)
	{
		return Out;
	}
	FText Status;
	const ETreeActionState State = TreeActionEvaluator::EvaluateOne(Data, *Action, Target, Tree, &Status);
	if (State != ETreeActionState::Available)
	{
		Out.Message = Status;
		return Out;
	}
	if (Action->Effect == ETreeActionEffect::None)
	{
		// Data-only action with no behaviour yet (ability unlocked by a later step): never charge for it.
		Out.Message = LOCTEXT("NoEffect", "Nothing happens yet");
		return Out;
	}
	if (!TreeResources.Spend(Action->Cost))
	{
		Out.Message = Status;
		return Out;
	}
	Out.bSucceeded = true;

	const FTreeObjectDef* Object = Target.GetDefinition();
	const FText ObjectName = FText::FromString(Object ? Object->DisplayName : FString());
	switch (Action->Effect)
	{
	case ETreeActionEffect::Inspect:
		Out.bShowInspectDetails = true;
		break;
	case ETreeActionEffect::Analyze:
		Target.MarkAnalyzed();
		Out.bShowInspectDetails = true;
		Out.Message = FText::Format(LOCTEXT("Analyzed", "Analyzed {0}"), ObjectName);
		break;
	case ETreeActionEffect::Collect:
		TreeActionExecutorInternal::ExecuteCollect(Data, *Action, Target, TreeResources, Out);
		break;
	case ETreeActionEffect::Attack:
		Target.ApplyDamage(Action->Damage);
		Out.Message = Target.GetHealth() > 0.0f ? FText::Format(LOCTEXT("Struck", "Your roots lash the {0} - it flees!"), ObjectName)
												: FText::Format(LOCTEXT("Felled", "The {0} falls still"), ObjectName);
		break;
	case ETreeActionEffect::Protect:
		Target.Protect(Action->ProtectSeconds);
		Out.Message = FText::Format(LOCTEXT("Protected", "{0} shelters under your leaves ({1} s)"), ObjectName,
			FText::AsNumber(FMath::RoundToInt(Action->ProtectSeconds)));
		break;
	case ETreeActionEffect::None:
		break; // handled before spending
	}
	return Out;
}
} // namespace TreeActionExecutor

#undef LOCTEXT_NAMESPACE
