// Kinds of things the world builder places. Shared by the layout, the mesh generators,
// the native preview tool and the Unreal world director.
#pragma once

#include "MeshData.h"

#include <cstdint>

namespace TreeCore
{
struct TerrainParams;

// Interactive props. Each maps to an object definition id in Content/Data/TreeTuning.json.
enum class PropKind : uint8_t
{
	Sunpetal,
	Dewfern,
	Thornberry,
	Glowcap,
	Puffball,
	MossyBoulder,
	VeinedBoulder,
	Crystal,
	Pond,
	Spring,
	FallenLog,
	SeedPod,
	LeyMote,
	Hare,
	Glowmoth,
	Count
};

// Non-interactive scenery, merged into chunk meshes for cheap rendering.
enum class DecorKind : uint8_t
{
	GrassClump,
	TinyFlowers,
	Pebble,
	SmallFern,
	BroadleafTree,
	ConiferTree,
	Count
};

const char* PropDefinitionId(PropKind Kind);
const char* PropKindName(PropKind Kind);
bool IsCreature(PropKind Kind);

// One mesh per material family. Any of them may be empty.
struct PropMeshSet
{
	MeshData Surface;   // opaque, vertex-coloured (rock, bark, fur...)
	MeshData Foliage;   // two-sided, vertex alpha = wind weight
	MeshData Emissive;  // glowing (crystals, glowcaps, motes)
	MeshData Water;     // translucent water surface
	MeshData WingLeft;  // moth only: hinged at the origin, extends toward -Y
	MeshData WingRight; // moth only: hinged at the origin, extends toward +Y

	// Touch-selection sphere in local space (generous, for fingers).
	Vec3 SelectCenter;
	float SelectRadius = 50.0f;

	void ComputeSelection(float MinRadius);
};

struct PropBuildContext
{
	const TerrainParams* Terrain = nullptr; // needed by Pond / Spring (rim follows the ground)
	Vec3 WorldPosition;                     // actor origin in world space
	float Yaw = 0.0f;                       // actor yaw (radians)
	float Radius = 100.0f;                  // footprint radius (ponds: water radius)
	uint32_t Seed = 1;
};
} // namespace TreeCore
