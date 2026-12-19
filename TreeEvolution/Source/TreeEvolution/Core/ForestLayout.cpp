#include "ForestLayout.h"

#include "Random.h"

#include <cmath>

namespace TreeCore
{
float PropFootprint(PropKind Kind)
{
	switch (Kind)
	{
	case PropKind::Sunpetal: return 40.0f;
	case PropKind::Dewfern: return 65.0f;
	case PropKind::Thornberry: return 70.0f;
	case PropKind::Glowcap: return 35.0f;
	case PropKind::Puffball: return 30.0f;
	case PropKind::MossyBoulder: return 110.0f;
	case PropKind::VeinedBoulder: return 100.0f;
	case PropKind::Crystal: return 70.0f;
	case PropKind::FallenLog: return 230.0f;
	case PropKind::SeedPod: return 25.0f;
	case PropKind::LeyMote: return 40.0f;
	case PropKind::Hare: return 40.0f;
	case PropKind::Glowmoth: return 20.0f;
	case PropKind::Pond:
	case PropKind::Spring:
	case PropKind::Count: break;
	}
	return 50.0f;
}

namespace LayoutInternal
{
struct Placer
{
	const LayoutParams& Params;
	ForestLayout& Layout;
	Rng& R;

	bool Blocked(float X, float Y, float Radius) const
	{
		if (std::sqrt(X * X + Y * Y) < Params.SaplingKeepOut + Radius)
		{
			return true;
		}
		for (const Placement& P : Layout.Props)
		{
			const float DX = P.Position.X - X;
			const float DY = P.Position.Y - Y;
			if (DX * DX + DY * DY < (P.Radius + Radius + 30.0f) * (P.Radius + Radius + 30.0f))
			{
				return true;
			}
		}
		return false;
	}

	bool InPond(float X, float Y, float Margin) const
	{
		for (const PondShape& Pond : Layout.Terrain.Ponds)
		{
			const float DX = Pond.Center.X - X;
			const float DY = Pond.Center.Y - Y;
			if (DX * DX + DY * DY < (Pond.Radius + Margin) * (Pond.Radius + Margin))
			{
				return true;
			}
		}
		return false;
	}

	// Places one prop in the ring [MinDist, MaxDist]; returns false if no free spot was found.
	bool Place(PropKind Kind, float MinDist, float MaxDist, float HeightOffset = 0.0f)
	{
		const float Radius = PropFootprint(Kind);
		for (int Attempt = 0; Attempt < 80; ++Attempt)
		{
			const float A = R.Range(0.0f, kTwoPi);
			// sqrt for uniform area density.
			const float D = std::sqrt(R.Range(MinDist * MinDist, MaxDist * MaxDist));
			const float X = std::cos(A) * D;
			const float Y = std::sin(A) * D;
			if (Blocked(X, Y, Radius) || InPond(X, Y, Radius + 40.0f))
			{
				continue;
			}
			Placement P;
			P.Kind = Kind;
			P.Position = Vec3(X, Y, TerrainHeight(Layout.Terrain, X, Y) + HeightOffset);
			P.Yaw = R.Range(0.0f, kTwoPi);
			P.Radius = Radius;
			P.Seed = R.NextU32();
			Layout.Props.push_back(P);
			return true;
		}
		return false;
	}

	void PlaceMany(PropKind Kind, int Count, float MinDist, float MaxDist, float HeightOffset = 0.0f)
	{
		for (int I = 0; I < Count; ++I)
		{
			Place(Kind, MinDist, MaxDist, HeightOffset);
		}
	}

	// Places near an existing point (e.g. ferns by the pond).
	void PlaceNear(PropKind Kind, const Vec2& Center, float MinDist, float MaxDist)
	{
		const float Radius = PropFootprint(Kind);
		for (int Attempt = 0; Attempt < 60; ++Attempt)
		{
			const float A = R.Range(0.0f, kTwoPi);
			const float D = R.Range(MinDist, MaxDist);
			const float X = Center.X + std::cos(A) * D;
			const float Y = Center.Y + std::sin(A) * D;
			if (Blocked(X, Y, Radius) || InPond(X, Y, Radius * 0.6f))
			{
				continue;
			}
			Placement P;
			P.Kind = Kind;
			P.Position = Vec3(X, Y, TerrainHeight(Layout.Terrain, X, Y));
			P.Yaw = R.Range(0.0f, kTwoPi);
			P.Radius = Radius;
			P.Seed = R.NextU32();
			Layout.Props.push_back(P);
			return;
		}
	}
};
} // namespace LayoutInternal

ForestLayout GenerateForestLayout(const LayoutParams& Params, const TerrainParams& BaseTerrain)
{
	ForestLayout Layout;
	Layout.Terrain = BaseTerrain;
	Layout.Terrain.Ponds.clear();
	Rng R(Params.Seed);

	// ---- Water first: everything else avoids it.
	const float PondAngle = R.Range(0.0f, kTwoPi);
	const float PondDist = R.Range(760.0f, 940.0f);
	PondShape Pond;
	Pond.Center = Vec2(std::cos(PondAngle) * PondDist, std::sin(PondAngle) * PondDist);
	Pond.Radius = Params.PondRadius;
	Pond.Depth = 70.0f;
	const float SpringAngle = PondAngle + R.Range(1.9f, 2.6f) * (R.Chance(0.5f) ? 1.0f : -1.0f);
	const float SpringDist = R.Range(1100.0f, 1250.0f);
	PondShape Spring;
	Spring.Center = Vec2(std::cos(SpringAngle) * SpringDist, std::sin(SpringAngle) * SpringDist);
	Spring.Radius = Params.SpringRadius;
	Spring.Depth = 40.0f;
	Layout.Terrain.Ponds = {Pond, Spring};

	for (const PondShape& Water : Layout.Terrain.Ponds)
	{
		Placement P;
		P.Kind = (&Water == &Layout.Terrain.Ponds[0]) ? PropKind::Pond : PropKind::Spring;
		P.Position = Vec3(Water.Center.X, Water.Center.Y, PondWaterLevel(Layout.Terrain, Water));
		P.Yaw = 0.0f;
		P.Radius = Water.Radius; // water surface radius (BuildPropMeshes uses it)
		P.Seed = R.NextU32();
		Layout.Props.push_back(P);
	}

	LayoutInternal::Placer Placer{Params, Layout, R};
	const float Inner = Params.InnerPropRadius;

	// Big landmarks first so smaller props fill around them.
	Placer.Place(PropKind::FallenLog, 800.0f, Inner);
	Placer.PlaceMany(PropKind::FallenLog, Params.FallenLogs - 1, Params.EdgePropMin, Params.EdgePropMax);
	Placer.PlaceMany(PropKind::Crystal, Params.Crystals - 1, 450.0f, Inner);
	Placer.Place(PropKind::Crystal, Params.EdgePropMin, Params.EdgePropMax);
	Placer.PlaceMany(PropKind::MossyBoulder, Params.MossyBoulders, 500.0f, Inner);
	Placer.PlaceMany(PropKind::VeinedBoulder, Params.VeinedBoulders, 500.0f, Inner);
	Placer.PlaceMany(PropKind::Thornberry, Params.Thornberries, 400.0f, Inner);

	// Ferns gather around the water.
	for (int I = 0; I < Params.Dewferns; ++I)
	{
		const PondShape& Near = Layout.Terrain.Ponds[static_cast<size_t>(I % 2)];
		Placer.PlaceNear(PropKind::Dewfern, Near.Center, Near.Radius * 1.25f, Near.Radius * 1.25f + 160.0f);
	}
	Placer.PlaceMany(PropKind::Sunpetal, Params.Sunpetals, 300.0f, Inner);
	Placer.PlaceMany(PropKind::Glowcap, Params.Glowcaps, 350.0f, Inner);
	Placer.PlaceMany(PropKind::Puffball, Params.Puffballs, 350.0f, Inner);
	Placer.PlaceMany(PropKind::SeedPod, Params.SeedPods, 280.0f, Inner);
	Placer.PlaceMany(PropKind::LeyMote, Params.LeyMotes, 400.0f, Inner);
	Placer.PlaceMany(PropKind::Hare, Params.Hares, 500.0f, Inner);

	// Moths hover around the sunpetals (or anywhere if there are none).
	std::vector<Vec3> FlowerSpots;
	for (const Placement& P : Layout.Props)
	{
		if (P.Kind == PropKind::Sunpetal)
		{
			FlowerSpots.push_back(P.Position);
		}
	}
	for (int I = 0; I < Params.Glowmoths; ++I)
	{
		Vec3 Anchor = FlowerSpots.empty() ? Vec3(R.Signed() * 600.0f, R.Signed() * 600.0f, 0.0f)
										  : FlowerSpots[static_cast<size_t>(I) % FlowerSpots.size()];
		Anchor = Anchor + Vec3(R.Signed() * 80.0f, R.Signed() * 80.0f, 0.0f);
		Placement P;
		P.Kind = PropKind::Glowmoth;
		P.Position = Vec3(Anchor.X, Anchor.Y, TerrainHeight(Layout.Terrain, Anchor.X, Anchor.Y) + R.Range(90.0f, 150.0f));
		P.Yaw = R.Range(0.0f, kTwoPi);
		P.Radius = PropFootprint(PropKind::Glowmoth);
		P.Seed = R.NextU32();
		Layout.Props.push_back(P);
	}

	// ---- Decoration.
	auto AddDecor = [&](DecorKind Kind, float X, float Y, float Scale)
	{
		DecorInstance D;
		D.Kind = Kind;
		D.Position = Vec3(X, Y, TerrainHeight(Layout.Terrain, X, Y) - 1.0f);
		D.Yaw = R.Range(0.0f, kTwoPi);
		D.Scale = Scale;
		D.Seed = R.NextU32();
		Layout.Decor.push_back(D);
	};
	auto DecorBlocked = [&](float X, float Y, float SaplingClear, float PropScale) -> bool
	{
		if (X * X + Y * Y < SaplingClear * SaplingClear || Placer.InPond(X, Y, 10.0f))
		{
			return true;
		}
		for (const Placement& P : Layout.Props)
		{
			if (IsCreature(P.Kind) || P.Kind == PropKind::LeyMote || P.Kind == PropKind::Pond || P.Kind == PropKind::Spring)
			{
				continue;
			}
			const float DX = P.Position.X - X;
			const float DY = P.Position.Y - Y;
			const float Rad = P.Radius * PropScale;
			if (DX * DX + DY * DY < Rad * Rad)
			{
				return true;
			}
		}
		return false;
	};

	const float GrassExtent = Params.ForestInnerRadius * 1.15f;
	for (int I = 0, Placed = 0; I < Params.GrassClumps * 4 && Placed < Params.GrassClumps; ++I)
	{
		const float X = R.Signed() * GrassExtent;
		const float Y = R.Signed() * GrassExtent;
		const float D = std::sqrt(X * X + Y * Y);
		// Lush meadow in the clearing, thinning out under the canopy.
		const float Keep = 1.0f - SmoothStep(Inner * 0.85f, GrassExtent, D) * 0.9f;
		if (D > GrassExtent || !R.Chance(Keep) || DecorBlocked(X, Y, 75.0f, 0.75f))
		{
			continue;
		}
		AddDecor(DecorKind::GrassClump, X, Y, R.Range(0.8f, 1.3f));
		++Placed;
	}
	for (int I = 0, Placed = 0; I < Params.TinyFlowerPatches * 4 && Placed < Params.TinyFlowerPatches; ++I)
	{
		const float A = R.Range(0.0f, kTwoPi);
		const float D = std::sqrt(R.Range(150.0f * 150.0f, Inner * Inner));
		const float X = std::cos(A) * D;
		const float Y = std::sin(A) * D;
		if (DecorBlocked(X, Y, 120.0f, 0.9f))
		{
			continue;
		}
		AddDecor(DecorKind::TinyFlowers, X, Y, R.Range(0.8f, 1.2f));
		++Placed;
	}
	for (int I = 0, Placed = 0; I < Params.Pebbles * 4 && Placed < Params.Pebbles; ++I)
	{
		float X;
		float Y;
		if (R.Chance(0.5f))
		{
			const PondShape& Near = Layout.Terrain.Ponds[static_cast<size_t>(R.RangeInt(0, 1))];
			const float A = R.Range(0.0f, kTwoPi);
			const float D = Near.Radius * R.Range(1.1f, 1.6f);
			X = Near.Center.X + std::cos(A) * D;
			Y = Near.Center.Y + std::sin(A) * D;
		}
		else
		{
			X = R.Signed() * GrassExtent * 0.9f;
			Y = R.Signed() * GrassExtent * 0.9f;
		}
		if (DecorBlocked(X, Y, 90.0f, 0.9f))
		{
			continue;
		}
		AddDecor(DecorKind::Pebble, X, Y, R.Range(0.7f, 1.6f));
		++Placed;
	}
	for (int I = 0, Placed = 0; I < Params.SmallFerns * 4 && Placed < Params.SmallFerns; ++I)
	{
		const float A = R.Range(0.0f, kTwoPi);
		const float D = R.Range(Inner * 0.8f, Params.ForestInnerRadius * 1.5f);
		const float X = std::cos(A) * D;
		const float Y = std::sin(A) * D;
		if (DecorBlocked(X, Y, 200.0f, 0.9f))
		{
			continue;
		}
		AddDecor(DecorKind::SmallFern, X, Y, R.Range(0.9f, 1.5f));
		++Placed;
	}

	// Forest wall: broadleaf trees closer in, conifers deeper. Simple dart-throwing for spacing.
	std::vector<Vec2> TreeSpots;
	auto PlaceTrees = [&](DecorKind Kind, int Count, float MinR, float MaxR, float Spacing)
	{
		for (int I = 0, Placed = 0; I < Count * 30 && Placed < Count; ++I)
		{
			const float A = R.Range(0.0f, kTwoPi);
			const float D = std::sqrt(R.Range(MinR * MinR, MaxR * MaxR));
			const Vec2 P(std::cos(A) * D, std::sin(A) * D);
			bool bTooClose = Placer.InPond(P.X, P.Y, 200.0f);
			for (size_t T = 0; T < TreeSpots.size() && !bTooClose; ++T)
			{
				bTooClose = (TreeSpots[T] - P).LengthSquared() < Spacing * Spacing;
			}
			if (bTooClose || DecorBlocked(P.X, P.Y, MinR, 1.5f))
			{
				continue;
			}
			TreeSpots.push_back(P);
			AddDecor(Kind, P.X, P.Y, R.Range(0.85f, 1.15f));
			++Placed;
		}
	};
	PlaceTrees(DecorKind::BroadleafTree, Params.BroadleafTrees, Params.ForestInnerRadius, Params.ForestOuterRadius * 0.75f, 380.0f);
	PlaceTrees(DecorKind::ConiferTree, Params.ConiferTrees, Params.ForestInnerRadius * 1.3f, Params.ForestOuterRadius, 330.0f);
	return Layout;
}
} // namespace TreeCore
