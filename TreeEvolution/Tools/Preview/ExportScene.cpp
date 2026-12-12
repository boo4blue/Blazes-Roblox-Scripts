// Exports the procedurally generated clearing (same code the game uses) to a binary file that
// Tools/Preview/viewer.html renders with three.js. Geometry preview only: lighting, materials and
// post-processing in Unreal will differ.
//
// Format: "TREE" u32 meshCount, then per mesh:
//   u32 nameLen, name bytes, u32 material (0 surface, 1 foliage, 2 emissive, 3 water),
//   u32 vertexCount, u32 indexCount, f32[3*v] positions, f32[3*v] normals, f32[4*v] colors, u32[i] indices
// Positions are converted from Unreal (X fwd, Y right, Z up, cm) to three.js (X, Y up, Z) in metres
// by mapping (x, y, z) -> (x, z, y) / 100. That axis swap is a mirror, which exactly converts
// Unreal's left-handed front-face convention into three.js's right-handed CCW convention.
#include "ForestAssembler.h"
#include "ForestLayout.h"
#include "PropGenerators.h"
#include "SaplingGenerator.h"
#include "TerrainGenerator.h"

#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

using namespace TreeCore;

namespace
{
struct Writer
{
	std::FILE* F = nullptr;
	uint32_t Count = 0;

	void U32(uint32_t V) { std::fwrite(&V, 4, 1, F); }

	void Mesh(const std::string& Name, uint32_t Material, const MeshData& M, const Transform& Xf)
	{
		if (M.IsEmpty())
		{
			return;
		}
		U32(static_cast<uint32_t>(Name.size()));
		std::fwrite(Name.data(), 1, Name.size(), F);
		U32(Material);
		U32(static_cast<uint32_t>(M.VertexCount()));
		U32(static_cast<uint32_t>(M.Indices.size()));
		std::vector<float> Buf;
		Buf.reserve(M.VertexCount() * 4);
		for (const Vec3& P : M.Positions)
		{
			const Vec3 W = Xf.ApplyPoint(P);
			Buf.insert(Buf.end(), {W.X / 100.0f, W.Z / 100.0f, W.Y / 100.0f});
		}
		std::fwrite(Buf.data(), 4, Buf.size(), F);
		Buf.clear();
		for (const Vec3& N : M.Normals)
		{
			const Vec3 W = Xf.ApplyNormal(N);
			Buf.insert(Buf.end(), {W.X, W.Z, W.Y});
		}
		std::fwrite(Buf.data(), 4, Buf.size(), F);
		Buf.clear();
		for (const Color& C : M.Colors)
		{
			Buf.insert(Buf.end(), {C.R, C.G, C.B, C.A});
		}
		std::fwrite(Buf.data(), 4, Buf.size(), F);
		std::fwrite(M.Indices.data(), 4, M.Indices.size(), F);
		++Count;
	}

	void Set(const std::string& Name, const PropMeshSet& S, const Transform& Xf)
	{
		Mesh(Name + "/surface", 0, S.Surface, Xf);
		Mesh(Name + "/foliage", 1, S.Foliage, Xf);
		Mesh(Name + "/emissive", 2, S.Emissive, Xf);
		Mesh(Name + "/water", 3, S.Water, Xf);
		Mesh(Name + "/wingL", 2, S.WingLeft, Xf);
		Mesh(Name + "/wingR", 2, S.WingRight, Xf);
	}
};
} // namespace

int main(int Argc, char** Argv)
{
	if (Argc < 3)
	{
		std::printf("usage: %s <scene.bin> <lineup.bin>\n", Argv[0]);
		return 1;
	}
	const ForestLayout Layout = GenerateForestLayout(LayoutParams(), TerrainParams());

	// ---- Full clearing.
	{
		Writer W;
		W.F = std::fopen(Argv[1], "wb");
		std::fwrite("TREE", 1, 4, W.F);
		W.U32(0); // patched below
		W.Mesh("terrain", 0, BuildTerrainMesh(Layout.Terrain), Transform());
		const SaplingMeshes Sapling = BuildSapling(SaplingParams());
		Transform SapXf;
		SapXf.Translation = Vec3(0, 0, TerrainHeight(Layout.Terrain, 0, 0));
		W.Mesh("sapling/bark", 0, Sapling.Bark, SapXf);
		W.Mesh("sapling/leaves", 1, Sapling.Leaves, SapXf);
		for (const Placement& P : Layout.Props)
		{
			PropBuildContext Ctx;
			Ctx.Terrain = &Layout.Terrain;
			Ctx.WorldPosition = P.Position;
			Ctx.Yaw = P.Yaw;
			Ctx.Radius = P.Radius;
			Ctx.Seed = P.Seed;
			Transform Xf;
			Xf.Translation = P.Position;
			Xf.YawRadians = P.Yaw;
			W.Set(std::string("prop/") + PropKindName(P.Kind), BuildPropMeshes(P.Kind, Ctx), Xf);
		}
		for (const DecorChunk& C : BuildDecorChunks(Layout, AssemblerParams()))
		{
			Transform Xf;
			Xf.Translation = C.Origin;
			W.Mesh("chunk/surface", 0, C.Surface, Xf);
			W.Mesh("chunk/foliage", 1, C.Foliage, Xf);
		}
		std::fseek(W.F, 4, SEEK_SET);
		W.U32(W.Count);
		std::fclose(W.F);
		std::printf("scene: %u meshes\n", W.Count);
	}

	// ---- Lineup: every prop kind side by side on a flat floor, sapling first.
	{
		Writer W;
		W.F = std::fopen(Argv[2], "wb");
		std::fwrite("TREE", 1, 4, W.F);
		W.U32(0);
		TerrainParams Flat;
		Flat.NoiseAmplitude = 0.0f;
		Flat.EdgeRise = 0.0f;
		Flat.HalfExtent = 1500.0f;
		const SaplingMeshes Sapling = BuildSapling(SaplingParams());
		W.Mesh("sapling/bark", 0, Sapling.Bark, Transform());
		W.Mesh("sapling/leaves", 1, Sapling.Leaves, Transform());
		const float Spacing = 260.0f;
		int Slot = 1;
		for (int K = 0; K < static_cast<int>(PropKind::Count); ++K)
		{
			const PropKind Kind = static_cast<PropKind>(K);
			if (Kind == PropKind::Pond || Kind == PropKind::FallenLog)
			{
				continue; // too large for the lineup; visible in the clearing renders
			}
			const int Col = Slot % 5;
			const int Row = Slot / 5;
			Transform Xf;
			Xf.Translation = Vec3(static_cast<float>(Row) * Spacing, (static_cast<float>(Col) - 2.0f) * Spacing,
				Kind == PropKind::Glowmoth ? 60.0f : 0.0f);
			Xf.YawRadians = -1.2f;
			PropBuildContext Ctx;
			Ctx.Seed = 4242u + static_cast<uint32_t>(K);
			Ctx.Radius = 90.0f;
			W.Set(std::string("lineup/") + PropKindName(Kind), BuildPropMeshes(Kind, Ctx), Xf);
			++Slot;
		}
		std::fseek(W.F, 4, SEEK_SET);
		W.U32(W.Count);
		std::fclose(W.F);
		std::printf("lineup: %u meshes\n", W.Count);
	}
	return 0;
}
