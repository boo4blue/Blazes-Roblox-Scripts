// Decides how an action appears in the contextual menu for the current object + game state.
// Engine-independent so it can be unit tested; the Unreal side fills ActionRuleInput.
#pragma once

namespace TreeCore
{
enum class ActionState
{
	Hidden,      // not shown at all
	Locked,      // shown greyed: needs a future ability (evolution)
	Unavailable, // shown greyed with a reason (out of reach, depleted, storage full...)
	Available
};

enum class ActionBlockReason
{
	None,
	NotListed,
	MissingAbility,
	TargetGone,     // harvested / destroyed / dead
	AlreadyDone,    // e.g. already analyzed, already protected
	OutOfReach,
	Depleted,       // the object holds none of what this action collects
	StorageFull,    // the tree has no room for what this action collects
	CannotAfford    // the tree lacks the resource cost
};

struct ActionRuleInput
{
	bool bListedOnObject = true;
	bool bHasRequiredAbility = true;
	bool bHideWhenUnavailable = false; // "(when possible)" actions disappear instead of greying out
	bool bTargetValid = true;
	bool bAlreadyDone = false;
	bool bRequiresReach = false;
	bool bInReach = true;
	bool bCollectsResources = false;   // Absorb / Harvest / Extract
	float CollectableAmount = 0.0f;    // what the object holds of the collected types
	float StorageRoom = 0.0f;          // free tree storage of the collected types
	bool bCanAffordCost = true;
};

struct ActionRuleResult
{
	ActionState State = ActionState::Hidden;
	ActionBlockReason Reason = ActionBlockReason::None;
};

ActionRuleResult EvaluateActionRule(const ActionRuleInput& In);
const char* ActionBlockReasonText(ActionBlockReason Reason);
} // namespace TreeCore
