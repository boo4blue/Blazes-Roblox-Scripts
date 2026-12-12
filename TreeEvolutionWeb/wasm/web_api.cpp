// C API over the engine-independent TreeCore (TreeEvolution/Source/TreeEvolution/Core) for the
// browser build. Only content generation crosses this boundary (terrain, layout, decor chunks,
// props, creatures, sapling, icon strokes); runtime gameplay rules live in TypeScript.
//
// Results are left in static buffers and read by JS straight from WebAssembly memory:
//   - "mesh slots" 0..5 (Surface, Foliage, Emissive, Water, WingLeft, WingRight)
//   - the float scratch buffer (te_scratch) for small structs
// All coordinates are Unreal space (X forward, Y right, Z up, centimetres); src/wasm/coreBridge.ts
// converts to three.js space.
#include "ForestAssembler.h"
#include "ForestLayout.h"
#include "IconShapes.h"
#include "PropGenerators.h"
#include "SaplingGenerator.h"
#include "TerrainGenerator.h"

#include <cstdint>
#include <vector>

#define TE_EXPORT(name) extern "C" __attribute__((export_name(#name)))

using namespace TreeCore;

namespace
{
constexpr int kSlotCount = 6;
constexpr int kScratchFloats = 64;

MeshData GSlots[kSlotCount];
// Interleaved per vertex: px py pz nx ny nz r g b a (10 floats).
std::vector<float> GVertexData[kSlotCount];
float GScratch[kScratchFloats];

LayoutParams GLayoutParams;
TerrainParams GBaseTerrain;
ForestLayout GLayout;
bool GHasLayout = false;
std::vector<DecorChunk> GChunks;
std::vector<IconStroke> GIcon;

void SetSlot(int Slot, MeshData&& Mesh)
{
	GSlots[Slot] = static_cast<MeshData&&>(Mesh);
	const MeshData& M = GSlots[Slot];
	std::vector<float>& V = GVertexData[Slot];
	V.resize(M.Positions.size() * 10);
	for (size_t I = 0; I < M.Positions.size(); ++I)
	{
		float* D = &V[I * 10];
		D[0] = M.Positions[I].X;
		D[1] = M.Positions[I].Y;
		D[2] = M.Positions[I].Z;
		D[3] = M.Normals[I].X;
		D[4] = M.Normals[I].Y;
		D[5] = M.Normals[I].Z;
		D[6] = M.Colors[I].R;
		D[7] = M.Colors[I].G;
		D[8] = M.Colors[I].B;
		D[9] = M.Colors[I].A;
	}
}

void ClearSlots()
{
	for (int I = 0; I < kSlotCount; ++I)
	{
		SetSlot(I, MeshData());
	}
}

void SetSlots(PropMeshSet&& Set)
{
	SetSlot(0, static_cast<MeshData&&>(Set.Surface));
	SetSlot(1, static_cast<MeshData&&>(Set.Foliage));
	SetSlot(2, static_cast<MeshData&&>(Set.Emissive));
	SetSlot(3, static_cast<MeshData&&>(Set.Water));
	SetSlot(4, static_cast<MeshData&&>(Set.WingLeft));
	SetSlot(5, static_cast<MeshData&&>(Set.WingRight));
	GScratch[0] = Set.SelectCenter.X;
	GScratch[1] = Set.SelectCenter.Y;
	GScratch[2] = Set.SelectCenter.Z;
	GScratch[3] = Set.SelectRadius;
}

bool ValidSlot(int Slot) { return Slot >= 0 && Slot < kSlotCount; }
} // namespace

TE_EXPORT(te_scratch) float* Scratch() { return GScratch; }

// ---- Mesh slots
TE_EXPORT(te_slot_vertex_count) int SlotVertexCount(int Slot) { return ValidSlot(Slot) ? static_cast<int>(GSlots[Slot].Positions.size()) : 0; }
TE_EXPORT(te_slot_index_count) int SlotIndexCount(int Slot) { return ValidSlot(Slot) ? static_cast<int>(GSlots[Slot].Indices.size()) : 0; }
TE_EXPORT(te_slot_vertices) const float* SlotVertices(int Slot) { return ValidSlot(Slot) ? GVertexData[Slot].data() : nullptr; }
TE_EXPORT(te_slot_indices) const uint32_t* SlotIndices(int Slot) { return ValidSlot(Slot) ? GSlots[Slot].Indices.data() : nullptr; }

// ---- Layout. Parameters are set by key (see LAYOUT_KEYS in coreBridge.ts), then generated.
TE_EXPORT(te_layout_set) void LayoutSet(int Key, float Value)
{
	LayoutParams& P = GLayoutParams;
	TerrainParams& T = GBaseTerrain;
	const int IntValue = static_cast<int>(Value);
	switch (Key)
	{
	case 0: P.Seed = static_cast<uint32_t>(IntValue); T.Seed = static_cast<uint32_t>(IntValue); break;
	case 1: T.HalfExtent = Value; break;
	case 2: T.CellSize = Value; break;
	case 3: T.ClearingRadius = Value; break;
	case 4: T.EdgeRise = Value; break;
	case 5: T.NoiseAmplitude = Value; break;
	case 6: P.SaplingKeepOut = Value; break;
	case 7: P.InnerPropRadius = Value; break;
	case 8: P.EdgePropMin = Value; break;
	case 9: P.EdgePropMax = Value; break;
	case 10: P.ForestInnerRadius = Value; break;
	case 11: P.ForestOuterRadius = Value; break;
	case 12: P.PondRadius = Value; break;
	case 13: P.SpringRadius = Value; break;
	case 14: P.Sunpetals = IntValue; break;
	case 15: P.Dewferns = IntValue; break;
	case 16: P.Thornberries = IntValue; break;
	case 17: P.Glowcaps = IntValue; break;
	case 18: P.Puffballs = IntValue; break;
	case 19: P.MossyBoulders = IntValue; break;
	case 20: P.VeinedBoulders = IntValue; break;
	case 21: P.Crystals = IntValue; break;
	case 22: P.FallenLogs = IntValue; break;
	case 23: P.SeedPods = IntValue; break;
	case 24: P.LeyMotes = IntValue; break;
	case 25: P.Hares = IntValue; break;
	case 26: P.Glowmoths = IntValue; break;
	case 27: P.GrassClumps = IntValue; break;
	case 28: P.TinyFlowerPatches = IntValue; break;
	case 29: P.Pebbles = IntValue; break;
	case 30: P.SmallFerns = IntValue; break;
	case 31: P.BroadleafTrees = IntValue; break;
	case 32: P.ConiferTrees = IntValue; break;
	default: break;
	}
}

TE_EXPORT(te_layout_generate) int LayoutGenerate()
{
	GLayout = GenerateForestLayout(GLayoutParams, GBaseTerrain);
	GHasLayout = true;
	return static_cast<int>(GLayout.Props.size());
}

// Writes kind, x, y, z, yaw, radius into the scratch buffer; returns the placement seed.
TE_EXPORT(te_layout_prop) uint32_t LayoutProp(int Index)
{
	if (!GHasLayout || Index < 0 || Index >= static_cast<int>(GLayout.Props.size()))
	{
		return 0;
	}
	const Placement& P = GLayout.Props[static_cast<size_t>(Index)];
	GScratch[0] = static_cast<float>(P.Kind);
	GScratch[1] = P.Position.X;
	GScratch[2] = P.Position.Y;
	GScratch[3] = P.Position.Z;
	GScratch[4] = P.Yaw;
	GScratch[5] = P.Radius;
	return P.Seed;
}

TE_EXPORT(te_layout_decor_count) int LayoutDecorCount() { return GHasLayout ? static_cast<int>(GLayout.Decor.size()) : 0; }
TE_EXPORT(te_layout_pond_count) int LayoutPondCount() { return GHasLayout ? static_cast<int>(GLayout.Terrain.Ponds.size()) : 0; }

// Scratch: centre x, y, water radius.
TE_EXPORT(te_layout_pond) int LayoutPond(int Index)
{
	if (!GHasLayout || Index < 0 || Index >= static_cast<int>(GLayout.Terrain.Ponds.size()))
	{
		return 0;
	}
	const PondShape& P = GLayout.Terrain.Ponds[static_cast<size_t>(Index)];
	GScratch[0] = P.Center.X;
	GScratch[1] = P.Center.Y;
	GScratch[2] = P.Radius;
	return 1;
}

TE_EXPORT(te_terrain_height) float TerrainHeightAt(float X, float Y) { return GHasLayout ? TerrainHeight(GLayout.Terrain, X, Y) : 0.0f; }

TE_EXPORT(te_terrain_build) int TerrainBuild()
{
	ClearSlots();
	if (GHasLayout)
	{
		SetSlot(0, BuildTerrainMesh(GLayout.Terrain));
	}
	return SlotVertexCount(0);
}

// ---- Decor chunks: build all, then select one at a time into slots 0 (surface) / 1 (foliage).
TE_EXPORT(te_chunks_build) int ChunksBuild(float SmallChunkSize, float SmallCullDistance, int TreeSectors, float TreeLowDetailDistance)
{
	if (!GHasLayout)
	{
		return 0;
	}
	AssemblerParams A;
	A.SmallChunkSize = SmallChunkSize;
	A.SmallCullDistance = SmallCullDistance;
	A.TreeSectors = TreeSectors;
	A.TreeLowDetailDistance = TreeLowDetailDistance;
	GChunks = BuildDecorChunks(GLayout, A);
	return static_cast<int>(GChunks.size());
}

// Scratch: origin x y z, cull distance.
TE_EXPORT(te_chunk_select) int ChunkSelect(int Index)
{
	ClearSlots();
	if (Index < 0 || Index >= static_cast<int>(GChunks.size()))
	{
		return 0;
	}
	DecorChunk& C = GChunks[static_cast<size_t>(Index)];
	GScratch[0] = C.Origin.X;
	GScratch[1] = C.Origin.Y;
	GScratch[2] = C.Origin.Z;
	GScratch[3] = C.CullDistance;
	SetSlot(0, static_cast<MeshData&&>(C.Surface));
	SetSlot(1, static_cast<MeshData&&>(C.Foliage));
	return 1;
}

TE_EXPORT(te_chunks_free) void ChunksFree() { GChunks.clear(); GChunks.shrink_to_fit(); }

// ---- Props / creatures for layout placement Index. Scratch: select centre x y z, radius.
TE_EXPORT(te_prop_build) int PropBuild(int Index, float MinSelectRadius)
{
	ClearSlots();
	if (!GHasLayout || Index < 0 || Index >= static_cast<int>(GLayout.Props.size()))
	{
		return 0;
	}
	const Placement& P = GLayout.Props[static_cast<size_t>(Index)];
	PropBuildContext Ctx;
	Ctx.Terrain = &GLayout.Terrain;
	Ctx.WorldPosition = P.Position;
	Ctx.Yaw = P.Yaw;
	Ctx.Radius = P.Radius;
	Ctx.Seed = P.Seed;
	PropMeshSet Set = BuildPropMeshes(P.Kind, Ctx);
	Set.ComputeSelection(MinSelectRadius);
	SetSlots(static_cast<PropMeshSet&&>(Set));
	return 1;
}

// ---- Sapling. Slot 0 = bark, slot 1 = leaves. Scratch: crown top x y z.
TE_EXPORT(te_sapling_build) int SaplingBuild(float Height, float TrunkRadius, int Branches, int Roots, uint32_t Seed)
{
	ClearSlots();
	SaplingParams P;
	P.Height = Height;
	P.TrunkBaseRadius = TrunkRadius;
	P.BranchCount = Branches;
	P.RootCount = Roots;
	P.Seed = Seed;
	SaplingMeshes S = BuildSapling(P);
	SetSlot(0, static_cast<MeshData&&>(S.Bark));
	SetSlot(1, static_cast<MeshData&&>(S.Leaves));
	GScratch[0] = S.CrownTop.X;
	GScratch[1] = S.CrownTop.Y;
	GScratch[2] = S.CrownTop.Z;
	return 1;
}

// ---- Icons: select an icon, then read stroke point counts / points (x, y pairs, 0..1, Y down).
TE_EXPORT(te_icon_select) int IconSelect(int Id)
{
	GIcon = (Id > 0 && Id < static_cast<int>(IconId::Count)) ? GetIconStrokes(static_cast<IconId>(Id)) : std::vector<IconStroke>();
	return static_cast<int>(GIcon.size());
}
TE_EXPORT(te_icon_stroke_points) int IconStrokePoints(int Stroke) { return Stroke >= 0 && Stroke < static_cast<int>(GIcon.size()) ? static_cast<int>(GIcon[static_cast<size_t>(Stroke)].Points.size()) : 0; }
TE_EXPORT(te_icon_stroke_closed) int IconStrokeClosed(int Stroke) { return Stroke >= 0 && Stroke < static_cast<int>(GIcon.size()) && GIcon[static_cast<size_t>(Stroke)].bClosed ? 1 : 0; }
TE_EXPORT(te_icon_stroke_data) const float* IconStrokeData(int Stroke)
{
	// Vec2 is two packed floats, so the point array is already X, Y, X, Y...
	return Stroke >= 0 && Stroke < static_cast<int>(GIcon.size()) ? &GIcon[static_cast<size_t>(Stroke)].Points[0].X : nullptr;
}
