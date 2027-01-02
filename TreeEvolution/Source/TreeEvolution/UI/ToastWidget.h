// Short feedback line at the top of the screen ("+6 Water - Dewfern", "Out of root reach").
// Never blocks touches. Fades on real time.
#pragma once

#include "CoreMinimal.h"
#include "UI/TreeNativeWidget.h"

#include "ToastWidget.generated.h"

class UTextBlock;

UCLASS()
class TREEEVOLUTION_API UToastWidget : public UTreeNativeWidget
{
	GENERATED_BODY()

public:
	void Show(const FText& Message, float Seconds);

protected:
	virtual UWidget* BuildContent() override;
	virtual void NativeTick(const FGeometry& MyGeometry, float InDeltaTime) override;

private:
	UPROPERTY()
	TObjectPtr<UTextBlock> Label;

	float Remaining = 0.0f;
};
