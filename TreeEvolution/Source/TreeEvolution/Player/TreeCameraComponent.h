// First-person camera rig for a tree that cannot walk. Look input only rotates; the pivot is
// fixed above the crown (Eye) or above and behind the sapling (Canopy). All smoothing uses
// real time, so the camera stays responsive while the world is slowed.
#pragma once

#include "Components/ActorComponent.h"
#include "CoreMinimal.h"
#include "Data/TreeTuningTypes.h"

#include "TreeCameraComponent.generated.h"

class UCameraComponent;

UCLASS(ClassGroup = (Tree), meta = (BlueprintSpawnableComponent))
class TREEEVOLUTION_API UTreeCameraComponent : public UActorComponent
{
	GENERATED_BODY()

public:
	UTreeCameraComponent();

	// CrownTopLocal = sapling crown in actor space (the eye pivot sits just above it).
	void Setup(UCameraComponent* InCamera, const FTreeCameraTuning& InTuning, const FVector& InCrownTopLocal);

	// Drag delta in viewport pixels (already classified as a look drag).
	void AddLookDrag(const FVector2D& DeltaPixels, float ViewportHeight);

	void SetSensitivity(float Value);
	float GetSensitivity() const { return Sensitivity; }
	void SetInvertY(bool bInvert) { bInvertY = bInvert; }
	bool GetInvertY() const { return bInvertY; }

	void SetMode(ETreeCameraMode NewMode);
	ETreeCameraMode GetMode() const { return Mode; }
	void ToggleMode();

	// Steers the view so WorldPoint lands at the configured focus screen position. Cleared by any
	// look drag (the player stays in control) or by ClearFocus.
	void FocusOn(const FVector& WorldPoint);
	// Follows a moving target without re-enabling focus the player has looked away from.
	void UpdateFocusPoint(const FVector& WorldPoint) { FocusPoint = WorldPoint; }
	bool HasFocus() const { return bHasFocus; }
	void ClearFocus();

	FVector GetViewLocation() const;
	FRotator GetViewRotation() const;

	virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction) override;

private:
	void ClampTargetPitch();
	void ComputePose(ETreeCameraMode ForMode, float YawDeg, float PitchDeg, FVector& OutLocation, float& OutFov) const;
	void UpdateFocusTarget();

	UPROPERTY()
	TObjectPtr<UCameraComponent> Camera;

	FTreeCameraTuning Tuning;
	FVector CrownTopLocal = FVector(0.0, 0.0, 140.0);
	ETreeCameraMode Mode = ETreeCameraMode::Eye;

	float TargetYaw = 0.0f;
	float TargetPitch = 0.0f;
	float CurrentYaw = 0.0f;
	float CurrentPitch = 0.0f;
	float Sensitivity = -1.0f; // <= 0 until set (saved settings or tuning default)
	bool bInvertY = false;

	// Blend between Eye (0) and Canopy (1) so mode switches glide instead of cutting.
	float ModeBlend = 0.0f;

	bool bHasFocus = false;
	FVector FocusPoint = FVector::ZeroVector;
};
