// Vector icon drawn from TreeCore::GetIconStrokes as anti-aliased Slate lines: no textures,
// crisp at every DPI, tintable per state.
#pragma once

#include "Components/Widget.h"
#include "CoreMinimal.h"
#include "Data/TreeTypes.h"

#include "TreeIconWidget.generated.h"

class STreeIconShape;

UCLASS()
class TREEEVOLUTION_API UTreeIconWidget : public UWidget
{
	GENERATED_BODY()

public:
	void SetIcon(ETreeIcon NewIcon);
	void SetColor(const FLinearColor& NewColor);
	void SetIconSize(float NewSize);
	void SetStrokeWidth(float NewWidth);

	virtual void SynchronizeProperties() override;
	virtual void ReleaseSlateResources(bool bReleaseChildren) override;

protected:
	virtual TSharedRef<SWidget> RebuildWidget() override;

private:
	void PushToShape();

	ETreeIcon Icon = ETreeIcon::None;
	FLinearColor Color = FLinearColor::White;
	float IconSize = 48.0f;
	float StrokeWidth = 3.0f;

	TSharedPtr<STreeIconShape> Shape;
};
