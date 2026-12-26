#include "TimeScaleStack.h"

#include "TreeMath.h"

#include <cmath>
#include <cstddef>

namespace TreeCore
{
TimeScaleStack::Handle TimeScaleStack::Push(float TargetScale, float EaseSeconds)
{
	const Handle Id = NextId++;
	if (NextId == kInvalidHandle)
	{
		NextId = 1;
	}
	Requests.push_back({Id, Clamp(TargetScale, kMinScale, 1.0f), Max(EaseSeconds, 0.0f)});
	return Id;
}

bool TimeScaleStack::Release(Handle H)
{
	for (size_t I = 0; I < Requests.size(); ++I)
	{
		if (Requests[I].Id == H)
		{
			Requests.erase(Requests.begin() + static_cast<std::ptrdiff_t>(I));
			return true;
		}
	}
	return false;
}

void TimeScaleStack::ReleaseAll() { Requests.clear(); }

float TimeScaleStack::GetTarget() const
{
	float Target = 1.0f;
	for (const Request& R : Requests)
	{
		Target = Min(Target, R.Target);
	}
	return Target;
}

void TimeScaleStack::Tick(float RealDeltaSeconds, float RestoreEaseSeconds)
{
	const float Target = GetTarget();
	float Ease = RestoreEaseSeconds;
	if (Target < Current)
	{
		// Slowing down: use the ease of the request that sets the target.
		for (const Request& R : Requests)
		{
			if (R.Target == Target)
			{
				Ease = R.Ease;
				break;
			}
		}
	}
	if (Ease <= 0.0f || RealDeltaSeconds <= 0.0f)
	{
		Current = RealDeltaSeconds <= 0.0f ? Current : Target;
		return;
	}
	const float Alpha = 1.0f - std::exp(-RealDeltaSeconds / Ease);
	Current = Lerp(Current, Target, Alpha);
	if (std::fabs(Current - Target) < 0.002f)
	{
		Current = Target;
	}
}
} // namespace TreeCore
