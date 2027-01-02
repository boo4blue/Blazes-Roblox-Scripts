// Camera look helpers: resolution-independent drag -> degrees, pitch limits, smoothing.
#pragma once

#include "TreeMath.h"

namespace TreeCore
{
struct LookParams
{
	float DegreesPerScreenHeight = 110.0f; // dragging one full screen height turns this many degrees
	float Sensitivity = 1.0f;              // player setting multiplier
	bool bInvertY = false;
};

// Swipe right = look right, swipe up = look up (unless inverted). Returns (yawDelta, pitchDelta) in degrees.
Vec2 DragToLookDegrees(const Vec2& DeltaPixels, float ViewportHeight, const LookParams& Params);

// Wraps to (-180, 180].
float NormalizeAngleDeg(float Degrees);
// Shortest signed difference To - From in degrees.
float AngleDeltaDeg(float From, float To);
// Frame-rate independent exponential smoothing factor for a time constant (seconds).
float SmoothingAlpha(float DeltaSeconds, float TimeConstant);
} // namespace TreeCore
