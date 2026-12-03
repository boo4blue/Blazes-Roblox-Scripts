#include "CreatureGenerators.h"

#include "MeshBuilders.h"
#include "Noise.h"
#include "Random.h"

#include <cmath>
#include <vector>

namespace TreeCore
{
namespace CreatureInternal
{
const Color kHareFur(0.42f, 0.32f, 0.22f);
const Color kHareBelly(0.72f, 0.66f, 0.56f);
const Color kHareMoss(0.24f, 0.36f, 0.14f);
const Color kHareDark(0.04f, 0.03f, 0.03f);
const Color kHarePink(0.75f, 0.45f, 0.45f);

Color HareFurColor(const Vec3& Dir, uint32_t Seed)
{
	// Belly lighter below, mossy saddle on the back (the "mossback").
	Color C = LerpColor(kHareBelly, kHareFur, SmoothStep(-0.6f, -0.1f, Dir.Z));
	const float Moss = SmoothStep(0.45f, 0.85f, Dir.Z + 0.25f * ValueNoise3(Dir * 4.0f, Seed));
	return LerpColor(C, kHareMoss, Moss * 0.8f);
}
} // namespace CreatureInternal

void BuildHareMeshes(PropMeshSet& Out, uint32_t Seed)
{
	using namespace CreatureInternal;
	MeshData& M = Out.Surface;
	auto Fur = [Seed](const Vec3& D, const Vec3&) { return HareFurColor(D, Seed); };

	// Body + haunch + chest.
	AppendEllipsoid(M, Vec3(-2.0f, 0.0f, 13.0f), Vec3(17.0f, 10.5f, 10.0f), 2, 0.06f, Seed, Fur);
	AppendEllipsoid(M, Vec3(-11.0f, 0.0f, 11.5f), Vec3(10.0f, 10.5f, 10.5f), 2, 0.05f, Seed + 1u, Fur);
	AppendEllipsoid(M, Vec3(9.0f, 0.0f, 15.0f), Vec3(8.0f, 8.0f, 9.0f), 2, 0.05f, Seed + 2u, Fur);
	// Head.
	AppendEllipsoid(M, Vec3(17.0f, 0.0f, 23.0f), Vec3(8.0f, 6.0f, 6.5f), 2, 0.04f, Seed + 3u, Fur);
	// Feet (front paws + long hind feet).
	for (int Side = -1; Side <= 1; Side += 2)
	{
		const float S = static_cast<float>(Side);
		AppendEllipsoid(M, Vec3(10.0f, S * 4.0f, 2.5f), Vec3(3.5f, 2.2f, 2.5f), 1, 0.0f, Seed, Fur);
		AppendEllipsoid(M, Vec3(-10.0f, S * 7.0f, 2.5f), Vec3(9.0f, 3.0f, 2.6f), 1, 0.0f, Seed, Fur);
		// Eyes.
		AppendEllipsoid(M, Vec3(21.5f, S * 4.2f, 25.0f), Vec3(1.6f, 1.2f, 1.7f), 1, 0.0f, Seed,
			[](const Vec3&, const Vec3&) { return kHareDark; });
		// Ears: long tapered tubes swept back.
		std::vector<PathPoint> Ear;
		for (int I = 0; I < 6; ++I)
		{
			const float T = static_cast<float>(I) / 5.0f;
			const Vec3 P = Vec3(15.0f - 9.0f * T, S * (3.0f + 3.0f * T), 27.0f + 16.0f * T - 4.0f * T * T);
			const float Width = 2.4f * std::sin(kPi * Lerp(0.15f, 0.95f, T));
			Ear.push_back({P, Max(Width, 0.3f), LerpColor(kHareFur, kHarePink, 0.25f)});
		}
		TubeOptions EarOpts;
		EarOpts.Sides = 6;
		AppendTube(M, Ear, EarOpts);
	}
	// Nose + tail puff.
	AppendEllipsoid(M, Vec3(24.5f, 0.0f, 22.5f), Vec3(1.3f, 1.3f, 1.1f), 1, 0.0f, Seed,
		[](const Vec3&, const Vec3&) { return kHarePink; });
	AppendEllipsoid(M, Vec3(-21.0f, 0.0f, 14.0f), Vec3(3.8f, 3.8f, 3.8f), 1, 0.15f, Seed + 4u,
		[](const Vec3&, const Vec3&) { return kHareBelly; });
}

void BuildGlowmothMeshes(PropMeshSet& Out, uint32_t Seed)
{
	using namespace CreatureInternal;
	Rng R(Seed);
	// Body: slender ellipsoid along X plus a small head.
	const Color BodyDark(0.10f, 0.08f, 0.12f);
	const Color BodyFur(0.30f, 0.26f, 0.32f);
	AppendEllipsoid(Out.Surface, Vec3(0.0f, 0.0f, 0.0f), Vec3(3.6f, 1.1f, 1.1f), 1, 0.0f, Seed,
		[&](const Vec3& D, const Vec3&) { return LerpColor(BodyDark, BodyFur, D.X * 0.5f + 0.5f); });
	AppendEllipsoid(Out.Surface, Vec3(3.4f, 0.0f, 0.2f), Vec3(1.1f, 1.1f, 1.1f), 1, 0.0f, Seed,
		[&](const Vec3&, const Vec3&) { return BodyFur; });

	// Wings: a rounded fan of triangles. Inner colour softly glowing, edges brighter.
	const float Hue = R.Range(0.0f, 1.0f);
	const Color Inner = LerpColor(Color(0.35f, 0.85f, 0.95f), Color(0.75f, 0.55f, 1.0f), Hue);
	const Color Edge = LerpColor(Inner, Color(1.0f, 1.0f, 0.85f), 0.55f);
	auto BuildWing = [&](MeshData& W, float SideSign)
	{
		const Vec3 Up(0.0f, 0.0f, 1.0f);
		const uint32_t Root = W.AddVertex(Vec3(0.5f, 0.0f, 0.0f), Up, Vec2(0.0f, 0.0f), Inner * 0.6f);
		const int Steps = 9;
		std::vector<uint32_t> Rim;
		for (int I = 0; I <= Steps; ++I)
		{
			const float T = static_cast<float>(I) / static_cast<float>(Steps);
			const float A = Lerp(-1.25f, 1.35f, T); // fore wing toward +X, hind wing toward -X
			const float Lobe = 7.5f + 2.5f * std::sin(T * kPi * 2.0f) + 1.0f * std::sin(T * kPi * 5.0f);
			const Vec3 P(std::sin(A) * Lobe, SideSign * std::cos(A) * Lobe, 0.0f);
			Rim.push_back(W.AddVertex(P, Up, Vec2(T, 1.0f), Edge));
		}
		const size_t First = W.Indices.size();
		for (int I = 0; I < Steps; ++I)
		{
			W.AddTriangleOutward(Root, Rim[static_cast<size_t>(I)], Rim[static_cast<size_t>(I + 1)], Up);
		}
		W.RecomputeNormals(First);
	};
	BuildWing(Out.WingLeft, -1.0f);
	BuildWing(Out.WingRight, 1.0f);
}
} // namespace TreeCore
