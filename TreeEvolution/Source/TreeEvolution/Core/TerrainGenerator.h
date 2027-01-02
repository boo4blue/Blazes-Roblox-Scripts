// Ground height field + terrain mesh. TerrainHeight() is the single source of truth for
// ground height: layout, creatures and the player spawn all sample it (no runtime traces).
#pragma once

#include "MeshData.h"

#include <cstdint>
#include <vector>

namespace TreeCore
{
struct PondShape
{
	Vec2 Center;
	float Radius = 300.0f; // cm, radius of the water surface
	float Depth = 60.0f;   // cm below the surrounding ground at the centre
};

struct TerrainParams
{
	float HalfExtent = 6000.0f;     // terrain covers [-HalfExtent, HalfExtent]^2
	float CellSize = 100.0f;
	float ClearingRadius = 1500.0f; // flat-ish open area around the sapling
	float EdgeRise = 160.0f;        // the forest floor rises this much beyond the clearing
	float NoiseAmplitude = 30.0f;
	uint32_t Seed = 1;
	std::vector<PondShape> Ponds;
};

float TerrainHeight(const TerrainParams& Params, float X, float Y);
Vec3 TerrainNormal(const TerrainParams& Params, float X, float Y);
// Water surface height for a pond (slightly below the rim).
float PondWaterLevel(const TerrainParams& Params, const PondShape& Pond);

MeshData BuildTerrainMesh(const TerrainParams& Params);
} // namespace TreeCore
