#include "MeshBuilders.h"

#include "Noise.h"

#include <cmath>
#include <map>

namespace TreeCore
{
namespace MeshBuildersInternal
{
// Adds a triangle unless it has (near) zero area, e.g. where a lathe profile meets the axis.
void AddTriSafe(MeshData& Mesh, uint32_t A, uint32_t B, uint32_t C, const Vec3& Outward)
{
	const Vec3 N = FrontNormal(Mesh.Positions[A], Mesh.Positions[B], Mesh.Positions[C]);
	if (N.LengthSquared() > 1e-10f)
	{
		Mesh.AddTriangleOutward(A, B, C, Outward);
	}
}
} // namespace MeshBuildersInternal

void AppendTube(MeshData& Mesh, const std::vector<PathPoint>& Path, const TubeOptions& Options)
{
	const size_t Count = Path.size();
	if (Count < 2 || Options.Sides < 3)
	{
		return;
	}
	const int Sides = Options.Sides;

	// Tangents by central differences.
	std::vector<Vec3> Tangents(Count);
	for (size_t I = 0; I < Count; ++I)
	{
		const Vec3& Prev = Path[I == 0 ? 0 : I - 1].Position;
		const Vec3& Next = Path[I + 1 < Count ? I + 1 : I].Position;
		Tangents[I] = (Next - Prev).Normalized();
	}

	// Parallel-transport frames (projection method; adequate for smooth organic paths).
	std::vector<Vec3> FrameN(Count);
	std::vector<Vec3> FrameB(Count);
	FrameN[0] = AnyPerpendicular(Tangents[0]);
	for (size_t I = 0; I < Count; ++I)
	{
		if (I > 0)
		{
			const Vec3 Projected = FrameN[I - 1] - Tangents[I] * Dot(FrameN[I - 1], Tangents[I]);
			FrameN[I] = Projected.LengthSquared() > 1e-8f ? Projected.Normalized() : AnyPerpendicular(Tangents[I]);
		}
		FrameB[I] = Cross(Tangents[I], FrameN[I]).Normalized();
	}

	const uint32_t RingStride = static_cast<uint32_t>(Sides + 1);
	const uint32_t FirstRing = static_cast<uint32_t>(Mesh.VertexCount());
	float AccumLength = 0.0f;
	for (size_t I = 0; I < Count; ++I)
	{
		if (I > 0)
		{
			AccumLength += (Path[I].Position - Path[I - 1].Position).Length();
		}
		for (int J = 0; J <= Sides; ++J)
		{
			const float Angle = kTwoPi * static_cast<float>(J % Sides) / static_cast<float>(Sides);
			const Vec3 Dir = FrameN[I] * std::cos(Angle) + FrameB[I] * std::sin(Angle);
			float Radius = Path[I].Radius;
			if (Options.RadiusNoise > 0.0f)
			{
				const Vec3 Sample = Path[I].Position + Dir * Radius;
				Radius *= 1.0f + Options.RadiusNoise * ValueNoise3(Sample * Options.NoiseFrequency, Options.NoiseSeed);
			}
			const Vec2 UV(static_cast<float>(J) / static_cast<float>(Sides), AccumLength * Options.VPerCm);
			Mesh.AddVertex(Path[I].Position + Dir * Radius, Dir, UV, Path[I].Col);
		}
	}

	for (size_t I = 0; I + 1 < Count; ++I)
	{
		const Vec3 Mid = (Path[I].Position + Path[I + 1].Position) * 0.5f;
		for (int J = 0; J < Sides; ++J)
		{
			const uint32_t A = FirstRing + static_cast<uint32_t>(I) * RingStride + static_cast<uint32_t>(J);
			const uint32_t B = A + 1;
			const uint32_t C = A + RingStride + 1;
			const uint32_t D = A + RingStride;
			const Vec3 QuadCenter = (Mesh.Positions[A] + Mesh.Positions[B] + Mesh.Positions[C] + Mesh.Positions[D]) * 0.25f;
			const Vec3 Outward = QuadCenter - Mid;
			MeshBuildersInternal::AddTriSafe(Mesh, A, B, C, Outward);
			MeshBuildersInternal::AddTriSafe(Mesh, A, C, D, Outward);
		}
	}

	auto AddCap = [&](size_t RingIndex, const Vec3& Outward)
	{
		if (Path[RingIndex].Radius < 0.05f)
		{
			return; // Tube already tapers to a point.
		}
		const uint32_t Center = Mesh.AddVertex(Path[RingIndex].Position, Outward, Vec2(0.5f, 0.5f), Path[RingIndex].Col);
		const uint32_t RingStart = FirstRing + static_cast<uint32_t>(RingIndex) * RingStride;
		std::vector<uint32_t> CapRing;
		CapRing.reserve(static_cast<size_t>(Sides));
		for (int J = 0; J < Sides; ++J)
		{
			const uint32_t Src = RingStart + static_cast<uint32_t>(J);
			CapRing.push_back(Mesh.AddVertex(Mesh.Positions[Src], Outward, Mesh.UVs[Src], Mesh.Colors[Src]));
		}
		for (int J = 0; J < Sides; ++J)
		{
			MeshBuildersInternal::AddTriSafe(
				Mesh, Center, CapRing[static_cast<size_t>(J)], CapRing[static_cast<size_t>((J + 1) % Sides)], Outward);
		}
	};
	if (Options.bCapStart)
	{
		AddCap(0, -Tangents[0]);
	}
	if (Options.bCapEnd)
	{
		AddCap(Count - 1, Tangents[Count - 1]);
	}
}

void AppendLathe(MeshData& Mesh, const std::vector<Vec2>& Profile, const std::vector<Color>& ProfileColors, int Sides,
	const Transform& Xf)
{
	const size_t Rows = Profile.size();
	if (Rows < 2 || Sides < 3 || ProfileColors.size() != Rows)
	{
		return;
	}
	const uint32_t Stride = static_cast<uint32_t>(Sides + 1);
	const uint32_t First = static_cast<uint32_t>(Mesh.VertexCount());
	for (size_t K = 0; K < Rows; ++K)
	{
		const Vec2& Prev = Profile[K == 0 ? 0 : K - 1];
		const Vec2& Next = Profile[K + 1 < Rows ? K + 1 : K];
		const float DR = Next.X - Prev.X;
		const float DZ = Next.Y - Prev.Y;
		// Rotate the profile tangent by -90 degrees in the (radial, up) plane.
		float NR = DZ;
		float NZ = -DR;
		const float NL = std::sqrt(NR * NR + NZ * NZ);
		if (NL > 1e-8f)
		{
			NR /= NL;
			NZ /= NL;
		}
		else
		{
			NR = 0.0f;
			NZ = 1.0f;
		}
		for (int J = 0; J <= Sides; ++J)
		{
			const float Angle = kTwoPi * static_cast<float>(J % Sides) / static_cast<float>(Sides);
			const float C = std::cos(Angle);
			const float S = std::sin(Angle);
			const Vec3 LocalP(Profile[K].X * C, Profile[K].X * S, Profile[K].Y);
			const Vec3 LocalN(NR * C, NR * S, NZ);
			Mesh.AddVertex(Xf.ApplyPoint(LocalP), Xf.ApplyNormal(LocalN),
				Vec2(static_cast<float>(J) / static_cast<float>(Sides), static_cast<float>(K) / static_cast<float>(Rows - 1)),
				ProfileColors[K]);
		}
	}
	for (size_t K = 0; K + 1 < Rows; ++K)
	{
		for (int J = 0; J < Sides; ++J)
		{
			const uint32_t A = First + static_cast<uint32_t>(K) * Stride + static_cast<uint32_t>(J);
			const uint32_t B = A + 1;
			const uint32_t C = A + Stride + 1;
			const uint32_t D = A + Stride;
			const Vec3 Outward = Mesh.Normals[A] + Mesh.Normals[B] + Mesh.Normals[C] + Mesh.Normals[D];
			MeshBuildersInternal::AddTriSafe(Mesh, A, B, C, Outward);
			MeshBuildersInternal::AddTriSafe(Mesh, A, C, D, Outward);
		}
	}
}

void AppendIcosphere(MeshData& Mesh, int Subdivisions, const std::function<Vec3(const Vec3&)>& PointFn,
	const std::function<Color(const Vec3&, const Vec3&)>& ColorFn)
{
	const float T = (1.0f + std::sqrt(5.0f)) * 0.5f;
	std::vector<Vec3> Dirs = {
		{-1, T, 0}, {1, T, 0}, {-1, -T, 0}, {1, -T, 0},
		{0, -1, T}, {0, 1, T}, {0, -1, -T}, {0, 1, -T},
		{T, 0, -1}, {T, 0, 1}, {-T, 0, -1}, {-T, 0, 1},
	};
	for (Vec3& D : Dirs)
	{
		D = D.Normalized();
	}
	std::vector<uint32_t> Faces = {
		0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11,
		1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
		3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9,
		4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
	};

	for (int Level = 0; Level < Subdivisions; ++Level)
	{
		std::map<uint64_t, uint32_t> MidCache;
		auto Midpoint = [&](uint32_t A, uint32_t B) -> uint32_t
		{
			const uint64_t Key = A < B ? (static_cast<uint64_t>(A) << 32) | B : (static_cast<uint64_t>(B) << 32) | A;
			const auto Found = MidCache.find(Key);
			if (Found != MidCache.end())
			{
				return Found->second;
			}
			Dirs.push_back(((Dirs[A] + Dirs[B]) * 0.5f).Normalized());
			const uint32_t NewIndex = static_cast<uint32_t>(Dirs.size() - 1);
			MidCache.emplace(Key, NewIndex);
			return NewIndex;
		};
		std::vector<uint32_t> NewFaces;
		NewFaces.reserve(Faces.size() * 4);
		for (size_t F = 0; F + 2 < Faces.size(); F += 3)
		{
			const uint32_t A = Faces[F];
			const uint32_t B = Faces[F + 1];
			const uint32_t C = Faces[F + 2];
			const uint32_t AB = Midpoint(A, B);
			const uint32_t BC = Midpoint(B, C);
			const uint32_t CA = Midpoint(C, A);
			const uint32_t Tris[12] = {A, AB, CA, B, BC, AB, C, CA, BC, AB, BC, CA};
			NewFaces.insert(NewFaces.end(), Tris, Tris + 12);
		}
		Faces.swap(NewFaces);
	}

	const uint32_t Base = static_cast<uint32_t>(Mesh.VertexCount());
	const size_t FirstIndex = Mesh.Indices.size();
	for (const Vec3& D : Dirs)
	{
		const Vec3 P = PointFn(D);
		Mesh.AddVertex(P, D, Vec2(D.X * 0.5f + 0.5f, D.Y * 0.5f + 0.5f), ColorFn(D, P));
	}
	for (size_t F = 0; F + 2 < Faces.size(); F += 3)
	{
		const Vec3 Outward = Dirs[Faces[F]] + Dirs[Faces[F + 1]] + Dirs[Faces[F + 2]];
		MeshBuildersInternal::AddTriSafe(Mesh, Base + Faces[F], Base + Faces[F + 1], Base + Faces[F + 2], Outward);
	}
	Mesh.RecomputeNormals(FirstIndex);
}

void AppendEllipsoid(MeshData& Mesh, const Vec3& Center, const Vec3& Radii, int Subdivisions, float NoiseAmount,
	uint32_t Seed, const std::function<Color(const Vec3&, const Vec3&)>& ColorFn)
{
	AppendIcosphere(
		Mesh, Subdivisions,
		[&](const Vec3& D)
		{
			const float N = NoiseAmount > 0.0f ? 1.0f + NoiseAmount * Fbm3(D * 1.7f, 3, Seed) : 1.0f;
			return Center + Mul(D, Radii) * N;
		},
		ColorFn);
}

void AppendLeaf(MeshData& Mesh, const Vec3& Base, const Vec3& Dir, const Vec3& Up, float Length, float Width, float Fold,
	const Color& BaseCol, const Color& TipCol, float WindBase, float WindTip)
{
	const Vec3 D = Dir.Normalized();
	// Re-orthogonalise Up against Dir so the leaf plane is well defined.
	Vec3 U = (Up - D * Dot(Up, D));
	U = U.LengthSquared() > 1e-8f ? U.Normalized() : AnyPerpendicular(D);
	const Vec3 Side = Cross(U, D).Normalized();

	const int Samples = 5;
	uint32_t Mid[Samples];
	uint32_t Left[Samples];
	uint32_t Right[Samples];
	const size_t FirstIndex = Mesh.Indices.size();
	for (int I = 0; I < Samples; ++I)
	{
		const float Tt = static_cast<float>(I) / static_cast<float>(Samples - 1);
		const Vec3 Center = Base + D * (Length * Tt) - U * (Length * 0.12f * Tt * Tt);
		const Color Col = WithAlpha(LerpColor(BaseCol, TipCol, Tt), Lerp(WindBase, WindTip, Tt));
		Mid[I] = Mesh.AddVertex(Center + U * (Fold * Width * 0.08f), U, Vec2(0.5f, Tt), Col);
		if (I == 0 || I == Samples - 1)
		{
			Left[I] = Right[I] = Mid[I];
			continue;
		}
		const float HalfWidth = Width * 0.5f * std::sin(kPi * std::pow(Tt, 0.75f));
		const Color EdgeCol = LerpColor(Col, Color(Col.R * 1.12f, Col.G * 1.1f, Col.B * 0.95f, Col.A), 0.5f);
		Left[I] = Mesh.AddVertex(Center + Side * HalfWidth - U * (Fold * HalfWidth), U, Vec2(0.0f, Tt), EdgeCol);
		Right[I] = Mesh.AddVertex(Center - Side * HalfWidth - U * (Fold * HalfWidth), U, Vec2(1.0f, Tt), EdgeCol);
	}
	for (int S = 0; S < Samples - 1; ++S)
	{
		MeshBuildersInternal::AddTriSafe(Mesh, Mid[S], Mid[S + 1], Left[S + 1], U);
		MeshBuildersInternal::AddTriSafe(Mesh, Mid[S], Left[S + 1], Left[S], U);
		MeshBuildersInternal::AddTriSafe(Mesh, Mid[S], Mid[S + 1], Right[S + 1], U);
		MeshBuildersInternal::AddTriSafe(Mesh, Mid[S], Right[S + 1], Right[S], U);
	}
	Mesh.RecomputeNormals(FirstIndex);
}

void AppendGrassBlade(MeshData& Mesh, const Vec3& Base, const Vec3& BendDir, float Height, float Width, float Bend,
	const Color& BaseCol, const Color& TipCol)
{
	const Vec3 Up(0.0f, 0.0f, 1.0f);
	const Vec3 Face = Vec3(BendDir.X, BendDir.Y, 0.0f).Normalized();
	const Vec3 Side = Cross(Up, Face).Normalized();
	auto Spine = [&](float Tt) { return Base + Up * (Height * Tt) + Face * (Bend * Height * Tt * Tt); };

	const Vec3 M = Spine(0.5f);
	const Vec3 Tip = Spine(1.0f);
	const Color MidCol = WithAlpha(LerpColor(BaseCol, TipCol, 0.5f), 0.3f);
	const uint32_t BL = Mesh.AddVertex(Base + Side * (Width * 0.5f), Face, Vec2(0.0f, 0.0f), WithAlpha(BaseCol, 0.0f));
	const uint32_t BR = Mesh.AddVertex(Base - Side * (Width * 0.5f), Face, Vec2(1.0f, 0.0f), WithAlpha(BaseCol, 0.0f));
	const uint32_t ML = Mesh.AddVertex(M + Side * (Width * 0.32f), Face, Vec2(0.0f, 0.5f), MidCol);
	const uint32_t MR = Mesh.AddVertex(M - Side * (Width * 0.32f), Face, Vec2(1.0f, 0.5f), MidCol);
	const uint32_t TT = Mesh.AddVertex(Tip, Face, Vec2(0.5f, 1.0f), WithAlpha(TipCol, 1.0f));
	const size_t FirstIndex = Mesh.Indices.size();
	MeshBuildersInternal::AddTriSafe(Mesh, BL, BR, MR, Face);
	MeshBuildersInternal::AddTriSafe(Mesh, BL, MR, ML, Face);
	MeshBuildersInternal::AddTriSafe(Mesh, ML, MR, TT, Face);
	Mesh.RecomputeNormals(FirstIndex);
}
} // namespace TreeCore
