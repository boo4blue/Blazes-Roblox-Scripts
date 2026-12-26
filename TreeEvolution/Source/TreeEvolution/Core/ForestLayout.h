// Deterministic placement of everything in the starting clearing.
#pragma once

#include "PropTypes.h"
#include "TerrainGenerator.h"

#include <cstdint>
#include <vector>

namespace TreeCore
{
struct LayoutParams
{
	uint32_t Seed = 2026;
	float SaplingKeepOut = 220.0f;   // nothing interactive closer than this to the sapling
	float InnerPropRadius = 1350.0f; // most props are placed inside this radius
	float EdgePropMin = 1750.0f;     // "beyond reach" props (one crystal, one log) go in this band
	float EdgePropMax = 2100.0f;
	float ForestInnerRadius = 1750.0f;
	float ForestOuterRadius = 5200.0f;
	float PondRadius = 320.0f;
	float SpringRadius = 120.0f;

	int Sunpetals = 5;
	int Dewferns = 3;
	int Thornberries = 3;
	int Glowcaps = 4;
	int Puffballs = 3;
	int MossyBoulders = 3;
	int VeinedBoulders = 2;
	int Crystals = 3;
	int FallenLogs = 2;
	int SeedPods = 5;
	int LeyMotes = 3;
	int Hares = 2;
	int Glowmoths = 5;

	int GrassClumps = 2000;
	int TinyFlowerPatches = 140;
	int Pebbles = 90;
	int SmallFerns = 70;
	int BroadleafTrees = 70;
	int ConiferTrees = 55;
};

struct Placement
{
	PropKind Kind = PropKind::Count;
	Vec3 Position;      // world space; Z = ground (water level for ponds, hover height for moths)
	float Yaw = 0.0f;   // radians
	float Radius = 0.0f; // footprint radius
	uint32_t Seed = 0;
};

struct DecorInstance
{
	DecorKind Kind = DecorKind::Count;
	Vec3 Position;
	float Yaw = 0.0f;
	float Scale = 1.0f;
	uint32_t Seed = 0;
};

struct ForestLayout
{
	TerrainParams Terrain; // includes the ponds chosen by the layout
	std::vector<Placement> Props;
	std::vector<DecorInstance> Decor;
};

float PropFootprint(PropKind Kind);

// BaseTerrain supplies everything except the ponds, which the layout adds.
ForestLayout GenerateForestLayout(const LayoutParams& Params, const TerrainParams& BaseTerrain);
} // namespace TreeCore
