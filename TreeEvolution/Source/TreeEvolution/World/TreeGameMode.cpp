#include "World/TreeGameMode.h"

#include "Engine/World.h"
#include "Player/TreePawn.h"
#include "World/ForestDirector.h"
#include "World/TreePlayerController.h"

ATreeGameMode::ATreeGameMode()
{
	DefaultPawnClass = ATreePawn::StaticClass();
	PlayerControllerClass = ATreePlayerController::StaticClass();
	HUDClass = nullptr;
}

AForestDirector* ATreeGameMode::EnsureForest()
{
	if (!Director)
	{
		FActorSpawnParameters Params;
		Params.Name = TEXT("ForestDirector");
		Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
		Director = GetWorld()->SpawnActor<AForestDirector>(FVector::ZeroVector, FRotator::ZeroRotator, Params);
	}
	if (Director)
	{
		Director->Generate();
	}
	return Director;
}

APawn* ATreeGameMode::SpawnDefaultPawnAtTransform_Implementation(AController* NewPlayer, const FTransform& SpawnTransform)
{
	// The level has no PlayerStart: the sapling always grows at the centre of the clearing.
	const AForestDirector* Forest = EnsureForest();
	const float GroundZ = Forest ? Forest->GroundHeightAt(0.0f, 0.0f) : 0.0f;
	FActorSpawnParameters Params;
	Params.Instigator = GetInstigator();
	Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
	return GetWorld()->SpawnActor<APawn>(GetDefaultPawnClassForController(NewPlayer), FVector(0.0, 0.0, GroundZ), FRotator::ZeroRotator, Params);
}

void ATreeGameMode::StartPlay()
{
	EnsureForest();
	Super::StartPlay();
}
