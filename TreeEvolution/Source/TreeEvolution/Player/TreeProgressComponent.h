// Which evolution abilities the tree has unlocked. Step 1 starts with none, so ability-gated
// actions (Break, Connect Root, Influence) appear Locked in the menu.
#pragma once

#include "Components/ActorComponent.h"
#include "CoreMinimal.h"

#include "TreeProgressComponent.generated.h"

UCLASS(ClassGroup = (Tree), meta = (BlueprintSpawnableComponent))
class TREEEVOLUTION_API UTreeProgressComponent : public UActorComponent
{
	GENERATED_BODY()

public:
	void SetUnlockedAbilities(const TArray<FString>& Abilities);
	bool HasAbility(const FString& AbilityId) const;
	void UnlockAbility(const FString& AbilityId);

private:
	UPROPERTY(VisibleAnywhere)
	TSet<FString> Unlocked;
};
