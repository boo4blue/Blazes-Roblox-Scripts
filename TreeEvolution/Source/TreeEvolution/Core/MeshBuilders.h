// Reusable primitive builders shared by the sapling, prop, creature and terrain generators.
#pragma once

#include "MeshData.h"

#include <cstdint>
#include <functional>
#include <vector>

namespace TreeCore
{
struct PathPoint
{
	Vec3 Position;
	float Radius = 1.0f;
	Color Col;
};

struct TubeOptions
{
	int Sides = 8;
	bool bCapStart = false;
	bool bCapEnd = true;
	// Fractional radius jitter from 3D noise (0 = perfectly round). Gives bark an organic outline.
	float RadiusNoise = 0.0f;
	float NoiseFrequency = 0.08f;
	uint32_t NoiseSeed = 1;
	// UV V coordinate per centimetre along the path.
	float VPerCm = 0.02f;
};

// Sweeps a circle along a path using parallel-transport frames (no twisting).
void AppendTube(MeshData& Mesh, const std::vector<PathPoint>& Path, const TubeOptions& Options);

// Revolves a profile of (radius, z) pairs around +Z. Order the profile bottom -> top along the
// OUTSIDE of the surface; the outward side is then derived from the profile direction.
void AppendLathe(MeshData& Mesh, const std::vector<Vec2>& Profile, const std::vector<Color>& ProfileColors, int Sides,
	const Transform& Xf);

// Subdivided icosahedron. PointFn maps a unit direction to the final local position; ColorFn
// colours each vertex from (unit direction, final position). Normals are recomputed smoothly.
void AppendIcosphere(MeshData& Mesh, int Subdivisions, const std::function<Vec3(const Vec3&)>& PointFn,
	const std::function<Color(const Vec3&, const Vec3&)>& ColorFn);

// Noisy ellipsoid built on AppendIcosphere. ColorFn receives (unit direction, final position).
void AppendEllipsoid(MeshData& Mesh, const Vec3& Center, const Vec3& Radii, int Subdivisions, float NoiseAmount,
	uint32_t Seed, const std::function<Color(const Vec3&, const Vec3&)>& ColorFn);

// Single leaf blade: Base = petiole attachment, Dir = tip direction, Up = leaf face normal.
// Fold lowers the leaf edges along -Up (as a fraction of the half-width). Alpha in colours = wind weight.
void AppendLeaf(MeshData& Mesh, const Vec3& Base, const Vec3& Dir, const Vec3& Up, float Length, float Width, float Fold,
	const Color& BaseCol, const Color& TipCol, float WindBase, float WindTip);

// Tapered, bent grass blade (5 vertices, 3 triangles). Bend direction is horizontal (unit).
void AppendGrassBlade(MeshData& Mesh, const Vec3& Base, const Vec3& BendDir, float Height, float Width, float Bend,
	const Color& BaseCol, const Color& TipCol);
} // namespace TreeCore
