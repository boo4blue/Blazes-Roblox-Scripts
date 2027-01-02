// Game rules for the clearing: generates the forest before the player spawns and places the
// sapling pawn on the ground at the centre of the clearing.
#pragma once

#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"

#include "TreeGameMode.generated.h"

class AForestDirector;

UCLASS()
class TREEEVOLUTION_API ATreeGameMode : public AGameModeBase
{
	GENERATED_BODY()

public:
	ATreeGameMode();

	virtual APawn* SpawnDefaultPawnAtTransform_Implementation(AController* NewPlayer, const FTransform& SpawnTransform) override;
	virtual void StartPlay() override;

	AForestDirector* EnsureForest();

private:
	UPROPERTY()
	TObjectPtr<AForestDirector> Director;
};
