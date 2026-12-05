// Deterministic random numbers (PCG32). Same seed -> same forest on every platform.
#pragma once

#include "TreeMath.h"

#include <cstdint>

namespace TreeCore
{
class Rng
{
public:
	explicit Rng(uint64_t Seed, uint64_t Stream = 0x5851F42D4C957F2DULL)
	{
		State = 0;
		Inc = (Stream << 1u) | 1u;
		NextU32();
		State += Seed;
		NextU32();
	}

	uint32_t NextU32()
	{
		const uint64_t Old = State;
		State = Old * 6364136223846793005ULL + Inc;
		const uint32_t XorShifted = static_cast<uint32_t>(((Old >> 18u) ^ Old) >> 27u);
		const uint32_t Rot = static_cast<uint32_t>(Old >> 59u);
		return (XorShifted >> Rot) | (XorShifted << ((0u - Rot) & 31u));
	}

	// [0, 1)
	float Next01() { return static_cast<float>(NextU32() >> 8) * (1.0f / 16777216.0f); }
	float Range(float Lo, float Hi) { return Lo + (Hi - Lo) * Next01(); }
	// Integer in [Lo, Hi] inclusive.
	int RangeInt(int Lo, int Hi)
	{
		const uint32_t Span = static_cast<uint32_t>(Hi - Lo + 1);
		return Lo + static_cast<int>(NextU32() % Span);
	}
	bool Chance(float P) { return Next01() < P; }
	float Signed() { return Range(-1.0f, 1.0f); }

	Vec3 InUnitSphere()
	{
		for (int Attempt = 0; Attempt < 16; ++Attempt)
		{
			const Vec3 P(Signed(), Signed(), Signed());
			if (P.LengthSquared() <= 1.0f)
			{
				return P;
			}
		}
		return Vec3(0.0f, 0.0f, 0.0f);
	}

private:
	uint64_t State;
	uint64_t Inc;
};

// Stable hash for deriving sub-seeds from a parent seed + tag.
inline uint32_t HashCombine(uint32_t Seed, uint32_t Value)
{
	uint32_t H = Seed ^ (Value + 0x9E3779B9u + (Seed << 6) + (Seed >> 2));
	H ^= H >> 16;
	H *= 0x7FEB352Du;
	H ^= H >> 15;
	H *= 0x846CA68Bu;
	H ^= H >> 16;
	return H;
}
} // namespace TreeCore
