// Settings overlay: look sensitivity (slider with numeric value) and invert-Y. Opening it slows
// the world further (through the time-scale manager); tapping outside or Close dismisses it.
#pragma once

#include "CoreMinimal.h"
#include "UI/TreeTouchBlocker.h"

#include "SettingsPanelWidget.generated.h"

class UCheckBox;
class USlider;
class UTextBlock;

DECLARE_MULTICAST_DELEGATE(FOnTreeSettingsClosed);

UCLASS()
class TREEEVOLUTION_API USettingsPanelWidget : public UTreeTouchBlocker
{
	GENERATED_BODY()

public:
	// Reads current values from the owning player controller.
	void Open();

	FOnTreeSettingsClosed OnClosed;

protected:
	virtual UWidget* BuildContent() override;

private:
	UFUNCTION()
	void HandleSensitivityChanged(float Value);

	UFUNCTION()
	void HandleInvertChanged(bool bIsChecked);

	UFUNCTION()
	void HandleCloseClicked();

	void UpdateValueText(float Value);

	UPROPERTY()
	TObjectPtr<USlider> Sensitivity;

	UPROPERTY()
	TObjectPtr<UTextBlock> SensitivityValue;

	UPROPERTY()
	TObjectPtr<UCheckBox> InvertY;
};
