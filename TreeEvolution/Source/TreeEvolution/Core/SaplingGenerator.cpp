#include "SaplingGenerator.h"

#include "MeshBuilders.h"
#include "Noise.h"
#include "Random.h"

#include <cmath>
#include <vector>

namespace TreeCore
{
namespace SaplingInternal
{
const Color kBarkOld(0.30f, 0.23f, 0.17f);
const Color kBarkMoss(0.22f, 0.30f, 0.12f);
const Color kBarkYoung(0.42f, 0.44f, 0.22f);
const Color kRootDark(0.24f, 0.18f, 0.13f);
const Color kLeafDeep(0.16f, 0.36f, 0.10f);
const Color kLeafFresh(0.40f, 0.62f, 0.18f);
const Color kLeafGold(0.58f, 0.66f, 0.22f);

Color BarkColorAt(float HeightFraction, float MossNoise)
{
	Color C = LerpColor(kBarkOld, kBarkYoung, SmoothStep(0.45f, 1.0f, HeightFraction));
	const float Moss = Clamp01((0.22f - HeightFraction) * 6.0f + MossNoise * 0.6f);
	return LerpColor(C, kBarkMoss, Moss * 0.85f);
}

void AddLeafPair(MeshData& Leaves, Rng& R, const Vec3& At, const Vec3& BranchDir, float Size, float Freshness)
{
	const Vec3 Side = AnyPerpendicular(BranchDir);
	for (int SideSign = -1; SideSign <= 1; SideSign += 2)
	{
		Vec3 Out = RotateAxis(Side * static_cast<float>(SideSign), BranchDir, R.Range(-0.4f, 0.4f));
		Vec3 Dir = (Out + BranchDir * 0.6f + Vec3(0.0f, 0.0f, R.Range(0.1f, 0.45f))).Normalized();
		Vec3 Up = Cross(Dir, Cross(Vec3(0.0f, 0.0f, 1.0f), Dir)).Normalized();
		if (Up.Z < 0.0f)
		{
			Up = -Up;
		}
		const float Len = Size * R.Range(0.85f, 1.15f);
		const Color Base = LerpColor(kLeafDeep, kLeafFresh, Freshness * R.Range(0.7f, 1.0f));
		const Color Tip = LerpColor(Base, kLeafGold, R.Range(0.1f, 0.4f));
		AppendLeaf(Leaves, At, Dir, Up, Len, Len * R.Range(0.42f, 0.52f), R.Range(0.15f, 0.3f), Base, Tip, 0.35f, 1.0f);
	}
}
} // namespace SaplingInternal

SaplingMeshes BuildSapling(const SaplingParams& Params)
{
	using namespace SaplingInternal;
	SaplingMeshes Out;
	Rng R(Params.Seed);
	const float H = Params.Height;

	// ---- Trunk: gently S-curved, root flare at the base, tapering to a living tip.
	std::vector<PathPoint> Trunk;
	const int TrunkSamples = 12;
	for (int I = 0; I < TrunkSamples; ++I)
	{
		const float T = static_cast<float>(I) / static_cast<float>(TrunkSamples - 1);
		const float Z = Lerp(-6.0f, H, T);
		const float SwayX = std::sin(T * 3.1f + 0.4f) * 3.5f * T;
		const float SwayY = std::sin(T * 2.3f + 1.7f) * 2.5f * T;
		float Radius = Lerp(Params.TrunkBaseRadius, 0.55f, std::pow(T, 0.8f));
		Radius *= 1.0f + 0.7f * std::exp(-Max(Z, -2.0f) / 6.0f); // root flare
		const float Moss = ValueNoise3(Vec3(SwayX, SwayY, Z) * 0.08f, Params.Seed + 11u);
		Trunk.push_back({Vec3(SwayX, SwayY, Z), Radius, BarkColorAt(T, Moss)});
	}
	TubeOptions TrunkOpts;
	TrunkOpts.Sides = 10;
	TrunkOpts.RadiusNoise = 0.12f;
	TrunkOpts.NoiseFrequency = 0.35f;
	TrunkOpts.NoiseSeed = Params.Seed + 3u;
	AppendTube(Out.Bark, Trunk, TrunkOpts);
	Out.CrownTop = Trunk.back().Position;

	auto TrunkPointAt = [&](float T) -> Vec3
	{
		const float F = T * static_cast<float>(TrunkSamples - 1);
		const int I = static_cast<int>(F);
		const int J = I + 1 < TrunkSamples ? I + 1 : I;
		return LerpV(Trunk[static_cast<size_t>(I)].Position, Trunk[static_cast<size_t>(J)].Position, F - static_cast<float>(I));
	};

	// ---- Branches with leaves.
	const float GoldenAngle = 2.39996f;
	float Azimuth = R.Range(0.0f, kTwoPi);
	for (int B = 0; B < Params.BranchCount; ++B)
	{
		const float HeightT = Lerp(0.38f, 0.86f, static_cast<float>(B) / static_cast<float>(Params.BranchCount - 1 > 0 ? Params.BranchCount - 1 : 1));
		Azimuth += GoldenAngle + R.Range(-0.3f, 0.3f);
		const float Elevation = R.Range(32.0f, 55.0f) * kDegToRad;
		const float Length = H * Lerp(0.34f, 0.2f, HeightT) * R.Range(0.85f, 1.15f);
		const Vec3 Start = TrunkPointAt(HeightT);
		Vec3 Dir(std::cos(Azimuth) * std::cos(Elevation), std::sin(Azimuth) * std::cos(Elevation), std::sin(Elevation));

		std::vector<PathPoint> Branch;
		const int Samples = 6;
		Vec3 P = Start;
		for (int I = 0; I < Samples; ++I)
		{
			const float T = static_cast<float>(I) / static_cast<float>(Samples - 1);
			Branch.push_back({P, Lerp(1.25f, 0.22f, T) * (1.1f - HeightT * 0.3f), BarkColorAt(HeightT + T * 0.3f, 0.0f)});
			// Branches curve upward toward the light.
			Dir = (Dir + Vec3(0.0f, 0.0f, 0.12f) + Vec3(R.Signed(), R.Signed(), 0.0f) * 0.05f).Normalized();
			P = P + Dir * (Length / static_cast<float>(Samples - 1));
		}
		TubeOptions BranchOpts;
		BranchOpts.Sides = 6;
		BranchOpts.RadiusNoise = 0.08f;
		BranchOpts.NoiseFrequency = 0.5f;
		BranchOpts.NoiseSeed = Params.Seed + 100u + static_cast<uint32_t>(B);
		AppendTube(Out.Bark, Branch, BranchOpts);

		// Leaf pairs along the outer two thirds of the branch, plus a terminal tuft.
		const int Pairs = R.RangeInt(3, 5);
		for (int L = 0; L < Pairs; ++L)
		{
			const float T = Lerp(0.38f, 0.95f, static_cast<float>(L) / static_cast<float>(Pairs - 1));
			const size_t Seg = static_cast<size_t>(T * static_cast<float>(Samples - 1));
			const size_t Next = Seg + 1 < Branch.size() ? Seg + 1 : Seg;
			const Vec3 At = LerpV(Branch[Seg].Position, Branch[Next].Position, T * static_cast<float>(Samples - 1) - static_cast<float>(Seg));
			const Vec3 BranchDir = (Branch[Next].Position - Branch[Seg].Position).Normalized();
			AddLeafPair(Out.Leaves, R, At, BranchDir, H * 0.085f * Lerp(1.0f, 0.8f, T), HeightT);
		}
		const Vec3 TipDir = (Branch.back().Position - Branch[Branch.size() - 2].Position).Normalized();
		const Color TipBase = LerpColor(kLeafFresh, kLeafGold, 0.2f);
		AppendLeaf(Out.Leaves, Branch.back().Position, TipDir, Vec3(0.0f, 0.0f, 1.0f), H * 0.08f, H * 0.036f, 0.2f, TipBase,
			kLeafGold, 0.5f, 1.0f);
	}

	// ---- Crown tuft: young leaves radiating up from the trunk tip.
	const int CrownLeaves = 7;
	for (int I = 0; I < CrownLeaves; ++I)
	{
		const float A = kTwoPi * static_cast<float>(I) / static_cast<float>(CrownLeaves) + R.Range(-0.2f, 0.2f);
		const Vec3 Dir = Vec3(std::cos(A) * 0.75f, std::sin(A) * 0.75f, R.Range(0.55f, 0.9f)).Normalized();
		const Vec3 Up = Cross(Dir, Vec3(-std::sin(A), std::cos(A), 0.0f)).Normalized();
		AppendLeaf(Out.Leaves, Out.CrownTop - Vec3(0.0f, 0.0f, 2.0f), Dir, Up.Z < 0.0f ? -Up : Up, H * 0.07f, H * 0.03f, 0.25f,
			kLeafFresh, kLeafGold, 0.6f, 1.0f);
	}

	// ---- Roots: arch out of the trunk base, then dive into the soil.
	for (int RIdx = 0; RIdx < Params.RootCount; ++RIdx)
	{
		const float A = kTwoPi * static_cast<float>(RIdx) / static_cast<float>(Params.RootCount) + R.Range(-0.25f, 0.25f);
		const float Length = R.Range(38.0f, 75.0f);
		const float Arch = R.Range(2.5f, 5.5f);
		const Vec3 Out2D(std::cos(A), std::sin(A), 0.0f);
		const Vec3 Wobble(-std::sin(A), std::cos(A), 0.0f);
		std::vector<PathPoint> Root;
		const int Samples = 8;
		for (int I = 0; I < Samples; ++I)
		{
			const float T = static_cast<float>(I) / static_cast<float>(Samples - 1);
			const float Dist = Params.TrunkBaseRadius * 0.6f + Length * T;
			const float Z = 6.0f * (1.0f - T) + Arch * std::sin(kPi * T * 0.7f) - 14.0f * std::pow(T, 1.6f);
			const Vec3 P = Out2D * Dist + Wobble * (std::sin(T * 5.0f + A * 3.0f) * 4.0f * T) + Vec3(0.0f, 0.0f, Z);
			const Color C = LerpColor(BarkColorAt(0.0f, 0.3f), kRootDark, T);
			Root.push_back({P, Lerp(2.6f, 0.35f, std::pow(T, 0.7f)), C});
		}
		TubeOptions RootOpts;
		RootOpts.Sides = 6;
		RootOpts.RadiusNoise = 0.15f;
		RootOpts.NoiseFrequency = 0.3f;
		RootOpts.NoiseSeed = Params.Seed + 200u + static_cast<uint32_t>(RIdx);
		AppendTube(Out.Bark, Root, RootOpts);

		// A thinner side root forking off the middle of every other root.
		if (RIdx % 2 == 0)
		{
			const Vec3 ForkStart = Root[3].Position;
			const float ForkA = A + (R.Chance(0.5f) ? 0.6f : -0.6f);
			std::vector<PathPoint> Fork;
			for (int I = 0; I < 5; ++I)
			{
				const float T = static_cast<float>(I) / 4.0f;
				const Vec3 P = ForkStart + Vec3(std::cos(ForkA), std::sin(ForkA), 0.0f) * (Length * 0.45f * T) +
					Vec3(0.0f, 0.0f, 1.5f * std::sin(kPi * T * 0.6f) - 9.0f * T * T);
				Fork.push_back({P, Lerp(1.2f, 0.2f, T), kRootDark});
			}
			RootOpts.NoiseSeed += 1000u;
			AppendTube(Out.Bark, Fork, RootOpts);
		}
	}
	return Out;
}
} // namespace TreeCore
