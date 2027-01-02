// Top-left resource readout: icon, name, bar and exact numbers ("34 / 100") for each resource,
// plus a brief "+6" / "-2" label whenever a value changes.
#pragma once

#include "CoreMinimal.h"
#include "Data/TreeTypes.h"
#include "UI/TreeTouchBlocker.h"

#include "ResourcePanelWidget.generated.h"

class UBorder;
class USizeBox;
class UTextBlock;
class UTreeResourceComponent;

UCLASS()
class TREEEVOLUTION_API UResourcePanelWidget : public UTreeTouchBlocker
{
	GENERATED_BODY()

public:
	void Bind(UTreeResourceComponent* InResources);

protected:
	virtual UWidget* BuildContent() override;
	virtual void NativeTick(const FGeometry& MyGeometry, float InDeltaTime) override;
	virtual void NativeDestruct() override;

private:
	void HandleChanged(ETreeResource Resource, float NewValue, float Delta);

	struct FRow
	{
		USizeBox* BarFill = nullptr;
		UTextBlock* Value = nullptr;
		UTextBlock* DeltaLabel = nullptr;
		float Displayed = 0.0f;
		float DeltaRemaining = 0.0f;
	};
	TArray<FRow> Rows;

	TWeakObjectPtr<UTreeResourceComponent> Resources;
	FDelegateHandle ChangedHandle;
};
