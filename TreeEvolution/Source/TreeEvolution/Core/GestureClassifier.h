// Classifies raw touches into "tap" (select) and "look drag" (camera) gestures.
//
// Rules:
// - A touch that ends within TapMaxSeconds and never moved more than the tap slop is a tap.
// - A touch that moves past the slop becomes a drag. Only the first drag that STARTED inside the
//   look zone (right part of the screen) rotates the camera; other drags are ignored (reserved for
//   future root / branch control on the left side).
// - Positions are in viewport pixels; the slop scales with screen size so it feels the same on
//   every device.
#pragma once

#include "TreeMath.h"

namespace TreeCore
{
struct GestureParams
{
	float TapSlopFraction = 0.018f; // of min(viewport width, height)
	float TapMaxSeconds = 0.35f;
	float LookZoneStartFraction = 0.35f; // drags starting at x >= this fraction of width rotate the camera
};

struct GestureEvent
{
	enum class EType
	{
		None,
		LookDelta, // Delta = pixels moved since the previous event
		Tap        // Position = where the finger lifted
	};
	EType Type = EType::None;
	Vec2 Delta;
	Vec2 Position;
};

class GestureClassifier
{
public:
	static constexpr int kMaxTouches = 10;

	void SetParams(const GestureParams& InParams) { Params = InParams; }
	const GestureParams& GetParams() const { return Params; }

	void TouchBegan(int TouchId, const Vec2& Position, double TimeSeconds, const Vec2& ViewportSize);
	GestureEvent TouchMoved(int TouchId, const Vec2& Position, double TimeSeconds);
	GestureEvent TouchEnded(int TouchId, const Vec2& Position, double TimeSeconds);
	// Drops every tracked touch (e.g. app lost focus). Never produces a tap.
	void CancelAll();

	bool IsLookActive() const { return LookOwner >= 0; }
	int ActiveTouchCount() const;

private:
	struct TouchState
	{
		bool bActive = false;
		bool bDragging = false;
		bool bInLookZone = false;
		Vec2 Start;
		Vec2 Last;
		double StartTime = 0.0;
		float Slop = 10.0f;
	};

	bool ValidId(int TouchId) const { return TouchId >= 0 && TouchId < kMaxTouches; }

	GestureParams Params;
	TouchState Touches[kMaxTouches];
	int LookOwner = -1;
};
} // namespace TreeCore
