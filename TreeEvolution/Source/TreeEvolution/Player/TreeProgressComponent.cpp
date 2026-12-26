#include "Player/TreeProgressComponent.h"

void UTreeProgressComponent::SetUnlockedAbilities(const TArray<FString>& Abilities)
{
	Unlocked = TSet<FString>(Abilities);
}

bool UTreeProgressComponent::HasAbility(const FString& AbilityId) const
{
	return AbilityId.IsEmpty() || Unlocked.Contains(AbilityId);
}

void UTreeProgressComponent::UnlockAbility(const FString& AbilityId)
{
	Unlocked.Add(AbilityId);
}
