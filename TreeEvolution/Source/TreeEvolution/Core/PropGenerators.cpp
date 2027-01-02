#include "PropGenerators.h"

#include "CreatureGenerators.h"
#include "MeshBuilders.h"
#include "Noise.h"
#include "Random.h"
#include "TerrainGenerator.h"

#include <cmath>
#include <vector>

namespace TreeCore
{
namespace PropInternal
{
const Color kRockGrey(0.36f, 0.35f, 0.32f);
const Color kRockDark(0.22f, 0.21f, 0.20f);
const Color kMoss(0.20f, 0.32f, 0.10f);
const Color kMossBright(0.32f, 0.46f, 0.14f);
const Color kOre(0.70f, 0.36f, 0.14f);
const Color kStem(0.30f, 0.46f, 0.16f);
const Color kLeafDeep(0.12f, 0.30f, 0.08f);
const Color kLeafMid(0.26f, 0.48f, 0.14f);
const Color kBark(0.27f, 0.21f, 0.15f);
const Color kHeartwood(0.62f, 0.47f, 0.30f);

Color RockColor(const Vec3& Dir, const Vec3& P, uint32_t Seed, bool bVeined)
{
	const float N = Fbm3(P * 0.03f, 3, Seed);
	Color C = LerpColor(kRockDark, kRockGrey, Clamp01(N * 0.8f + 0.6f));
	if (bVeined)
	{
		const float Vein = std::fabs(Fbm3(P * 0.022f, 3, Seed + 99u));
		C = LerpColor(C, kOre, 1.0f - SmoothStep(0.025f, 0.07f, Vein));
	}
	const float MossT = SmoothStep(0.25f, 0.65f, Dir.Z + 0.35f * Fbm3(P * 0.05f, 2, Seed + 5u));
	return LerpColor(C, LerpColor(kMoss, kMossBright, Clamp01(N + 0.5f)), MossT);
}

void BuildBoulder(MeshData& M, Rng& R, uint32_t Seed, const Vec3& Radii, bool bVeined, const Vec3& Offset)
{
	// Detail scales with size: pebbles are tiny, boulders are seen up close.
	const float Largest = Max(Radii.X, Max(Radii.Y, Radii.Z));
	const int Subdivisions = Largest < 15.0f ? 1 : (Largest < 45.0f ? 2 : 3);
	AppendIcosphere(
		M, Subdivisions,
		[&](const Vec3& D)
		{
			float Scale = 1.0f + 0.22f * Fbm3(D * 1.6f, 3, Seed) + 0.06f * Fbm3(D * 6.0f, 2, Seed + 1u);
			Vec3 P = Mul(D, Radii) * Scale;
			// Flatten the bottom and sink it slightly so it sits in the soil.
			P.Z = Max(P.Z, -Radii.Z * 0.25f);
			return P + Offset + Vec3(0.0f, 0.0f, Radii.Z * 0.15f);
		},
		[&](const Vec3& D, const Vec3& P) { return RockColor(D, P, Seed, bVeined); });
	(void)R;
}

void BuildCrystalPrism(MeshData& M, const Vec3& Base, const Vec3& Axis, float Height, float Radius, const Color& Body,
	const Color& Tip)
{
	// Hexagonal prism with a pyramid point, flat-shaded (each face has its own vertices).
	const Vec3 A = Axis.Normalized();
	const Vec3 U = AnyPerpendicular(A);
	const Vec3 V = Cross(A, U);
	const int Sides = 6;
	const float BodyH = Height * 0.78f;
	auto Ring = [&](float H, int I)
	{
		const float Ang = kTwoPi * static_cast<float>(I) / static_cast<float>(Sides);
		return Base + A * H + (U * std::cos(Ang) + V * std::sin(Ang)) * Radius;
	};
	const Vec3 Apex = Base + A * Height;
	for (int I = 0; I < Sides; ++I)
	{
		const Vec3 P0 = Ring(-Radius, I);
		const Vec3 P1 = Ring(-Radius, I + 1);
		const Vec3 P2 = Ring(BodyH, I + 1);
		const Vec3 P3 = Ring(BodyH, I);
		const Vec3 Face = ((P0 + P1 + P2 + P3) * 0.25f - (Base + A * (BodyH * 0.5f))).Normalized();
		const uint32_t I0 = M.AddVertex(P0, Face, Vec2(0, 0), Body * 0.7f);
		const uint32_t I1 = M.AddVertex(P1, Face, Vec2(1, 0), Body * 0.7f);
		const uint32_t I2 = M.AddVertex(P2, Face, Vec2(1, 1), Body);
		const uint32_t I3 = M.AddVertex(P3, Face, Vec2(0, 1), Body);
		M.AddQuadOutward(I0, I1, I2, I3, Face);
		const Vec3 TipFace = Cross(P2 - P3, Apex - P3);
		const Vec3 TipOut = (Dot(TipFace, Face) > 0.0f ? TipFace : -TipFace).Normalized();
		const uint32_t T0 = M.AddVertex(P3, TipOut, Vec2(0, 1), Body);
		const uint32_t T1 = M.AddVertex(P2, TipOut, Vec2(1, 1), Body);
		const uint32_t T2 = M.AddVertex(Apex, TipOut, Vec2(0.5f, 1), Tip);
		M.AddTriangleOutward(T0, T1, T2, TipOut);
	}
}

void BuildFrond(MeshData& Foliage, Rng& R, const Vec3& Base, float Azimuth, float Length, const Color& Col, int Leaflets)
{
	const Vec3 Out(std::cos(Azimuth), std::sin(Azimuth), 0.0f);
	const Vec3 Side(-std::sin(Azimuth), std::cos(Azimuth), 0.0f);
	const float Lift = R.Range(0.9f, 1.3f);
	auto Spine = [&](float T)
	{
		// Rises, then arches outward and droops at the tip.
		return Base + Out * (Length * T) + Vec3(0.0f, 0.0f, Length * Lift * (0.75f * T - 0.62f * T * T));
	};
	for (int I = 1; I <= Leaflets; ++I)
	{
		const float T = static_cast<float>(I) / static_cast<float>(Leaflets + 1);
		const Vec3 P = Spine(T);
		const Vec3 Tangent = (Spine(T + 0.02f) - Spine(T - 0.02f)).Normalized();
		const float Size = Length * 0.2f * std::sin(kPi * Lerp(0.2f, 1.0f, T));
		const Vec3 UpN = Cross(Side, Tangent).Normalized();
		const Vec3 FaceUp = UpN.Z < 0.0f ? -UpN : UpN;
		for (int S = -1; S <= 1; S += 2)
		{
			const Vec3 Dir = (Side * static_cast<float>(S) + Tangent * 0.55f).Normalized();
			AppendLeaf(Foliage, P, Dir, FaceUp, Size, Size * 0.38f, 0.1f, Col, LerpColor(Col, kLeafMid, 0.5f), T * 0.6f,
				T * 0.6f + 0.25f);
		}
	}
	// Thin rachis (central stem) so leaflets do not float.
	std::vector<PathPoint> Rachis;
	for (int I = 0; I <= 6; ++I)
	{
		const float T = static_cast<float>(I) / 6.0f;
		Rachis.push_back({Spine(T), Lerp(0.45f, 0.12f, T), WithAlpha(kStem, T * 0.6f)});
	}
	TubeOptions Opts;
	Opts.Sides = 4;
	AppendTube(Foliage, Rachis, Opts);
}

void BuildSunpetal(PropMeshSet& Out, Rng& R)
{
	const float Height = R.Range(45.0f, 60.0f);
	std::vector<PathPoint> Stem;
	for (int I = 0; I <= 6; ++I)
	{
		const float T = static_cast<float>(I) / 6.0f;
		Stem.push_back({Vec3(std::sin(T * 2.0f) * 3.0f, 0.0f, Height * T), Lerp(0.9f, 0.55f, T), WithAlpha(kStem, T * 0.8f)});
	}
	TubeOptions Opts;
	Opts.Sides = 6;
	AppendTube(Out.Foliage, Stem, Opts);
	const Vec3 Head = Stem.back().Position;

	// Basal rosette.
	for (int I = 0; I < 5; ++I)
	{
		const float A = kTwoPi * static_cast<float>(I) / 5.0f + R.Range(-0.2f, 0.2f);
		AppendLeaf(Out.Foliage, Vec3(0, 0, 1.0f), Vec3(std::cos(A), std::sin(A), 0.35f), Vec3(0, 0, 1), R.Range(16.0f, 22.0f),
			R.Range(6.0f, 8.0f), 0.25f, kLeafDeep, kLeafMid, 0.0f, 0.35f);
	}
	// Petals tilted toward the sky, slightly cupped.
	const Color PetalBase(0.95f, 0.62f, 0.10f);
	const Color PetalTip(1.0f, 0.86f, 0.30f);
	const int Petals = 11;
	for (int I = 0; I < Petals; ++I)
	{
		const float A = kTwoPi * static_cast<float>(I) / static_cast<float>(Petals);
		const Vec3 Dir(std::cos(A), std::sin(A), 0.45f);
		const Vec3 Up = Cross(Dir, Vec3(-std::sin(A), std::cos(A), 0.0f)).Normalized();
		AppendLeaf(Out.Foliage, Head + Dir.Normalized() * 1.5f, Dir, Up.Z < 0 ? -Up : Up, 9.5f, 4.2f, -0.2f, PetalBase,
			PetalTip, 0.8f, 1.0f);
	}
	// Glowing seed disc (the "sun").
	AppendEllipsoid(Out.Emissive, Head + Vec3(0, 0, 1.0f), Vec3(3.2f, 3.2f, 1.6f), 2, 0.05f, 9u,
		[](const Vec3&, const Vec3&) { return Color(1.0f, 0.55f, 0.12f); });
}

void BuildDewfern(PropMeshSet& Out, Rng& R)
{
	const int Fronds = R.RangeInt(7, 9);
	for (int I = 0; I < Fronds; ++I)
	{
		const float A = kTwoPi * static_cast<float>(I) / static_cast<float>(Fronds) + R.Range(-0.25f, 0.25f);
		const Color C = LerpColor(kLeafDeep, Color(0.20f, 0.46f, 0.26f), R.Next01());
		BuildFrond(Out.Foliage, R, Vec3(0, 0, 0), A, R.Range(50.0f, 72.0f), C, 9);
	}
	// Glistening dew drops that hold the water this fern stores.
	for (int I = 0; I < 14; ++I)
	{
		const float A = R.Range(0.0f, kTwoPi);
		const float D = R.Range(10.0f, 40.0f);
		const Vec3 P(std::cos(A) * D, std::sin(A) * D, R.Range(14.0f, 32.0f) * (1.0f - D / 60.0f) + 4.0f);
		AppendEllipsoid(Out.Emissive, P, Vec3(0.9f, 0.9f, 1.1f), 1, 0.0f, 3u,
			[](const Vec3&, const Vec3&) { return Color(0.45f, 0.80f, 1.0f); });
	}
}

void BuildThornberry(PropMeshSet& Out, Rng& R)
{
	const int Stems = R.RangeInt(6, 8);
	for (int S = 0; S < Stems; ++S)
	{
		const float A = kTwoPi * static_cast<float>(S) / static_cast<float>(Stems) + R.Range(-0.3f, 0.3f);
		const float Reach = R.Range(28.0f, 48.0f);
		const float Height = R.Range(50.0f, 75.0f);
		std::vector<PathPoint> Path;
		for (int I = 0; I <= 6; ++I)
		{
			const float T = static_cast<float>(I) / 6.0f;
			const Vec3 P(std::cos(A) * Reach * T, std::sin(A) * Reach * T, Height * (1.15f * T - 0.3f * T * T));
			Path.push_back({P, Lerp(1.6f, 0.4f, T), kBark});
		}
		TubeOptions Opts;
		Opts.Sides = 5;
		AppendTube(Out.Surface, Path, Opts);
		for (int L = 0; L < 14; ++L)
		{
			const float T = R.Range(0.3f, 1.0f);
			const size_t Seg = static_cast<size_t>(T * 5.99f);
			const Vec3 At = Path[Seg].Position + R.InUnitSphere() * 4.0f;
			const Vec3 Dir = (R.InUnitSphere() + Vec3(std::cos(A), std::sin(A), 0.6f)).Normalized();
			const Color C = LerpColor(kLeafDeep, kLeafMid, R.Next01() * 0.7f);
			AppendLeaf(Out.Foliage, At, Dir, Vec3(0, 0, 1), R.Range(7.0f, 10.0f), R.Range(3.5f, 4.5f), 0.25f, C,
				LerpColor(C, Color(0.45f, 0.5f, 0.16f), 0.3f), 0.3f, 0.8f);
		}
		for (int B = 0; B < 4; ++B)
		{
			const float T = R.Range(0.55f, 1.0f);
			const size_t Seg = static_cast<size_t>(T * 5.99f);
			const Vec3 At = Path[Seg].Position + R.InUnitSphere() * 6.0f - Vec3(0, 0, 2.0f);
			const Color Berry = LerpColor(Color(0.45f, 0.05f, 0.18f), Color(0.30f, 0.06f, 0.42f), R.Next01());
			AppendEllipsoid(Out.Surface, At, Vec3(1.6f, 1.6f, 1.6f), 1, 0.0f, 1u,
				[Berry](const Vec3& D, const Vec3&) { return LerpColor(Berry, Berry * 1.8f, Clamp01(D.Z)); });
		}
	}
}

void BuildMushroomCluster(PropMeshSet& Out, Rng& R, bool bGlowcap)
{
	const int Count = bGlowcap ? R.RangeInt(5, 8) : R.RangeInt(3, 5);
	for (int I = 0; I < Count; ++I)
	{
		const float A = R.Range(0.0f, kTwoPi);
		const float D = I == 0 ? 0.0f : R.Range(6.0f, 20.0f);
		const Vec3 Base(std::cos(A) * D, std::sin(A) * D, 0.0f);
		Transform Xf;
		Xf.Translation = Base;
		Xf.YawRadians = R.Range(0.0f, kTwoPi);
		if (bGlowcap)
		{
			const float H = R.Range(9.0f, 24.0f) * (I == 0 ? 1.2f : 1.0f);
			const float CapR = H * R.Range(0.32f, 0.42f);
			const Color Stem(0.80f, 0.82f, 0.74f);
			AppendLathe(Out.Surface, {{0.9f, -1.0f}, {1.1f, H * 0.4f}, {0.8f, H * 0.85f}, {0.6f, H}},
				{Stem * 0.7f, Stem, Stem, Stem}, 8, Xf);
			const Color CapGlow(0.18f, 0.95f, 0.80f);
			const Color CapRim(0.55f, 1.0f, 0.92f);
			// Underside (outward from stem, facing down) then over the top to the tip.
			AppendLathe(Out.Emissive,
				{{0.4f, H * 0.92f}, {CapR, H * 0.82f}, {CapR * 1.02f, H * 0.86f}, {CapR * 0.75f, H * 1.05f},
					{CapR * 0.35f, H * 1.22f}, {0.0f, H * 1.3f}},
				{CapGlow * 0.5f, CapRim, CapRim, CapGlow, CapGlow, CapGlow * 0.9f}, 10, Xf);
		}
		else
		{
			const float Rad = R.Range(5.0f, 11.0f) * (I == 0 ? 1.3f : 1.0f);
			const uint32_t S = R.NextU32();
			AppendEllipsoid(Out.Surface, Base + Vec3(0, 0, Rad * 0.75f), Vec3(Rad, Rad, Rad * 0.82f), 2, 0.05f, S,
				[S](const Vec3& Dir, const Vec3& P)
				{
					const Color Ochre(0.78f, 0.60f, 0.34f);
					const Color Pale(0.90f, 0.82f, 0.64f);
					const float Spot = SmoothStep(0.35f, 0.5f, ValueNoise3(P * 0.6f, S));
					return LerpColor(LerpColor(Ochre * 0.7f, Ochre, Clamp01(Dir.Z + 0.6f)), Pale, Spot * 0.6f);
				});
		}
	}
}

void BuildCrystalCluster(PropMeshSet& Out, Rng& R, uint32_t Seed)
{
	const Color Body(0.18f, 0.55f, 1.0f);
	const Color Tip(0.75f, 0.95f, 1.0f);
	const int Count = R.RangeInt(5, 7);
	for (int I = 0; I < Count; ++I)
	{
		const bool bMain = I == 0;
		const float A = R.Range(0.0f, kTwoPi);
		const float Tilt = bMain ? R.Range(0.0f, 0.15f) : R.Range(0.3f, 0.75f);
		const Vec3 Axis(std::cos(A) * std::sin(Tilt), std::sin(A) * std::sin(Tilt), std::cos(Tilt));
		const Vec3 Base = bMain ? Vec3(0, 0, 0) : Vec3(std::cos(A), std::sin(A), 0.0f) * R.Range(8.0f, 20.0f);
		const float H = bMain ? R.Range(95.0f, 125.0f) : R.Range(30.0f, 70.0f);
		BuildCrystalPrism(Out.Emissive, Base, Axis, H, H * R.Range(0.11f, 0.15f), Body, Tip);
	}
	// Bedrock the crystals grow from.
	for (int I = 0; I < 3; ++I)
	{
		const float A = kTwoPi * static_cast<float>(I) / 3.0f + R.Range(-0.3f, 0.3f);
		BuildBoulder(Out.Surface, R, Seed + static_cast<uint32_t>(I) * 17u,
			Vec3(R.Range(22.0f, 34.0f), R.Range(18.0f, 28.0f), R.Range(12.0f, 18.0f)), false,
			Vec3(std::cos(A) * 18.0f, std::sin(A) * 18.0f, -4.0f));
	}
}

void BuildFallenLog(PropMeshSet& Out, Rng& R, uint32_t Seed)
{
	const float Length = R.Range(360.0f, 440.0f);
	const float Radius = R.Range(25.0f, 31.0f);
	std::vector<PathPoint> Path;
	const int Samples = 10;
	for (int I = 0; I < Samples; ++I)
	{
		const float T = static_cast<float>(I) / static_cast<float>(Samples - 1);
		const Vec3 P(Lerp(-Length * 0.5f, Length * 0.5f, T), std::sin(T * 2.4f) * 14.0f, Radius * 0.8f + std::sin(T * kPi) * 4.0f);
		Path.push_back({P, Radius * Lerp(1.08f, 0.88f, T), kBark});
	}
	TubeOptions Opts;
	Opts.Sides = 14;
	Opts.bCapStart = true;
	Opts.bCapEnd = true;
	Opts.RadiusNoise = 0.1f;
	Opts.NoiseFrequency = 0.05f;
	Opts.NoiseSeed = Seed;
	const size_t FirstVertex = Out.Surface.VertexCount();
	AppendTube(Out.Surface, Path, Opts);
	// Recolour: moss on top, pale heartwood on the cut ends (cap vertices face along the log).
	for (size_t V = FirstVertex; V < Out.Surface.VertexCount(); ++V)
	{
		const Vec3& N = Out.Surface.Normals[V];
		const Vec3& P = Out.Surface.Positions[V];
		if (std::fabs(N.X) > 0.85f)
		{
			Out.Surface.Colors[V] = kHeartwood;
			continue;
		}
		const float Grain = Fbm3(Vec3(P.X * 0.02f, P.Y * 0.2f, P.Z * 0.2f), 2, Seed + 4u);
		Color C = LerpColor(kBark * 0.7f, kBark * 1.2f, Clamp01(Grain + 0.5f));
		const float MossT = SmoothStep(0.15f, 0.6f, N.Z + 0.3f * Fbm3(P * 0.03f, 2, Seed + 8u));
		Out.Surface.Colors[V] = LerpColor(C, LerpColor(kMoss, kMossBright, Clamp01(Grain + 0.5f)), MossT);
	}
	// Shelf fungi on the sides.
	for (int I = 0; I < 5; ++I)
	{
		const size_t Seg = static_cast<size_t>(R.RangeInt(2, Samples - 3));
		const float Side = R.Chance(0.5f) ? 1.0f : -1.0f;
		const Vec3 At = Path[Seg].Position + Vec3(0.0f, Side * Path[Seg].Radius * 0.95f, R.Range(-6.0f, 8.0f));
		Transform Xf;
		Xf.Translation = At;
		Xf.Scale = Vec3(1.0f, 0.6f, 1.0f);
		const float Rad = R.Range(6.0f, 10.0f);
		AppendLathe(Out.Surface, {{0.3f, -1.2f}, {Rad, -0.6f}, {Rad * 0.9f, 0.8f}, {0.0f, 1.6f}},
			{Color(0.50f, 0.38f, 0.22f), Color(0.85f, 0.70f, 0.45f), Color(0.65f, 0.45f, 0.25f), Color(0.55f, 0.36f, 0.20f)}, 9,
			Xf);
	}
	// Broken branch stubs.
	for (int I = 0; I < 3; ++I)
	{
		const size_t Seg = static_cast<size_t>(R.RangeInt(1, Samples - 2));
		const float A = R.Range(0.3f, 2.8f);
		const Vec3 Dir(R.Range(-0.3f, 0.3f), std::cos(A), std::sin(A));
		const Vec3 Start = Path[Seg].Position + Dir.Normalized() * (Path[Seg].Radius * 0.7f);
		std::vector<PathPoint> Stub = {{Start, 6.0f, kBark}, {Start + Dir.Normalized() * 22.0f, 4.0f, kBark},
			{Start + Dir.Normalized() * 36.0f, 2.5f, kBark}};
		TubeOptions StubOpts;
		StubOpts.Sides = 6;
		AppendTube(Out.Surface, Stub, StubOpts);
	}
}

void BuildSeedPod(PropMeshSet& Out, Rng& R)
{
	// An amber seed resting on the ground, still holding its silky wind-sail.
	const float Tilt = R.Range(0.3f, 0.6f);
	const Vec3 Body(0.0f, 0.0f, 3.2f);
	AppendEllipsoid(Out.Emissive, Body, Vec3(6.5f, 3.2f, 3.0f), 2, 0.04f, 21u,
		[](const Vec3& D, const Vec3&) { return LerpColor(Color(0.85f, 0.45f, 0.08f), Color(1.0f, 0.80f, 0.35f), Clamp01(D.Z + 0.5f)); });
	const Vec3 Top = Body + Vec3(-6.0f, 0.0f, 1.0f);
	for (int I = 0; I < 16; ++I)
	{
		const float A = kTwoPi * static_cast<float>(I) / 16.0f;
		const Vec3 Dir = Vec3(-std::cos(Tilt), 0.0f, std::sin(Tilt)) + Vec3(0.0f, std::cos(A), std::sin(A)) * 0.55f;
		const Vec3 D = Dir.Normalized();
		AppendLeaf(Out.Foliage, Top, D, AnyPerpendicular(D), R.Range(13.0f, 17.0f), 1.6f, 0.0f, Color(0.85f, 0.85f, 0.78f),
			Color(1.0f, 1.0f, 0.95f), 0.4f, 1.0f);
	}
}

void BuildLeyMote(PropMeshSet& Out, Rng& R)
{
	// Floats ~90 cm above the ground: a bright core with three orbiting shards.
	const Vec3 Core(0.0f, 0.0f, 90.0f);
	AppendEllipsoid(Out.Emissive, Core, Vec3(9.0f, 9.0f, 9.0f), 2, 0.0f, 1u,
		[](const Vec3& D, const Vec3&) { return LerpColor(Color(0.35f, 1.0f, 0.55f), Color(0.85f, 1.0f, 0.85f), Clamp01(D.Z * 0.5f + 0.5f)); });
	for (int I = 0; I < 3; ++I)
	{
		const float A = kTwoPi * static_cast<float>(I) / 3.0f + R.Range(-0.2f, 0.2f);
		const Vec3 At = Core + Vec3(std::cos(A) * 18.0f, std::sin(A) * 18.0f, R.Range(-6.0f, 6.0f));
		BuildCrystalPrism(Out.Emissive, At, Vec3(0.2f, 0.1f, 1.0f), 9.0f, 1.6f, Color(0.3f, 0.9f, 0.5f), Color(0.9f, 1.0f, 0.9f));
	}
}

void BuildWaterBody(PropMeshSet& Out, Rng& R, const PropBuildContext& Ctx, bool bSpring)
{
	// Water surface: irregular disc at local Z = 0 (actor sits at the water level).
	const float Radius = Ctx.Radius;
	const int Rim = 40;
	const Vec3 Up(0.0f, 0.0f, 1.0f);
	const Color Deep = bSpring ? Color(0.10f, 0.38f, 0.40f) : Color(0.06f, 0.22f, 0.24f);
	const Color Shallow = bSpring ? Color(0.28f, 0.62f, 0.56f) : Color(0.22f, 0.42f, 0.34f);
	const uint32_t Center = Out.Water.AddVertex(Vec3(0, 0, 0), Up, Vec2(0.5f, 0.5f), Deep);
	std::vector<uint32_t> Ring;
	for (int I = 0; I < Rim; ++I)
	{
		const float A = kTwoPi * static_cast<float>(I) / static_cast<float>(Rim);
		const float Rr = Radius * (1.12f + 0.08f * ValueNoise2(std::cos(A) * 2.0f, std::sin(A) * 2.0f, Ctx.Seed));
		Ring.push_back(Out.Water.AddVertex(Vec3(std::cos(A) * Rr, std::sin(A) * Rr, 0.0f), Up,
			Vec2(0.5f + 0.5f * std::cos(A), 0.5f + 0.5f * std::sin(A)), Shallow));
	}
	for (int I = 0; I < Rim; ++I)
	{
		Out.Water.AddTriangleOutward(Center, Ring[static_cast<size_t>(I)], Ring[static_cast<size_t>((I + 1) % Rim)], Up);
	}

	if (Ctx.Terrain == nullptr)
	{
		return;
	}
	// Rim stones, reeds and lily pads follow the real ground height (converted to local space).
	const float LocalGroundOffset = -Ctx.WorldPosition.Z;
	auto GroundZ = [&](float LX, float LY)
	{
		const Vec3 World = RotateZ(Vec3(LX, LY, 0.0f), Ctx.Yaw) + Ctx.WorldPosition;
		return TerrainHeight(*Ctx.Terrain, World.X, World.Y) + LocalGroundOffset;
	};
	const int Stones = bSpring ? 9 : 7;
	for (int I = 0; I < Stones; ++I)
	{
		const float A = kTwoPi * static_cast<float>(I) / static_cast<float>(Stones) + R.Range(-0.25f, 0.25f);
		const float D = Radius * R.Range(1.0f, 1.25f);
		const float LX = std::cos(A) * D;
		const float LY = std::sin(A) * D;
		const float Size = bSpring ? R.Range(16.0f, 30.0f) : R.Range(12.0f, 26.0f);
		BuildBoulder(Out.Surface, R, Ctx.Seed + static_cast<uint32_t>(I) * 31u, Vec3(Size, Size * 0.8f, Size * 0.55f), false,
			Vec3(LX, LY, GroundZ(LX, LY) - Size * 0.2f));
	}
	if (!bSpring)
	{
		// Reeds on one side of the pond.
		const float ReedSide = R.Range(0.0f, kTwoPi);
		for (int I = 0; I < 9; ++I)
		{
			const float A = ReedSide + R.Range(-0.6f, 0.6f);
			const float D = Radius * R.Range(0.85f, 1.05f);
			const float LX = std::cos(A) * D;
			const float LY = std::sin(A) * D;
			const Vec3 Base(LX, LY, Min(GroundZ(LX, LY), 0.0f) - 4.0f);
			for (int B = 0; B < 5; ++B)
			{
				const float BA = R.Range(0.0f, kTwoPi);
				AppendGrassBlade(Out.Foliage, Base + Vec3(R.Signed(), R.Signed(), 0.0f) * 4.0f, Vec3(std::cos(BA), std::sin(BA), 0.0f),
					R.Range(60.0f, 95.0f), 2.4f, 0.18f, Color(0.20f, 0.30f, 0.10f), Color(0.50f, 0.55f, 0.22f));
			}
		}
		// Lily pads floating just above the surface.
		for (int I = 0; I < 6; ++I)
		{
			const float A = R.Range(0.0f, kTwoPi);
			const float D = Radius * R.Range(0.15f, 0.7f);
			const Vec3 At(std::cos(A) * D, std::sin(A) * D, 0.6f);
			const float PadR = R.Range(9.0f, 15.0f);
			const uint32_t C = Out.Foliage.AddVertex(At, Up, Vec2(0.5f, 0.5f), Color(0.16f, 0.36f, 0.10f, 0.1f));
			std::vector<uint32_t> Edge;
			const int Steps = 12;
			for (int S = 0; S <= Steps; ++S)
			{
				// Leave a notch (the classic lily-pad slit) between the first and last step.
				const float PA = A + 0.35f + (kTwoPi - 0.7f) * static_cast<float>(S) / static_cast<float>(Steps);
				Edge.push_back(Out.Foliage.AddVertex(At + Vec3(std::cos(PA), std::sin(PA), 0.0f) * PadR, Up, Vec2(0, 0),
					Color(0.24f, 0.46f, 0.14f, 0.1f)));
			}
			for (int S = 0; S < Steps; ++S)
			{
				Out.Foliage.AddTriangleOutward(C, Edge[static_cast<size_t>(S)], Edge[static_cast<size_t>(S + 1)], Up);
			}
		}
	}
	else
	{
		// Faint glowing motes rising from the spring's source.
		for (int I = 0; I < 8; ++I)
		{
			const Vec3 At = Vec3(R.Signed() * Radius * 0.4f, R.Signed() * Radius * 0.4f, R.Range(4.0f, 30.0f));
			AppendEllipsoid(Out.Emissive, At, Vec3(0.8f, 0.8f, 0.8f), 1, 0.0f, 2u,
				[](const Vec3&, const Vec3&) { return Color(0.5f, 0.95f, 1.0f); });
		}
	}
}

void BuildGrassClump(PropMeshSet& Out, Rng& R)
{
	const int Blades = R.RangeInt(5, 8);
	const Color Base(0.12f, 0.24f, 0.06f);
	const Color TipA(0.40f, 0.56f, 0.18f);
	const Color TipB(0.58f, 0.60f, 0.24f);
	for (int I = 0; I < Blades; ++I)
	{
		const float A = R.Range(0.0f, kTwoPi);
		const Vec3 At = Vec3(std::cos(A), std::sin(A), 0.0f) * R.Range(0.0f, 7.0f);
		AppendGrassBlade(Out.Foliage, At, Vec3(std::cos(A), std::sin(A), 0.0f), R.Range(18.0f, 38.0f), R.Range(1.8f, 2.8f),
			R.Range(0.15f, 0.45f), Base, LerpColor(TipA, TipB, R.Next01()));
	}
}

void BuildTinyFlowers(PropMeshSet& Out, Rng& R)
{
	const Color Palette[4] = {{0.92f, 0.92f, 0.95f}, {0.65f, 0.45f, 0.95f}, {0.55f, 0.75f, 1.0f}, {1.0f, 0.70f, 0.80f}};
	const Color Petal = Palette[R.RangeInt(0, 3)];
	const int Stems = R.RangeInt(3, 5);
	for (int S = 0; S < Stems; ++S)
	{
		const float A = R.Range(0.0f, kTwoPi);
		const Vec3 Base = Vec3(std::cos(A), std::sin(A), 0.0f) * R.Range(0.0f, 10.0f);
		const float H = R.Range(10.0f, 22.0f);
		const Vec3 Head = Base + Vec3(R.Signed() * 2.0f, R.Signed() * 2.0f, H);
		std::vector<PathPoint> Stem = {{Base, 0.35f, WithAlpha(kStem, 0.0f)}, {Head, 0.25f, WithAlpha(kStem, 0.8f)}};
		TubeOptions Opts;
		Opts.Sides = 3;
		Opts.bCapEnd = false;
		AppendTube(Out.Foliage, Stem, Opts);
		for (int P = 0; P < 5; ++P)
		{
			const float PA = kTwoPi * static_cast<float>(P) / 5.0f;
			const Vec3 Dir(std::cos(PA), std::sin(PA), 0.3f);
			AppendLeaf(Out.Foliage, Head, Dir, Vec3(0, 0, 1), 2.6f, 1.8f, -0.1f, Petal, Petal * 1.1f, 0.9f, 1.0f);
		}
	}
}

void BuildPebble(PropMeshSet& Out, Rng& R, uint32_t Seed)
{
	const float S = R.Range(4.0f, 10.0f);
	BuildBoulder(Out.Surface, R, Seed, Vec3(S, S * R.Range(0.7f, 1.0f), S * 0.6f), false, Vec3(0, 0, -S * 0.2f));
}

void BuildBroadleafTree(PropMeshSet& Out, Rng& R, uint32_t Seed, bool bLowDetail)
{
	const float Height = R.Range(1300.0f, 2000.0f);
	const float BaseR = R.Range(30.0f, 46.0f);
	std::vector<PathPoint> Trunk;
	const float Lean = R.Range(0.0f, kTwoPi);
	for (int I = 0; I <= 7; ++I)
	{
		const float T = static_cast<float>(I) / 7.0f;
		const float Flare = 1.0f + 0.7f * std::exp(-T * 14.0f);
		const float Bend = 45.0f * T * T;
		Trunk.push_back({Vec3(std::cos(Lean) * Bend + std::sin(T * 4.0f) * 12.0f, std::sin(Lean) * Bend, Height * 0.62f * T - 20.0f),
			BaseR * Lerp(1.0f, 0.45f, T) * Flare, LerpColor(kBark * 0.75f, kBark * 1.05f, T)});
	}
	TubeOptions Opts;
	Opts.Sides = bLowDetail ? 6 : 9;
	Opts.RadiusNoise = 0.12f;
	Opts.NoiseFrequency = 0.02f;
	Opts.NoiseSeed = Seed;
	AppendTube(Out.Surface, Trunk, Opts);
	const Vec3 Top = Trunk.back().Position;

	const Color Dark(0.05f, 0.14f, 0.05f, 0.25f);
	const Color Lit(0.22f, 0.38f, 0.12f, 0.25f);
	const Color Warm(0.34f, 0.40f, 0.14f, 0.3f);
	// Canopy masses at the end of main limbs; each limb is a real branch so the crown reads as a tree.
	const int Limbs = R.RangeInt(5, 7);
	for (int I = 0; I <= Limbs; ++I)
	{
		const bool bCrown = I == Limbs;
		const float A = kTwoPi * static_cast<float>(I) / static_cast<float>(Limbs) + R.Range(-0.4f, 0.4f);
		const float Reach = bCrown ? 0.0f : R.Range(170.0f, 330.0f);
		const float StartT = bCrown ? 1.0f : R.Range(0.7f, 0.95f);
		const Vec3 Start = LerpV(Trunk[5].Position, Top, (StartT - 0.7f) / 0.3f);
		const Vec3 End = Top + Vec3(std::cos(A) * Reach, std::sin(A) * Reach, bCrown ? 320.0f : R.Range(60.0f, 260.0f));
		if (!bCrown && !bLowDetail)
		{
			std::vector<PathPoint> Limb = {{Start, BaseR * 0.32f, kBark}, {LerpV(Start, End, 0.55f) + Vec3(0, 0, 40.0f), BaseR * 0.2f, kBark},
				{End, BaseR * 0.1f, kBark}};
			TubeOptions LimbOpts;
			LimbOpts.Sides = 5;
			AppendTube(Out.Surface, Limb, LimbOpts);
		}
		const float Rad = R.Range(230.0f, 340.0f) * (bCrown ? 1.15f : 1.0f);
		const uint32_t BSeed = Seed + static_cast<uint32_t>(I) * 13u;
		AppendEllipsoid(Out.Foliage, End, Vec3(Rad, Rad, Rad * 0.72f), bLowDetail ? 1 : 2, 0.28f, BSeed,
			[BSeed, Dark, Lit, Warm](const Vec3& Dir, const Vec3& P)
			{
				const float N = Fbm3(P * 0.004f, 2, BSeed);
				Color C = LerpColor(Dark, Lit, Clamp01(Dir.Z * 0.6f + 0.35f + N * 0.6f));
				return LerpColor(C, Warm, Clamp01(N * 1.5f - 0.2f) * 0.5f);
			});
		if (bLowDetail)
		{
			continue;
		}
		// Leaf-clump fringe: large leaf shapes poking out of the mass break up the smooth silhouette.
		const int Fringe = 22;
		for (int F = 0; F < Fringe; ++F)
		{
			Vec3 Dir = R.InUnitSphere();
			Dir.Z = std::fabs(Dir.Z) * 0.8f - 0.15f;
			Dir = Dir.Normalized();
			const Vec3 Base = End + Mul(Dir, Vec3(Rad, Rad, Rad * 0.72f)) * 0.82f;
			const Vec3 Up = (Dir + Vec3(0, 0, 0.8f)).Normalized();
			const Color C = LerpColor(Dark, Lit, R.Range(0.35f, 1.0f));
			AppendLeaf(Out.Foliage, Base, (Dir + R.InUnitSphere() * 0.4f).Normalized(), Up, R.Range(80.0f, 130.0f), R.Range(45.0f, 70.0f),
				0.3f, C, LerpColor(C, Warm, 0.4f), 0.25f, 0.45f);
		}
	}
}

void BuildConiferTree(PropMeshSet& Out, Rng& R, uint32_t Seed, bool bLowDetail)
{
	const float Height = R.Range(1600.0f, 2500.0f);
	const float BaseR = R.Range(24.0f, 36.0f);
	std::vector<PathPoint> Trunk = {{Vec3(0, 0, -20.0f), BaseR * 1.5f, kBark * 0.7f},
		{Vec3(0, 0, Height * 0.3f), BaseR, kBark * 0.8f}, {Vec3(0, 0, Height * 0.95f), BaseR * 0.2f, kBark}};
	TubeOptions Opts;
	Opts.Sides = 8;
	Opts.RadiusNoise = 0.1f;
	Opts.NoiseFrequency = 0.03f;
	Opts.NoiseSeed = Seed;
	AppendTube(Out.Surface, Trunk, Opts);
	const int Tiers = R.RangeInt(6, 8);
	for (int I = 0; I < Tiers; ++I)
	{
		const float T = static_cast<float>(I) / static_cast<float>(Tiers);
		const float Z0 = Lerp(Height * 0.2f, Height * 0.84f, T);
		const float TierH = Height * 0.24f * Lerp(1.0f, 0.6f, T);
		const float TierR = Lerp(Height * 0.2f, Height * 0.055f, T) * R.Range(0.9f, 1.1f);
		Transform Xf;
		Xf.Translation = Vec3(0, 0, Z0);
		Xf.YawRadians = R.Range(0.0f, kTwoPi);
		const Color Dark(0.03f, 0.10f, 0.07f, 0.2f);
		const Color Lit(0.10f, 0.25f, 0.14f, 0.2f);
		const size_t First = Out.Foliage.VertexCount();
		const size_t FirstIndex = Out.Foliage.Indices.size();
		// Drooping skirt: the outer rim hangs below the attachment point like real fir branches.
		AppendLathe(Out.Foliage,
			{{TierR * 0.2f, TierH * 0.05f}, {TierR, -TierH * 0.12f}, {TierR * 0.8f, TierH * 0.08f}, {TierR * 0.45f, TierH * 0.5f}, {0.0f, TierH}},
			{Dark, Dark, LerpColor(Dark, Lit, 0.6f), Lit, Lit}, bLowDetail ? 8 : 14, Xf);
		// Jagged, uneven branch tips: push rim vertices in/out with angular noise.
		const uint32_t TierSeed = Seed + static_cast<uint32_t>(I) * 31u;
		for (size_t V = First; V < Out.Foliage.VertexCount(); ++V)
		{
			Vec3& P = Out.Foliage.Positions[V];
			const Vec3 Local = P - Xf.Translation;
			const float Radial = std::sqrt(Local.X * Local.X + Local.Y * Local.Y);
			if (Radial < 1.0f)
			{
				continue;
			}
			const float Ang = std::atan2(Local.Y, Local.X);
			const float Jag = 0.22f * ValueNoise2(std::cos(Ang) * 3.0f, std::sin(Ang) * 3.0f, TierSeed) +
				0.12f * std::sin(Ang * 9.0f + static_cast<float>(I));
			const float K = 1.0f + Jag * Clamp01(Radial / TierR);
			P = Xf.Translation + Vec3(Local.X * K, Local.Y * K, Local.Z - Jag * TierH * 0.15f);
		}
		Out.Foliage.RecomputeNormals(FirstIndex);
	}
}
} // namespace PropInternal

PropMeshSet BuildPropMeshes(PropKind Kind, const PropBuildContext& Context)
{
	using namespace PropInternal;
	PropMeshSet Out;
	Rng R(Context.Seed);
	float MinSelect = 35.0f;
	switch (Kind)
	{
	case PropKind::Sunpetal: BuildSunpetal(Out, R); break;
	case PropKind::Dewfern: BuildDewfern(Out, R); break;
	case PropKind::Thornberry: BuildThornberry(Out, R); break;
	case PropKind::Glowcap: BuildMushroomCluster(Out, R, true); break;
	case PropKind::Puffball: BuildMushroomCluster(Out, R, false); break;
	case PropKind::MossyBoulder:
		BuildBoulder(Out.Surface, R, Context.Seed, Vec3(R.Range(70.0f, 105.0f), R.Range(60.0f, 85.0f), R.Range(45.0f, 65.0f)), false,
			Vec3(0, 0, 0));
		break;
	case PropKind::VeinedBoulder:
		BuildBoulder(Out.Surface, R, Context.Seed, Vec3(R.Range(75.0f, 95.0f), R.Range(60.0f, 75.0f), R.Range(55.0f, 70.0f)), true,
			Vec3(0, 0, 0));
		// Amber mineral glints breaking the surface.
		for (int I = 0; I < 4; ++I)
		{
			const float A = R.Range(0.0f, kTwoPi);
			const Vec3 At(std::cos(A) * 55.0f, std::sin(A) * 45.0f, R.Range(10.0f, 40.0f));
			BuildCrystalPrism(Out.Emissive, At, (At - Vec3(0, 0, 20.0f)).Normalized(), 14.0f, 2.6f, Color(0.9f, 0.45f, 0.1f),
				Color(1.0f, 0.8f, 0.4f));
		}
		break;
	case PropKind::Crystal: BuildCrystalCluster(Out, R, Context.Seed); break;
	case PropKind::Pond: BuildWaterBody(Out, R, Context, false); break;
	case PropKind::Spring: BuildWaterBody(Out, R, Context, true); break;
	case PropKind::FallenLog: BuildFallenLog(Out, R, Context.Seed); break;
	case PropKind::SeedPod: BuildSeedPod(Out, R); MinSelect = 40.0f; break;
	case PropKind::LeyMote: BuildLeyMote(Out, R); MinSelect = 45.0f; break;
	case PropKind::Hare: BuildHareMeshes(Out, Context.Seed); MinSelect = 45.0f; break;
	case PropKind::Glowmoth: BuildGlowmothMeshes(Out, Context.Seed); MinSelect = 40.0f; break;
	case PropKind::Count: break;
	}
	Out.ComputeSelection(MinSelect);
	return Out;
}

PropMeshSet BuildDecorMeshes(DecorKind Kind, uint32_t Seed, bool bLowDetail)
{
	using namespace PropInternal;
	PropMeshSet Out;
	Rng R(Seed);
	switch (Kind)
	{
	case DecorKind::GrassClump: BuildGrassClump(Out, R); break;
	case DecorKind::TinyFlowers: BuildTinyFlowers(Out, R); break;
	case DecorKind::Pebble: BuildPebble(Out, R, Seed); break;
	case DecorKind::SmallFern:
		for (int I = 0; I < 5; ++I)
		{
			BuildFrond(Out.Foliage, R, Vec3(0, 0, 0), kTwoPi * static_cast<float>(I) / 5.0f + R.Signed() * 0.3f, R.Range(22.0f, 34.0f),
				LerpColor(kLeafDeep, kLeafMid, R.Next01()), 4);
		}
		break;
	case DecorKind::BroadleafTree: BuildBroadleafTree(Out, R, Seed, bLowDetail); break;
	case DecorKind::ConiferTree: BuildConiferTree(Out, R, Seed, bLowDetail); break;
	case DecorKind::Count: break;
	}
	Out.ComputeSelection(10.0f);
	return Out;
}
} // namespace TreeCore
