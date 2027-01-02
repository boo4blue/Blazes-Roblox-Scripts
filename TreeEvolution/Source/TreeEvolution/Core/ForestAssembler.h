// Merges decorative instances into a few large chunk meshes (few draw calls, coarse culling).
#pragma once

#include "ForestLayout.h"

#include <vector>

namespace TreeCore
{
struct DecorChunk
{
	Vec3 Origin;            // chunk actor location; mesh positions are relative to it
	MeshData Surface;
	MeshData Foliage;
	float CullDistance = 0.0f; // 0 = never culled (forest wall)
};

struct AssemblerParams
{
	float SmallChunkSize = 1000.0f;     // grid cell size for grass / flowers / pebbles / ferns
	float SmallCullDistance = 4000.0f;
	int TreeSectors = 12;               // forest wall split into angular sectors
	int VariantsPerKind = 6;            // mesh variants generated per decor kind, then instanced
	float TreeLowDetailDistance = 2600.0f; // trees farther than this use the low-detail variant
};

std::vector<DecorChunk> BuildDecorChunks(const ForestLayout& Layout, const AssemblerParams& Params);
} // namespace TreeCore
