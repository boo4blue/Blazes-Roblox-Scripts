// Mobile HUD geometry in UI units. The UI uses a "shortest side = 1080 units" DPI rule, so on any
// landscape phone or tablet the viewport is 1080 units tall and only the width changes with the
// aspect ratio. Widgets read their sizes from here so the layout can be unit tested.
#pragma once

#include "TreeMath.h"

namespace TreeCore
{
struct Rect
{
	float X = 0.0f;
	float Y = 0.0f;
	float W = 0.0f;
	float H = 0.0f;

	Rect() = default;
	Rect(float InX, float InY, float InW, float InH) : X(InX), Y(InY), W(InW), H(InH) {}
	float Right() const { return X + W; }
	float Bottom() const { return Y + H; }
	bool Intersects(const Rect& O) const
	{
		return X < O.Right() && O.X < Right() && Y < O.Bottom() && O.Y < Bottom();
	}
	bool Contains(const Rect& O, float Epsilon = 0.01f) const
	{
		return O.X >= X - Epsilon && O.Y >= Y - Epsilon && O.Right() <= Right() + Epsilon && O.Bottom() <= Bottom() + Epsilon;
	}
};

struct SafeInsets
{
	float Left = 0.0f;
	float Top = 0.0f;
	float Right = 0.0f;
	float Bottom = 0.0f;
};

namespace HudMetrics
{
constexpr float kMargin = 28.0f;
constexpr float kGap = 16.0f;

constexpr float kResourcePanelWidth = 400.0f;
constexpr float kResourceRowHeight = 66.0f;
constexpr float kResourcePanelPadding = 18.0f;

constexpr float kTopButtonSize = 116.0f; // ~39 dp physical on a phone; hit area padded to 128
constexpr float kToastHeight = 92.0f;
constexpr float kToastMaxWidth = 760.0f;

constexpr float kPanelWidth = 860.0f;
constexpr float kPanelPadding = 28.0f;
constexpr float kPanelHeaderHeight = 112.0f;
constexpr float kPanelBodyHeight = 104.0f; // description / inspect details (up to 3 lines)
constexpr float kPanelSectionGap = 14.0f;
constexpr float kActionCellHeight = 132.0f; // >= 44 dp on a phone
constexpr float kActionCellGap = 12.0f;
constexpr int kActionColumns = 2;
constexpr float kPanelAnchorGap = 48.0f;    // distance between the object and the panel
constexpr float kCloseButtonSize = 104.0f;  // sits inside the panel header
static_assert(kCloseButtonSize <= kPanelHeaderHeight, "close button must fit in the header");
} // namespace HudMetrics

struct HudLayout
{
	Rect Safe;          // viewport minus safe insets
	Rect ResourcePanel; // top-left
	Rect TopButtons;    // top-right (view toggle + settings)
	Rect Toast;         // top-centre between the two
	Rect PanelArea;     // where the floating interaction panel may go
};

HudLayout ComputeHudLayout(const Vec2& ViewportUnits, const SafeInsets& Insets);
float InteractionPanelHeight(int ActionCount);
// Prefers the right side of the anchor, then the left, then clamps inside Allowed.
Rect PlaceFloatingPanel(const Vec2& Anchor, const Vec2& PanelSize, const Rect& Allowed, float Gap);
} // namespace TreeCore
