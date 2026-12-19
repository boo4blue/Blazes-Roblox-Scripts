#include "UI/TreeIconWidget.h"

#include "Core/IconShapes.h"
#include "Rendering/DrawElements.h"
#include "Widgets/SLeafWidget.h"

// Slate leaf that paints the polylines of one icon, scaled into its allotted square.
class STreeIconShape : public SLeafWidget
{
public:
	SLATE_BEGIN_ARGS(STreeIconShape) {}
	SLATE_END_ARGS()

	void Construct(const FArguments& InArgs) {}

	void SetData(ETreeIcon InIcon, const FLinearColor& InColor, float InSize, float InStroke)
	{
		if (InIcon != Icon)
		{
			Icon = InIcon;
			Strokes = TreeCore::GetIconStrokes(TreeTypes::ToCore(InIcon));
		}
		Color = InColor;
		Size = InSize;
		Stroke = InStroke;
		Invalidate(EInvalidateWidgetReason::Layout);
	}

	virtual FVector2D ComputeDesiredSize(float) const override { return FVector2D(Size, Size); }

	virtual int32 OnPaint(const FPaintArgs& Args, const FGeometry& AllottedGeometry, const FSlateRect& MyCullingRect,
		FSlateWindowElementList& OutDrawElements, int32 LayerId, const FWidgetStyle& InWidgetStyle, bool bParentEnabled) const override
	{
		const FVector2D Local = AllottedGeometry.GetLocalSize();
		const double Side = FMath::Min(Local.X, Local.Y);
		const FVector2D Offset((Local.X - Side) * 0.5, (Local.Y - Side) * 0.5);
		const FLinearColor Tint = Color * InWidgetStyle.GetColorAndOpacityTint();
		for (const TreeCore::IconStroke& S : Strokes)
		{
			TArray<FVector2D> Points;
			Points.Reserve(static_cast<int32>(S.Points.size()) + 1);
			for (const TreeCore::Vec2& P : S.Points)
			{
				Points.Add(Offset + FVector2D(P.X, P.Y) * Side);
			}
			if (S.bClosed && Points.Num() > 2)
			{
				Points.Add(Points[0]);
			}
			if (Points.Num() >= 2)
			{
				FSlateDrawElement::MakeLines(OutDrawElements, LayerId, AllottedGeometry.ToPaintGeometry(), Points, ESlateDrawEffect::None, Tint,
					true, Stroke);
			}
		}
		return LayerId;
	}

private:
	ETreeIcon Icon = ETreeIcon::Count;
	std::vector<TreeCore::IconStroke> Strokes;
	FLinearColor Color = FLinearColor::White;
	float Size = 48.0f;
	float Stroke = 3.0f;
};

TSharedRef<SWidget> UTreeIconWidget::RebuildWidget()
{
	Shape = SNew(STreeIconShape);
	return Shape.ToSharedRef();
}

void UTreeIconWidget::SynchronizeProperties()
{
	Super::SynchronizeProperties();
	PushToShape();
}

void UTreeIconWidget::PushToShape()
{
	if (Shape.IsValid())
	{
		Shape->SetData(Icon, Color, IconSize, StrokeWidth);
	}
}

void UTreeIconWidget::ReleaseSlateResources(bool bReleaseChildren)
{
	Super::ReleaseSlateResources(bReleaseChildren);
	Shape.Reset();
}

void UTreeIconWidget::SetIcon(ETreeIcon NewIcon)
{
	Icon = NewIcon;
	PushToShape();
}

void UTreeIconWidget::SetColor(const FLinearColor& NewColor)
{
	Color = NewColor;
	PushToShape();
}

void UTreeIconWidget::SetIconSize(float NewSize)
{
	IconSize = NewSize;
	PushToShape();
}

void UTreeIconWidget::SetStrokeWidth(float NewWidth)
{
	StrokeWidth = NewWidth;
	PushToShape();
}
