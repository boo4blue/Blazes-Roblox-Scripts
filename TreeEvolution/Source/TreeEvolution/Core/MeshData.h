// Plain triangle mesh used by every procedural generator.
//
// Winding convention = Unreal's front-face convention: for triangle (A, B, C) the outward
// (front) normal points along Cross(C - A, B - A). Use AddTriangleOutward() when unsure.
#pragma once

#include "TreeMath.h"

#include <cstdint>
#include <string>
#include <vector>

namespace TreeCore
{
struct MeshData
{
	std::vector<Vec3> Positions;
	std::vector<Vec3> Normals;
	std::vector<Vec2> UVs;
	std::vector<Color> Colors;
	std::vector<uint32_t> Indices;

	uint32_t AddVertex(const Vec3& P, const Vec3& N, const Vec2& UV, const Color& C);
	void AddTriangle(uint32_t A, uint32_t B, uint32_t C);
	// Adds the triangle, flipping the order if needed so its front normal agrees with Outward.
	void AddTriangleOutward(uint32_t A, uint32_t B, uint32_t C, const Vec3& Outward);
	void AddQuadOutward(uint32_t A, uint32_t B, uint32_t C, uint32_t D, const Vec3& Outward);

	void Append(const MeshData& Other);
	void Append(const MeshData& Other, const Transform& Xf);

	// Area-weighted smooth normals for every vertex referenced by Indices[FirstIndex...].
	void RecomputeNormals(size_t FirstIndex = 0);

	size_t VertexCount() const { return Positions.size(); }
	size_t TriangleCount() const { return Indices.size() / 3; }
	bool IsEmpty() const { return Indices.empty(); }

	// Checks array sizes, index bounds, NaNs, unit normals and degenerate triangles.
	bool Validate(std::string& OutError) const;
	void ComputeBounds(Vec3& OutMin, Vec3& OutMax) const;
	void Clear();
};

// Front-facing normal of a triangle under the convention above (not normalized).
inline Vec3 FrontNormal(const Vec3& A, const Vec3& B, const Vec3& C) { return Cross(C - A, B - A); }
} // namespace TreeCore
