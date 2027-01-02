// Shared look of the fantasy mobile UI: translucent dark-green glass panels with a soft
// luminous outline, warm readable text. All widget colours / fonts / sizes come from here.
#pragma once

#include "CoreMinimal.h"
#include "Fonts/SlateFontInfo.h"
#include "Styling/SlateBrush.h"
#include "Styling/SlateTypes.h"

namespace TreeUIStyle
{
// ---- Colours
const FLinearColor PanelFill(0.025f, 0.06f, 0.045f, 0.68f);
const FLinearColor PanelOutline(0.55f, 0.95f, 0.7f, 0.28f);
const FLinearColor CellFill(0.08f, 0.16f, 0.11f, 0.72f);
const FLinearColor CellPressed(0.18f, 0.34f, 0.22f, 0.85f);
const FLinearColor CellDisabled(0.06f, 0.07f, 0.065f, 0.6f);
const FLinearColor Text(0.95f, 0.97f, 0.9f, 1.0f);
const FLinearColor TextDim(0.68f, 0.76f, 0.7f, 1.0f);
const FLinearColor TextDisabled(0.48f, 0.52f, 0.5f, 1.0f);
const FLinearColor Accent(0.62f, 1.0f, 0.68f, 1.0f);
const FLinearColor Warning(1.0f, 0.78f, 0.45f, 1.0f);
const FLinearColor Locked(0.75f, 0.68f, 0.95f, 1.0f);
const FLinearColor BarTrack(0.0f, 0.0f, 0.0f, 0.45f);
const FLinearColor Dim(0.0f, 0.0f, 0.0f, 0.35f);
const FLinearColor TextShadow(0.0f, 0.0f, 0.0f, 0.6f);

// ---- Metrics (UI units; the viewport is always 1080 units tall)
constexpr float CornerRadius = 22.0f;
constexpr float CellCornerRadius = 16.0f;
constexpr float OutlineWidth = 1.5f;
constexpr int32 FontTitle = 30;
constexpr int32 FontBody = 22;
constexpr int32 FontSmall = 18;
constexpr int32 FontValue = 22;
constexpr int32 FontToast = 24;
constexpr float IconLarge = 64.0f;
constexpr float IconMedium = 52.0f;
constexpr float IconSmall = 40.0f;
constexpr float IconStroke = 3.0f;
constexpr float FadeSeconds = 0.15f;
constexpr float ToastFadeSeconds = 0.4f;
constexpr float PanelRefreshSeconds = 0.25f; // re-evaluate actions while open (costs, regen)
constexpr float PanelOpenScale = 0.94f;       // panel grows from this scale when opening
constexpr float MaxAnchorEdgeOffset = 320.0f; // cap for very close / large selected objects
constexpr float DeltaLabelSeconds = 1.4f;  // "+6" next to a resource
constexpr float ValueCountSpeed = 8.0f;    // displayed numbers chase real values (1/s)
constexpr float BarWidth = 150.0f;
constexpr float BarHeight = 12.0f;

FSlateBrush RoundedBrush(const FLinearColor& Fill, float Radius, const FLinearColor& Outline = FLinearColor::Transparent, float Width = 0.0f);
FSlateBrush PanelBrush();
FButtonStyle CellButtonStyle();
FButtonStyle RoundButtonStyle();
FButtonStyle InvisibleButtonStyle();
FSlateFontInfo Font(int32 Size, bool bBold = false);
} // namespace TreeUIStyle
