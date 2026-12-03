// Turns raw touches (from the player controller) into look drags and taps using
// TreeCore::GestureClassifier. Touches that land on UI never arrive here: panels consume them
// (see UTreeTouchBlocker), so UI interaction can never rotate the camera.
#pragma once

#include "Components/ActorComponent.h"
#include "CoreMinimal.h"
#include "Core/GestureClassifier.h"
#include "Data/TreeTuningTypes.h"

#include "TreeTouchInputComponent.generated.h"

DECLARE_MULTICAST_DELEGATE_TwoParams(FOnTreeLookDrag, const FVector2D& /*DeltaPixels*/, float /*ViewportHeight*/);
DECLARE_MULTICAST_DELEGATE_OneParam(FOnTreeTap, const FVector2D& /*ScreenPixels*/);

UCLASS(ClassGroup = (Tree), meta = (BlueprintSpawnableComponent))
class TREEEVOLUTION_API UTreeTouchInputComponent : public UActorComponent
{
	GENERATED_BODY()

public:
	void Configure(const FTreeInputTuning& Tuning);

	void HandleTouchBegan(int32 TouchId, const FVector2D& Position);
	void HandleTouchMoved(int32 TouchId, const FVector2D& Position);
	void HandleTouchEnded(int32 TouchId, const FVector2D& Position);
	// App lost focus / a modal opened: forget every finger without producing taps.
	void CancelAllTouches();

	FOnTreeLookDrag OnLookDrag;
	FOnTreeTap OnTap;

private:
	FVector2D GetViewportSize() const;
	void Dispatch(const TreeCore::GestureEvent& Event);

	TreeCore::GestureClassifier Classifier;
};
