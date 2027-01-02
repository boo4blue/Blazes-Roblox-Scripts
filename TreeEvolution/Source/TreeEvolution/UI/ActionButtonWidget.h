// One finger-sized action cell: icon, name and a short line (what it does + cost, or why it is
// unavailable / locked). Unavailable and locked cells still respond to taps so the player is
// told why (the executor re-checks and reports the reason).
#pragma once

#include "Actions/TreeActionEvaluator.h"
#include "CoreMinimal.h"
#include "UI/TreeNativeWidget.h"

#include "ActionButtonWidget.generated.h"

class UButton;
class UTextBlock;
class UTreeIconWidget;

DECLARE_MULTICAST_DELEGATE_OneParam(FOnTreeActionChosen, const FString& /*ActionId*/);

UCLASS()
class TREEEVOLUTION_API UActionButtonWidget : public UTreeNativeWidget
{
	GENERATED_BODY()

public:
	void SetView(const FTreeActionView& View);

	FOnTreeActionChosen OnChosen;

protected:
	virtual UWidget* BuildContent() override;

private:
	UFUNCTION()
	void HandleClicked();

	UPROPERTY()
	TObjectPtr<UButton> Button;

	UPROPERTY()
	TObjectPtr<UTreeIconWidget> Icon;

	UPROPERTY()
	TObjectPtr<UTextBlock> Label;

	UPROPERTY()
	TObjectPtr<UTextBlock> Detail;

	FString ActionId;
};
