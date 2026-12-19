// Deterministic value noise + fractal sum, used for organic mesh displacement and terrain.
#pragma once

#include "TreeMath.h"

#include <cstdint>

namespace TreeCore
{
// Smooth value noise in [-1, 1].
float ValueNoise2(float X, float Y, uint32_t Seed);
float ValueNoise3(const Vec3& P, uint32_t Seed);

// Fractal Brownian motion, roughly in [-1, 1].
float Fbm2(float X, float Y, int Octaves, uint32_t Seed);
float Fbm3(const Vec3& P, int Octaves, uint32_t Seed);
} // namespace TreeCore
