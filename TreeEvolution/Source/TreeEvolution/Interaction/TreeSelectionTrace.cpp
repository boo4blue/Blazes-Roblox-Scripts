#include "Interaction/TreeSelectionTrace.h"

#include "CollisionQueryParams.h"
#include "CollisionShape.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "Interaction/TreeInteractableComponent.h"

namespace TreeSelection
{
namespace TreeSelectionInternal
{
UTreeInteractableComponent* FromHit(const FHitResult& Hit)
{
	const AActor* Actor = Hit.GetActor();
	UTreeInteractableComponent* Interactable = Actor ? Actor->FindComponentByClass<UTreeInteractableComponent>() : nullptr;
	return Interactable && Interactable->IsAvailable() ? Interactable : nullptr;
}
} // namespace TreeSelectionInternal

UTreeInteractableComponent* FindAtScreenPosition(const APlayerController* PC, const FVector2D& ScreenPixels, float MaxDistance,
	float SweepRadius, const AActor* IgnoreActor)
{
	UWorld* World = PC ? PC->GetWorld() : nullptr;
	FVector Origin;
	FVector Direction;
	if (!World || !PC->DeprojectScreenPositionToWorld(static_cast<float>(ScreenPixels.X), static_cast<float>(ScreenPixels.Y), Origin, Direction))
	{
		return nullptr;
	}
	const FVector End = Origin + Direction * MaxDistance;
	FCollisionQueryParams Params(SCENE_QUERY_STAT(TreeSelect), false, IgnoreActor);

	FHitResult Hit;
	if (World->LineTraceSingleByChannel(Hit, Origin, End, InteractChannel, Params))
	{
		if (UTreeInteractableComponent* Found = TreeSelectionInternal::FromHit(Hit))
		{
			return Found;
		}
	}
	if (SweepRadius > 0.0f &&
		World->SweepSingleByChannel(Hit, Origin, End, FQuat::Identity, InteractChannel, FCollisionShape::MakeSphere(SweepRadius), Params))
	{
		return TreeSelectionInternal::FromHit(Hit);
	}
	return nullptr;
}
} // namespace TreeSelection
