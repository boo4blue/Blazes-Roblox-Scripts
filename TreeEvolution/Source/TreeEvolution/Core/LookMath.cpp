#include "LookMath.h"

#include <cmath>

namespace TreeCore
{
Vec2 DragToLookDegrees(const Vec2& DeltaPixels, float ViewportHeight, const LookParams& Params)
{
	if (ViewportHeight <= 1.0f)
	{
		return Vec2(0.0f, 0.0f);
	}
	const float Scale = Params.DegreesPerScreenHeight * Params.Sensitivity / ViewportHeight;
	const float Yaw = DeltaPixels.X * Scale;
	// Screen Y grows downward: moving the finger up (negative Y) looks up (positive pitch).
	const float Pitch = -DeltaPixels.Y * Scale * (Params.bInvertY ? -1.0f : 1.0f);
	return Vec2(Yaw, Pitch);
}

float NormalizeAngleDeg(float Degrees)
{
	float A = std::fmod(Degrees, 360.0f);
	if (A <= -180.0f)
	{
		A += 360.0f;
	}
	else if (A > 180.0f)
	{
		A -= 360.0f;
	}
	return A;
}

float AngleDeltaDeg(float From, float To) { return NormalizeAngleDeg(To - From); }

float SmoothingAlpha(float DeltaSeconds, float TimeConstant)
{
	if (TimeConstant <= 0.0f)
	{
		return 1.0f;
	}
	return 1.0f - std::exp(-Max(DeltaSeconds, 0.0f) / TimeConstant);
}
} // namespace TreeCore
