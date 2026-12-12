// Central world time-scale arbitration. Any system (selection, future combat, root control...)
// pushes a request; the slowest active request wins. The output eases toward the target using
// REAL (undilated) time so the blend speed never depends on the current slow-motion amount.
#pragma once

#include <cstdint>
#include <vector>

namespace TreeCore
{
class TimeScaleStack
{
public:
	using Handle = uint32_t;
	static constexpr Handle kInvalidHandle = 0;

	// EaseSeconds = time constant used when this request makes time slower.
	Handle Push(float TargetScale, float EaseSeconds);
	bool Release(Handle H);
	void ReleaseAll();

	// Advances the eased value. RealDeltaSeconds must be undilated wall-clock time.
	// RestoreEaseSeconds is used when returning toward normal speed.
	void Tick(float RealDeltaSeconds, float RestoreEaseSeconds);

	float GetCurrent() const { return Current; }
	float GetTarget() const;
	bool HasRequests() const { return !Requests.empty(); }
	size_t RequestCount() const { return Requests.size(); }

	// Never let the world fully stop (keeps physics / animation stable).
	static constexpr float kMinScale = 0.02f;

private:
	struct Request
	{
		Handle Id;
		float Target;
		float Ease;
	};
	std::vector<Request> Requests;
	Handle NextId = 1;
	float Current = 1.0f;
};
} // namespace TreeCore
