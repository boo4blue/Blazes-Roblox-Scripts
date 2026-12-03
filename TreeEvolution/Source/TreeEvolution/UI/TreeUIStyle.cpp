#include "UI/TreeUIStyle.h"

#include "Styling/CoreStyle.h"

namespace TreeUIStyle
{
FSlateBrush RoundedBrush(const FLinearColor& Fill, float Radius, const FLinearColor& Outline, float Width)
{
	FSlateBrush Brush;
	Brush.DrawAs = ESlateBrushDrawType::RoundedBox;
	Brush.TintColor = FSlateColor(Fill);
	Brush.OutlineSettings.CornerRadii = FVector4(Radius, Radius, Radius, Radius);
	Brush.OutlineSettings.RoundingType = ESlateBrushRoundingType::FixedRadius;
	Brush.OutlineSettings.Color = FSlateColor(Outline);
	Brush.OutlineSettings.Width = Width;
	return Brush;
}

FSlateBrush PanelBrush()
{
	return RoundedBrush(PanelFill, CornerRadius, PanelOutline, OutlineWidth);
}

FButtonStyle CellButtonStyle()
{
	FButtonStyle Style;
	Style.SetNormal(RoundedBrush(CellFill, CellCornerRadius, PanelOutline, OutlineWidth));
	Style.SetHovered(RoundedBrush(CellFill * 1.25f, CellCornerRadius, Accent * 0.6f, OutlineWidth));
	Style.SetPressed(RoundedBrush(CellPressed, CellCornerRadius, Accent, OutlineWidth * 1.5f));
	Style.SetDisabled(RoundedBrush(CellDisabled, CellCornerRadius, PanelOutline * 0.5f, OutlineWidth));
	Style.SetNormalPadding(FMargin(0.0f));
	Style.SetPressedPadding(FMargin(0.0f));
	return Style;
}

FButtonStyle RoundButtonStyle()
{
	FButtonStyle Style;
	const float Radius = 999.0f; // clamps to a circle / pill
	Style.SetNormal(RoundedBrush(PanelFill, Radius, PanelOutline, OutlineWidth));
	Style.SetHovered(RoundedBrush(CellFill, Radius, Accent * 0.6f, OutlineWidth));
	Style.SetPressed(RoundedBrush(CellPressed, Radius, Accent, OutlineWidth * 1.5f));
	Style.SetDisabled(RoundedBrush(CellDisabled, Radius, PanelOutline * 0.5f, OutlineWidth));
	Style.SetNormalPadding(FMargin(0.0f));
	Style.SetPressedPadding(FMargin(0.0f));
	return Style;
}

FButtonStyle InvisibleButtonStyle()
{
	FButtonStyle Style;
	FSlateBrush None;
	None.DrawAs = ESlateBrushDrawType::NoDrawType;
	Style.SetNormal(None);
	Style.SetHovered(None);
	Style.SetPressed(None);
	Style.SetDisabled(None);
	return Style;
}

FSlateFontInfo Font(int32 Size, bool bBold)
{
	return FCoreStyle::GetDefaultFontStyle(bBold ? FName(TEXT("Bold")) : FName(TEXT("Regular")), Size);
}
} // namespace TreeUIStyle
