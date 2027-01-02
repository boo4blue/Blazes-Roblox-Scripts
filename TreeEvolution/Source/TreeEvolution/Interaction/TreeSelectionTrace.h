// Screen-position -> interactable lookup. Line trace on the "Interact" channel first, then a
// sphere sweep so taps that land just beside a small object still select it.
#pragma once

#include "CoreMinimal.h"
#include "Engine/EngineTypes.h"

class APlayerController;
class UTreeInteractableComponent;

namespace TreeSelection
{
// Must match the "Interact" trace channel declared in Config/DefaultEngine.ini.
constexpr ECollisionChannel InteractChannel = ECC_GameTraceChannel1;

UTreeInteractableComponent* FindAtScreenPosition(const APlayerController* PC, const FVector2D& ScreenPixels, float MaxDistance,
	float SweepRadius, const AActor* IgnoreActor);
} // namespace TreeSelection
