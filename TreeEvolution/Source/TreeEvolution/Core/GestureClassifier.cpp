#include "GestureClassifier.h"

namespace TreeCore
{
void GestureClassifier::TouchBegan(int TouchId, const Vec2& Position, double TimeSeconds, const Vec2& ViewportSize)
{
	if (!ValidId(TouchId))
	{
		return;
	}
	TouchState& T = Touches[TouchId];
	T.bActive = true;
	T.bDragging = false;
	T.bInLookZone = Position.X >= ViewportSize.X * Params.LookZoneStartFraction;
	T.Start = Position;
	T.Last = Position;
	T.StartTime = TimeSeconds;
	T.Slop = Max(4.0f, Params.TapSlopFraction * Min(ViewportSize.X, ViewportSize.Y));
}

GestureEvent GestureClassifier::TouchMoved(int TouchId, const Vec2& Position, double TimeSeconds)
{
	(void)TimeSeconds;
	GestureEvent Event;
	if (!ValidId(TouchId) || !Touches[TouchId].bActive)
	{
		return Event;
	}
	TouchState& T = Touches[TouchId];
	if (!T.bDragging && (Position - T.Start).Length() > T.Slop)
	{
		T.bDragging = true;
		if (T.bInLookZone && LookOwner < 0)
		{
			LookOwner = TouchId;
		}
		// Movement inside the slop is intentionally discarded to avoid a jump when the drag starts.
		T.Last = Position;
	}
	if (T.bDragging && LookOwner == TouchId)
	{
		Event.Type = GestureEvent::EType::LookDelta;
		Event.Delta = Position - T.Last;
		Event.Position = Position;
	}
	T.Last = Position;
	return Event;
}

GestureEvent GestureClassifier::TouchEnded(int TouchId, const Vec2& Position, double TimeSeconds)
{
	GestureEvent Event;
	if (!ValidId(TouchId) || !Touches[TouchId].bActive)
	{
		return Event;
	}
	TouchState& T = Touches[TouchId];
	const bool bWithinSlop = (Position - T.Start).Length() <= T.Slop;
	const bool bQuick = (TimeSeconds - T.StartTime) <= static_cast<double>(Params.TapMaxSeconds);
	if (!T.bDragging && bWithinSlop && bQuick)
	{
		Event.Type = GestureEvent::EType::Tap;
		Event.Position = Position;
	}
	if (LookOwner == TouchId)
	{
		LookOwner = -1;
	}
	T = TouchState();
	return Event;
}

void GestureClassifier::CancelAll()
{
	for (TouchState& T : Touches)
	{
		T = TouchState();
	}
	LookOwner = -1;
}

int GestureClassifier::ActiveTouchCount() const
{
	int Count = 0;
	for (const TouchState& T : Touches)
	{
		Count += T.bActive ? 1 : 0;
	}
	return Count;
}
} // namespace TreeCore
