// Root HUD: resource panel (top-left), view + settings buttons (top-right), toast (top-centre),
// the floating interaction panel next to the selected object, and the settings overlay.
// Positions come from TreeCore::ComputeHudLayout inside a SafeZone (notches / rounded corners).
#pragma once

#include "CoreMinimal.h"
#include "Data/TreeTypes.h"
#include "UI/TreeNativeWidget.h"

#include "TreeHUDWidget.generated.h"

class ATreePawn;
class UCanvasPanel;
class UCanvasPanelSlot;
class UInteractionPanelWidget;
class UResourcePanelWidget;
class USettingsPanelWidget;
class UToastWidget;
class UTreeInteractableComponent;
class UTreeIconWidget;
class UButton;

UCLASS()
class TREEEVOLUTION_API UTreeHUDWidget : public UTreeNativeWidget
{
	GENERATED_BODY()

protected:
	virtual UWidget* BuildContent() override;
	virtual void NativeTick(const FGeometry& MyGeometry, float InDeltaTime) override;
	virtual void NativeDestruct() override;

private:
	UButton* MakeTopButton(ETreeIcon Icon, UTreeIconWidget*& OutIcon);
	void TryBind();
	void Unbind();
	void UpdateLayout();
	void UpdatePanel(float RealDelta);
	void RefreshPanel();

	void HandleSelectionChanged(UTreeInteractableComponent* NewSelection);
	void HandleSelectionRefresh();
	void HandleMessage(const FText& Message);
	void HandleActionChosen(const FString& ActionId);
	void HandlePanelClose();
	void HandleSettingsClosed();

	UFUNCTION()
	void HandleViewClicked();

	UFUNCTION()
	void HandleSettingsClicked();

	UPROPERTY()
	TObjectPtr<UCanvasPanel> Canvas;

	UPROPERTY()
	TObjectPtr<UResourcePanelWidget> ResourcePanel;

	UPROPERTY()
	TObjectPtr<UWidget> TopButtons;

	UPROPERTY()
	TObjectPtr<UTreeIconWidget> ViewIcon;

	UPROPERTY()
	TObjectPtr<UToastWidget> Toast;

	UPROPERTY()
	TObjectPtr<UInteractionPanelWidget> Panel;

	UPROPERTY()
	TObjectPtr<USettingsPanelWidget> Settings;

	TWeakObjectPtr<ATreePawn> BoundPawn;
	FDelegateHandle SelectionHandle;
	FDelegateHandle RefreshHandle;
	FDelegateHandle MessageHandle;

	bool bPanelOpen = false;
	float PanelOpenAlpha = 0.0f;
	float RefreshAccumulator = 0.0f;
};
