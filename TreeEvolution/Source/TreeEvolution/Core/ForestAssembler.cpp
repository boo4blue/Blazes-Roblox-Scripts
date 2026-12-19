#include "ForestAssembler.h"

#include "PropGenerators.h"

#include <cmath>
#include <map>
#include <utility>

namespace TreeCore
{
std::vector<DecorChunk> BuildDecorChunks(const ForestLayout& Layout, const AssemblerParams& Params)
{
	// Pre-build a handful of variants per kind; instances pick one by seed.
	const int KindCount = static_cast<int>(DecorKind::Count);
	const int Variants = Params.VariantsPerKind > 0 ? Params.VariantsPerKind : 1;
	// Two detail levels: [0, Variants) full detail, [Variants, 2 * Variants) distant variants.
	std::vector<PropMeshSet> VariantMeshes(static_cast<size_t>(KindCount * Variants * 2));
	for (int K = 0; K < KindCount; ++K)
	{
		for (int V = 0; V < Variants; ++V)
		{
			const uint32_t VariantSeed = 1000u + static_cast<uint32_t>(K * 97 + V * 13);
			VariantMeshes[static_cast<size_t>(K * Variants * 2 + V)] = BuildDecorMeshes(static_cast<DecorKind>(K), VariantSeed, false);
			VariantMeshes[static_cast<size_t>(K * Variants * 2 + Variants + V)] =
				BuildDecorMeshes(static_cast<DecorKind>(K), VariantSeed, true);
		}
	}

	// Key: (isTree, cell or sector index).
	std::map<std::pair<int, int>, size_t> ChunkIndex;
	std::vector<DecorChunk> Chunks;
	for (const DecorInstance& D : Layout.Decor)
	{
		const bool bTree = D.Kind == DecorKind::BroadleafTree || D.Kind == DecorKind::ConiferTree;
		int Key = 0;
		Vec3 Origin;
		if (bTree)
		{
			const float A = std::atan2(D.Position.Y, D.Position.X) + kPi; // [0, 2pi]
			Key = static_cast<int>(A / kTwoPi * static_cast<float>(Params.TreeSectors)) % Params.TreeSectors;
			const float Mid = (static_cast<float>(Key) + 0.5f) / static_cast<float>(Params.TreeSectors) * kTwoPi - kPi;
			Origin = Vec3(std::cos(Mid) * 3000.0f, std::sin(Mid) * 3000.0f, 0.0f);
		}
		else
		{
			const int CX = static_cast<int>(std::floor(D.Position.X / Params.SmallChunkSize));
			const int CY = static_cast<int>(std::floor(D.Position.Y / Params.SmallChunkSize));
			Key = (CX + 1000) * 2000 + (CY + 1000);
			Origin = Vec3((static_cast<float>(CX) + 0.5f) * Params.SmallChunkSize, (static_cast<float>(CY) + 0.5f) * Params.SmallChunkSize, 0.0f);
		}
		const std::pair<int, int> MapKey(bTree ? 1 : 0, Key);
		auto Found = ChunkIndex.find(MapKey);
		if (Found == ChunkIndex.end())
		{
			DecorChunk Chunk;
			Chunk.Origin = Origin;
			Chunk.CullDistance = bTree ? 0.0f : Params.SmallCullDistance;
			Chunks.push_back(std::move(Chunk));
			Found = ChunkIndex.emplace(MapKey, Chunks.size() - 1).first;
		}
		DecorChunk& Chunk = Chunks[Found->second];
		const float Distance = std::sqrt(D.Position.X * D.Position.X + D.Position.Y * D.Position.Y);
		const int Lod = (bTree && Distance > Params.TreeLowDetailDistance) ? 1 : 0;
		const int Variant = static_cast<int>(D.Seed % static_cast<uint32_t>(Variants));
		const PropMeshSet& Mesh =
			VariantMeshes[static_cast<size_t>(static_cast<int>(D.Kind) * Variants * 2 + Lod * Variants + Variant)];
		Transform Xf;
		Xf.Translation = D.Position - Chunk.Origin;
		Xf.YawRadians = D.Yaw;
		Xf.Scale = Vec3(D.Scale, D.Scale, D.Scale);
		Chunk.Surface.Append(Mesh.Surface, Xf);
		Chunk.Foliage.Append(Mesh.Foliage, Xf);
	}
	return Chunks;
}
} // namespace TreeCore
