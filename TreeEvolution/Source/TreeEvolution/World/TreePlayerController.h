// Routes raw touches to the gesture classifier, look drags to the camera rig and taps to the
// selection system; owns the HUD and the persisted player settings.
#pragma once

#include "CoreMinimal.h"
#include "GameFramework/PlayerController.h"
#include "Time/TreeTimeScaleSubsystem.h"

#include "TreePlayerController.generated.h"

class ATreePawn;
class UTreeHUDWidget;
class UTreeTouchInputComponent;
class UTreeUserSettings;

UCLASS()
class TREEEVOLUTION_API ATreePlayerController : public APlayerController
{
	GENERATED_BODY()

public:
	ATreePlayerController();

	ATreePawn* GetTreePawn() const;

	float GetLookSensitivity() const;
	bool GetInvertY() const;
	void SetLookSensitivity(float Value);
	void SetInvertY(bool bInvert);

	// Settings panel open: slows the world further and ignores world touches.
	void SetSettingsOpen(bool bOpen);
	void ToggleCameraMode();

protected:
	virtual void BeginPlay() override;
	virtual void EndPlay(const EEndPlayReason::Type EndPlayReason) override;
	virtual void SetupInputComponent() override;
	virtual void OnPossess(APawn* InPawn) override;

private:
	void OnTouchPressed(ETouchIndex::Type FingerIndex, FVector Location);
	void OnTouchMoved(ETouchIndex::Type FingerIndex, FVector Location);
	void OnTouchReleased(ETouchIndex::Type FingerIndex, FVector Location);
	void OnLookDrag(const FVector2D& DeltaPixels, float ViewportHeight);
	void OnTap(const FVector2D& ScreenPixels);
	void OnAppDeactivated();
	void ApplySettingsToPawn();

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UTreeTouchInputComponent> TouchInput;

	UPROPERTY()
	TObjectPtr<UTreeHUDWidget> HUD;

	UPROPERTY()
	TObjectPtr<UTreeUserSettings> Settings;

	FTreeTimeRequest SettingsSlowRequest;
	FDelegateHandle DeactivateHandle;
	bool bSettingsOpen = false;
};
