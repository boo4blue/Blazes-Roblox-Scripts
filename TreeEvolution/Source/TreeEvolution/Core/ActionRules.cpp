#include "ActionRules.h"

namespace TreeCore
{
ActionRuleResult EvaluateActionRule(const ActionRuleInput& In)
{
	ActionRuleResult Result;
	if (!In.bListedOnObject)
	{
		Result.Reason = ActionBlockReason::NotListed;
		return Result;
	}
	if (!In.bHasRequiredAbility)
	{
		// Future unlocks stay visible (greyed) so the player learns what evolution will bring.
		Result.State = ActionState::Locked;
		Result.Reason = ActionBlockReason::MissingAbility;
		return Result;
	}

	ActionBlockReason Block = ActionBlockReason::None;
	if (!In.bTargetValid)
	{
		Block = ActionBlockReason::TargetGone;
	}
	else if (In.bAlreadyDone)
	{
		Block = ActionBlockReason::AlreadyDone;
	}
	else if (In.bRequiresReach && !In.bInReach)
	{
		Block = ActionBlockReason::OutOfReach;
	}
	else if (In.bCollectsResources && In.CollectableAmount <= 0.001f)
	{
		Block = ActionBlockReason::Depleted;
	}
	else if (In.bCollectsResources && In.StorageRoom <= 0.001f)
	{
		Block = ActionBlockReason::StorageFull;
	}
	else if (!In.bCanAffordCost)
	{
		Block = ActionBlockReason::CannotAfford;
	}

	if (Block == ActionBlockReason::None)
	{
		Result.State = ActionState::Available;
		return Result;
	}
	Result.State = In.bHideWhenUnavailable ? ActionState::Hidden : ActionState::Unavailable;
	Result.Reason = Block;
	return Result;
}

const char* ActionBlockReasonText(ActionBlockReason Reason)
{
	switch (Reason)
	{
	case ActionBlockReason::None: return "";
	case ActionBlockReason::NotListed: return "Not possible here";
	case ActionBlockReason::MissingAbility: return "Requires evolution";
	case ActionBlockReason::TargetGone: return "Nothing left";
	case ActionBlockReason::AlreadyDone: return "Already done";
	case ActionBlockReason::OutOfReach: return "Out of root reach";
	case ActionBlockReason::Depleted: return "Depleted";
	case ActionBlockReason::StorageFull: return "Storage full";
	case ActionBlockReason::CannotAfford: return "Not enough energy";
	}
	return "";
}
} // namespace TreeCore
