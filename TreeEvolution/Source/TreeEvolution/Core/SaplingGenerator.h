// Procedural geometry for the player's sapling (trunk, branches, leaves, roots).
#pragma once

#include "MeshData.h"

#include <cstdint>

namespace TreeCore
{
struct SaplingParams
{
	float Height = 140.0f;          // cm, ground to crown tip
	float TrunkBaseRadius = 4.2f;   // cm
	int BranchCount = 6;
	int RootCount = 7;
	uint32_t Seed = 7;
};

struct SaplingMeshes
{
	MeshData Bark;   // trunk + branches + roots (opaque surface material)
	MeshData Leaves; // two-sided foliage material; colour alpha = wind weight
	Vec3 CrownTop;   // highest point of the trunk (local space)
};

// Local space: trunk base at the origin, ground plane at Z = 0.
SaplingMeshes BuildSapling(const SaplingParams& Params);
} // namespace TreeCore
