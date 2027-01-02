#include "HudLayout.h"

namespace TreeCore
{
HudLayout ComputeHudLayout(const Vec2& ViewportUnits, const SafeInsets& Insets)
{
	using namespace HudMetrics;
	HudLayout L;
	L.Safe = Rect(Insets.Left, Insets.Top, Max(ViewportUnits.X - Insets.Left - Insets.Right, 0.0f),
		Max(ViewportUnits.Y - Insets.Top - Insets.Bottom, 0.0f));

	const float ResourceH = kResourcePanelPadding * 2.0f + kResourceRowHeight * 4.0f;
	L.ResourcePanel = Rect(L.Safe.X + kMargin, L.Safe.Y + kMargin, kResourcePanelWidth, ResourceH);

	const float ButtonsW = kTopButtonSize * 2.0f + kGap;
	L.TopButtons = Rect(L.Safe.Right() - kMargin - ButtonsW, L.Safe.Y + kMargin, ButtonsW, kTopButtonSize);

	const float ToastLeft = L.ResourcePanel.Right() + kGap;
	const float ToastRight = L.TopButtons.X - kGap;
	const float ToastW = Min(kToastMaxWidth, Max(ToastRight - ToastLeft, 0.0f));
	const float ToastCenter = (ToastLeft + ToastRight) * 0.5f;
	L.Toast = Rect(ToastCenter - ToastW * 0.5f, L.Safe.Y + kMargin, ToastW, kToastHeight);

	// The panel stays right of the resource column and below the top band.
	const float PanelTop = L.Safe.Y + kMargin + Max(kTopButtonSize, kToastHeight) + kGap;
	const float PanelLeft = L.ResourcePanel.Right() + kGap;
	L.PanelArea = Rect(PanelLeft, PanelTop, Max(L.Safe.Right() - kMargin - PanelLeft, 0.0f),
		Max(L.Safe.Bottom() - kMargin - PanelTop, 0.0f));
	return L;
}

float InteractionPanelHeight(int ActionCount)
{
	using namespace HudMetrics;
	const int Rows = ActionCount <= 0 ? 0 : (ActionCount + kActionColumns - 1) / kActionColumns;
	const float Grid = Rows > 0 ? static_cast<float>(Rows) * kActionCellHeight + static_cast<float>(Rows - 1) * kActionCellGap : 0.0f;
	return kPanelPadding * 2.0f + kPanelHeaderHeight + kPanelSectionGap + kPanelBodyHeight + kPanelSectionGap + Grid;
}

Rect PlaceFloatingPanel(const Vec2& Anchor, const Vec2& PanelSize, const Rect& Allowed, float Gap)
{
	Rect R(0.0f, 0.0f, PanelSize.X, PanelSize.Y);
	const float RightX = Anchor.X + Gap;
	const float LeftX = Anchor.X - Gap - PanelSize.X;
	if (RightX + PanelSize.X <= Allowed.Right())
	{
		R.X = Max(RightX, Allowed.X);
	}
	else if (LeftX >= Allowed.X)
	{
		R.X = Min(LeftX, Allowed.Right() - PanelSize.X);
	}
	else
	{
		// Neither side fits fully: use the side with more room, then clamp.
		const float RoomRight = Allowed.Right() - Anchor.X;
		const float RoomLeft = Anchor.X - Allowed.X;
		R.X = RoomRight >= RoomLeft ? RightX : LeftX;
	}
	R.Y = Anchor.Y - PanelSize.Y * 0.5f;
	// Clamp (if the panel is larger than the area, pin to the top-left of the area).
	R.X = Max(Allowed.X, Min(R.X, Allowed.Right() - PanelSize.X));
	R.Y = Max(Allowed.Y, Min(R.Y, Allowed.Bottom() - PanelSize.Y));
	return R;
}
} // namespace TreeCore
