#include "TerrainGenerator.h"

#include "Noise.h"

#include <cmath>

namespace TreeCore
{
namespace TerrainInternal
{
const Color kClearingGrass(0.22f, 0.34f, 0.11f);
const Color kMeadowLight(0.34f, 0.42f, 0.15f);
const Color kForestFloor(0.20f, 0.18f, 0.11f);
const Color kForestMoss(0.15f, 0.24f, 0.09f);
const Color kMud(0.17f, 0.14f, 0.10f);
const Color kSaplingSoil(0.26f, 0.20f, 0.14f);

float BaseHeight(const TerrainParams& P, float X, float Y)
{
	const float R = std::sqrt(X * X + Y * Y);
	const float Rolling = Fbm2(X * 0.0011f, Y * 0.0011f, 4, P.Seed) * P.NoiseAmplitude;
	const float Edge = SmoothStep(P.ClearingRadius * 0.85f, P.ClearingRadius * 2.4f, R) * P.EdgeRise;
	const float EdgeBumps = SmoothStep(P.ClearingRadius, P.ClearingRadius * 2.0f, R) *
		Fbm2(X * 0.004f, Y * 0.004f, 3, P.Seed + 7u) * P.NoiseAmplitude * 1.5f;
	const float Mound = 9.0f * std::exp(-(R * R) / (130.0f * 130.0f));
	return Rolling + Edge + EdgeBumps + Mound;
}

float PondBowl(const PondShape& Pond, float X, float Y)
{
	const float DX = X - Pond.Center.X;
	const float DY = Y - Pond.Center.Y;
	const float U = std::sqrt(DX * DX + DY * DY) / (Pond.Radius * 1.25f);
	if (U >= 1.0f)
	{
		return 0.0f;
	}
	const float K = 1.0f - U * U;
	return K * K; // 1 at the centre, 0 at 1.25 * radius
}
} // namespace TerrainInternal

float TerrainHeight(const TerrainParams& Params, float X, float Y)
{
	float H = TerrainInternal::BaseHeight(Params, X, Y);
	for (const PondShape& Pond : Params.Ponds)
	{
		H -= Pond.Depth * TerrainInternal::PondBowl(Pond, X, Y);
	}
	return H;
}

Vec3 TerrainNormal(const TerrainParams& Params, float X, float Y)
{
	const float E = 25.0f;
	const float HX = TerrainHeight(Params, X + E, Y) - TerrainHeight(Params, X - E, Y);
	const float HY = TerrainHeight(Params, X, Y + E) - TerrainHeight(Params, X, Y - E);
	return Vec3(-HX, -HY, 2.0f * E).Normalized();
}

float PondWaterLevel(const TerrainParams& Params, const PondShape& Pond)
{
	return TerrainInternal::BaseHeight(Params, Pond.Center.X, Pond.Center.Y) - Pond.Depth * 0.3f;
}

MeshData BuildTerrainMesh(const TerrainParams& Params)
{
	using namespace TerrainInternal;
	MeshData Mesh;
	const int Cells = static_cast<int>(std::ceil(2.0f * Params.HalfExtent / Params.CellSize));
	const int Verts = Cells + 1;
	Mesh.Positions.reserve(static_cast<size_t>(Verts * Verts));

	for (int IY = 0; IY < Verts; ++IY)
	{
		for (int IX = 0; IX < Verts; ++IX)
		{
			const float X = -Params.HalfExtent + static_cast<float>(IX) * Params.CellSize;
			const float Y = -Params.HalfExtent + static_cast<float>(IY) * Params.CellSize;
			const float Z = TerrainHeight(Params, X, Y);
			const float R = std::sqrt(X * X + Y * Y);

			// Colour: sunlit meadow in the clearing, mossy leaf litter under the forest.
			const float Variation = Fbm2(X * 0.006f, Y * 0.006f, 3, Params.Seed + 31u);
			Color C = LerpColor(kClearingGrass, kMeadowLight, Clamp01(Variation * 0.8f + 0.4f));
			const float ForestT = SmoothStep(Params.ClearingRadius * 0.9f, Params.ClearingRadius * 1.6f, R);
			const Color Forest = LerpColor(kForestFloor, kForestMoss, Clamp01(Variation + 0.5f));
			C = LerpColor(C, Forest, ForestT);
			float Wet = 0.0f;
			for (const PondShape& Pond : Params.Ponds)
			{
				const float DX = X - Pond.Center.X;
				const float DY = Y - Pond.Center.Y;
				const float D = std::sqrt(DX * DX + DY * DY);
				Wet = Max(Wet, 1.0f - SmoothStep(Pond.Radius * 0.8f, Pond.Radius * 1.35f, D));
			}
			C = LerpColor(C, kMud, Wet * 0.85f);
			C = LerpColor(C, kSaplingSoil, (1.0f - SmoothStep(40.0f, 110.0f, R)) * 0.7f);

			Mesh.AddVertex(Vec3(X, Y, Z), TerrainNormal(Params, X, Y),
				Vec2(X / 400.0f, Y / 400.0f), C);
		}
	}
	for (int IY = 0; IY < Cells; ++IY)
	{
		for (int IX = 0; IX < Cells; ++IX)
		{
			const uint32_t A = static_cast<uint32_t>(IY * Verts + IX);
			const uint32_t B = A + 1;
			const uint32_t C = A + static_cast<uint32_t>(Verts) + 1;
			const uint32_t D = A + static_cast<uint32_t>(Verts);
			Mesh.AddQuadOutward(A, B, C, D, Vec3(0.0f, 0.0f, 1.0f));
		}
	}
	return Mesh;
}
} // namespace TreeCore
