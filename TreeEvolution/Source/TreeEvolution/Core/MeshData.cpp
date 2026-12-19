#include "MeshData.h"

#include <cmath>

namespace TreeCore
{
uint32_t MeshData::AddVertex(const Vec3& P, const Vec3& N, const Vec2& UV, const Color& C)
{
	Positions.push_back(P);
	Normals.push_back(N.Normalized());
	UVs.push_back(UV);
	Colors.push_back(C);
	return static_cast<uint32_t>(Positions.size() - 1);
}

void MeshData::AddTriangle(uint32_t A, uint32_t B, uint32_t C)
{
	Indices.push_back(A);
	Indices.push_back(B);
	Indices.push_back(C);
}

void MeshData::AddTriangleOutward(uint32_t A, uint32_t B, uint32_t C, const Vec3& Outward)
{
	const Vec3 N = FrontNormal(Positions[A], Positions[B], Positions[C]);
	if (Dot(N, Outward) >= 0.0f)
	{
		AddTriangle(A, B, C);
	}
	else
	{
		AddTriangle(A, C, B);
	}
}

void MeshData::AddQuadOutward(uint32_t A, uint32_t B, uint32_t C, uint32_t D, const Vec3& Outward)
{
	// Quad A-B-C-D in perimeter order.
	AddTriangleOutward(A, B, C, Outward);
	AddTriangleOutward(A, C, D, Outward);
}

void MeshData::Append(const MeshData& Other)
{
	const uint32_t Base = static_cast<uint32_t>(Positions.size());
	Positions.insert(Positions.end(), Other.Positions.begin(), Other.Positions.end());
	Normals.insert(Normals.end(), Other.Normals.begin(), Other.Normals.end());
	UVs.insert(UVs.end(), Other.UVs.begin(), Other.UVs.end());
	Colors.insert(Colors.end(), Other.Colors.begin(), Other.Colors.end());
	Indices.reserve(Indices.size() + Other.Indices.size());
	for (uint32_t I : Other.Indices)
	{
		Indices.push_back(I + Base);
	}
}

void MeshData::Append(const MeshData& Other, const Transform& Xf)
{
	const uint32_t Base = static_cast<uint32_t>(Positions.size());
	Positions.reserve(Positions.size() + Other.Positions.size());
	Normals.reserve(Normals.size() + Other.Normals.size());
	for (size_t I = 0; I < Other.Positions.size(); ++I)
	{
		Positions.push_back(Xf.ApplyPoint(Other.Positions[I]));
		Normals.push_back(Xf.ApplyNormal(Other.Normals[I]));
	}
	UVs.insert(UVs.end(), Other.UVs.begin(), Other.UVs.end());
	Colors.insert(Colors.end(), Other.Colors.begin(), Other.Colors.end());

	// A negative scale determinant mirrors the mesh, which would flip the winding.
	const bool bMirrored = (Xf.Scale.X * Xf.Scale.Y * Xf.Scale.Z) < 0.0f;
	Indices.reserve(Indices.size() + Other.Indices.size());
	for (size_t I = 0; I + 2 < Other.Indices.size(); I += 3)
	{
		Indices.push_back(Other.Indices[I] + Base);
		Indices.push_back(Other.Indices[I + (bMirrored ? 2 : 1)] + Base);
		Indices.push_back(Other.Indices[I + (bMirrored ? 1 : 2)] + Base);
	}
}

void MeshData::RecomputeNormals(size_t FirstIndex)
{
	std::vector<char> Touched(Positions.size(), 0);
	for (size_t I = FirstIndex; I < Indices.size(); ++I)
	{
		Touched[Indices[I]] = 1;
	}
	for (size_t V = 0; V < Positions.size(); ++V)
	{
		if (Touched[V])
		{
			Normals[V] = Vec3(0.0f, 0.0f, 0.0f);
		}
	}
	for (size_t I = FirstIndex; I + 2 < Indices.size(); I += 3)
	{
		const uint32_t A = Indices[I];
		const uint32_t B = Indices[I + 1];
		const uint32_t C = Indices[I + 2];
		const Vec3 N = FrontNormal(Positions[A], Positions[B], Positions[C]); // length = 2 * area
		Normals[A] += N;
		Normals[B] += N;
		Normals[C] += N;
	}
	for (size_t V = 0; V < Positions.size(); ++V)
	{
		if (Touched[V])
		{
			Normals[V] = Normals[V].Normalized();
		}
	}
}

bool MeshData::Validate(std::string& OutError) const
{
	const size_t N = Positions.size();
	if (Normals.size() != N || UVs.size() != N || Colors.size() != N)
	{
		OutError = "attribute array sizes differ";
		return false;
	}
	if (Indices.size() % 3 != 0)
	{
		OutError = "index count not a multiple of 3";
		return false;
	}
	for (uint32_t I : Indices)
	{
		if (I >= N)
		{
			OutError = "index out of range";
			return false;
		}
	}
	for (size_t V = 0; V < N; ++V)
	{
		const Vec3& P = Positions[V];
		if (!std::isfinite(P.X) || !std::isfinite(P.Y) || !std::isfinite(P.Z))
		{
			OutError = "non-finite position";
			return false;
		}
		const float L = Normals[V].Length();
		if (!std::isfinite(L) || std::fabs(L - 1.0f) > 1e-3f)
		{
			OutError = "normal not unit length";
			return false;
		}
	}
	for (size_t I = 0; I + 2 < Indices.size(); I += 3)
	{
		const Vec3 Nrm = FrontNormal(Positions[Indices[I]], Positions[Indices[I + 1]], Positions[Indices[I + 2]]);
		if (Nrm.LengthSquared() < 1e-12f)
		{
			OutError = "degenerate triangle";
			return false;
		}
	}
	return true;
}

void MeshData::ComputeBounds(Vec3& OutMin, Vec3& OutMax) const
{
	if (Positions.empty())
	{
		OutMin = OutMax = Vec3(0.0f, 0.0f, 0.0f);
		return;
	}
	OutMin = OutMax = Positions[0];
	for (const Vec3& P : Positions)
	{
		OutMin = Vec3(Min(OutMin.X, P.X), Min(OutMin.Y, P.Y), Min(OutMin.Z, P.Z));
		OutMax = Vec3(Max(OutMax.X, P.X), Max(OutMax.Y, P.Y), Max(OutMax.Z, P.Z));
	}
}

void MeshData::Clear()
{
	Positions.clear();
	Normals.clear();
	UVs.clear();
	Colors.clear();
	Indices.clear();
}
} // namespace TreeCore
