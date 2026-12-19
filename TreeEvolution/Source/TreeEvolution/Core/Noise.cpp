#include "Noise.h"

#include "Random.h"

#include <cmath>

namespace TreeCore
{
namespace NoiseInternal
{
float Hash2(int X, int Y, uint32_t Seed)
{
	const uint32_t H = HashCombine(HashCombine(Seed, static_cast<uint32_t>(X)), static_cast<uint32_t>(Y));
	return static_cast<float>(H & 0xFFFFFFu) / 8388607.5f - 1.0f;
}

float Hash3(int X, int Y, int Z, uint32_t Seed)
{
	const uint32_t H = HashCombine(HashCombine(HashCombine(Seed, static_cast<uint32_t>(X)), static_cast<uint32_t>(Y)),
		static_cast<uint32_t>(Z));
	return static_cast<float>(H & 0xFFFFFFu) / 8388607.5f - 1.0f;
}

float Fade(float T) { return T * T * T * (T * (T * 6.0f - 15.0f) + 10.0f); }
} // namespace NoiseInternal

float ValueNoise2(float X, float Y, uint32_t Seed)
{
	const float FX = std::floor(X);
	const float FY = std::floor(Y);
	const int IX = static_cast<int>(FX);
	const int IY = static_cast<int>(FY);
	const float TX = NoiseInternal::Fade(X - FX);
	const float TY = NoiseInternal::Fade(Y - FY);
	const float A = Lerp(NoiseInternal::Hash2(IX, IY, Seed), NoiseInternal::Hash2(IX + 1, IY, Seed), TX);
	const float B = Lerp(NoiseInternal::Hash2(IX, IY + 1, Seed), NoiseInternal::Hash2(IX + 1, IY + 1, Seed), TX);
	return Lerp(A, B, TY);
}

float ValueNoise3(const Vec3& P, uint32_t Seed)
{
	const float FX = std::floor(P.X);
	const float FY = std::floor(P.Y);
	const float FZ = std::floor(P.Z);
	const int IX = static_cast<int>(FX);
	const int IY = static_cast<int>(FY);
	const int IZ = static_cast<int>(FZ);
	const float TX = NoiseInternal::Fade(P.X - FX);
	const float TY = NoiseInternal::Fade(P.Y - FY);
	const float TZ = NoiseInternal::Fade(P.Z - FZ);

	const float C000 = NoiseInternal::Hash3(IX, IY, IZ, Seed);
	const float C100 = NoiseInternal::Hash3(IX + 1, IY, IZ, Seed);
	const float C010 = NoiseInternal::Hash3(IX, IY + 1, IZ, Seed);
	const float C110 = NoiseInternal::Hash3(IX + 1, IY + 1, IZ, Seed);
	const float C001 = NoiseInternal::Hash3(IX, IY, IZ + 1, Seed);
	const float C101 = NoiseInternal::Hash3(IX + 1, IY, IZ + 1, Seed);
	const float C011 = NoiseInternal::Hash3(IX, IY + 1, IZ + 1, Seed);
	const float C111 = NoiseInternal::Hash3(IX + 1, IY + 1, IZ + 1, Seed);

	const float X00 = Lerp(C000, C100, TX);
	const float X10 = Lerp(C010, C110, TX);
	const float X01 = Lerp(C001, C101, TX);
	const float X11 = Lerp(C011, C111, TX);
	return Lerp(Lerp(X00, X10, TY), Lerp(X01, X11, TY), TZ);
}

float Fbm2(float X, float Y, int Octaves, uint32_t Seed)
{
	float Sum = 0.0f;
	float Amp = 0.5f;
	float Freq = 1.0f;
	float Norm = 0.0f;
	for (int I = 0; I < Octaves; ++I)
	{
		Sum += ValueNoise2(X * Freq, Y * Freq, HashCombine(Seed, static_cast<uint32_t>(I))) * Amp;
		Norm += Amp;
		Amp *= 0.5f;
		Freq *= 2.03f;
	}
	return Norm > 0.0f ? Sum / Norm : 0.0f;
}

float Fbm3(const Vec3& P, int Octaves, uint32_t Seed)
{
	float Sum = 0.0f;
	float Amp = 0.5f;
	float Freq = 1.0f;
	float Norm = 0.0f;
	for (int I = 0; I < Octaves; ++I)
	{
		Sum += ValueNoise3(P * Freq, HashCombine(Seed, static_cast<uint32_t>(I))) * Amp;
		Norm += Amp;
		Amp *= 0.5f;
		Freq *= 2.03f;
	}
	return Norm > 0.0f ? Sum / Norm : 0.0f;
}
} // namespace TreeCore
