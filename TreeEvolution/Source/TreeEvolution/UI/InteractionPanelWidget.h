// Contextual popup for the selected object: category icon, name, category, description (or
// Inspect / Analyze details), close button and a 2-column grid of the actions that apply.
#pragma once

#include "Actions/TreeActionEvaluator.h"
#include "CoreMinimal.h"
#include "UI/TreeTouchBlocker.h"
#include "UI/ActionButtonWidget.h"

#include "InteractionPanelWidget.generated.h"

class UButton;
class UTextBlock;
class UTreeIconWidget;
class UTreeInteractableComponent;
class UUniformGridPanel;

DECLARE_MULTICAST_DELEGATE(FOnTreePanelClose);

UCLASS()
class TREEEVOLUTION_API UInteractionPanelWidget : public UTreeTouchBlocker
{
	GENERATED_BODY()

public:
	// Re-reads everything (cheap; buttons are pooled, never recreated while visible).
	void Refresh(const UTreeInteractableComponent& Target, const FTreeActorContext& Context, bool bShowDetails);
	int32 GetVisibleActionCount() const { return VisibleActions; }

	FOnTreeActionChosen OnActionChosen;
	FOnTreePanelClose OnCloseRequested;

protected:
	virtual UWidget* BuildContent() override;

private:
	UFUNCTION()
	void HandleCloseClicked();

	void HandleActionChosen(const FString& ActionId);
	FText BuildBodyText(const UTreeInteractableComponent& Target, const FTreeActorContext& Context, bool bShowDetails) const;

	UPROPERTY()
	TObjectPtr<UTreeIconWidget> CategoryIcon;

	UPROPERTY()
	TObjectPtr<UTextBlock> NameText;

	UPROPERTY()
	TObjectPtr<UTextBlock> CategoryText;

	UPROPERTY()
	TObjectPtr<UTextBlock> BodyText;

	UPROPERTY()
	TObjectPtr<UButton> CloseButton;

	UPROPERTY()
	TObjectPtr<UUniformGridPanel> ActionGrid;

	UPROPERTY()
	TArray<TObjectPtr<UActionButtonWidget>> ButtonPool;

	int32 VisibleActions = 0;
};
