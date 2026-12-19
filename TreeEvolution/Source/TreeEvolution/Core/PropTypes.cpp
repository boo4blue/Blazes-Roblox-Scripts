#include "PropTypes.h"

namespace TreeCore
{
const char* PropDefinitionId(PropKind Kind)
{
	switch (Kind)
	{
	case PropKind::Sunpetal: return "plant_sunpetal";
	case PropKind::Dewfern: return "plant_dewfern";
	case PropKind::Thornberry: return "plant_thornberry";
	case PropKind::Glowcap: return "mushroom_glowcap";
	case PropKind::Puffball: return "mushroom_puffball";
	case PropKind::MossyBoulder: return "rock_mossy";
	case PropKind::VeinedBoulder: return "rock_veined";
	case PropKind::Crystal: return "crystal_azure";
	case PropKind::Pond: return "water_pond";
	case PropKind::Spring: return "water_spring";
	case PropKind::FallenLog: return "log_fallen";
	case PropKind::SeedPod: return "seed_windborne";
	case PropKind::LeyMote: return "resource_leymote";
	case PropKind::Hare: return "animal_hare";
	case PropKind::Glowmoth: return "animal_glowmoth";
	case PropKind::Count: break;
	}
	return "";
}

const char* PropKindName(PropKind Kind)
{
	switch (Kind)
	{
	case PropKind::Sunpetal: return "Sunpetal";
	case PropKind::Dewfern: return "Dewfern";
	case PropKind::Thornberry: return "Thornberry";
	case PropKind::Glowcap: return "Glowcap";
	case PropKind::Puffball: return "Puffball";
	case PropKind::MossyBoulder: return "MossyBoulder";
	case PropKind::VeinedBoulder: return "VeinedBoulder";
	case PropKind::Crystal: return "Crystal";
	case PropKind::Pond: return "Pond";
	case PropKind::Spring: return "Spring";
	case PropKind::FallenLog: return "FallenLog";
	case PropKind::SeedPod: return "SeedPod";
	case PropKind::LeyMote: return "LeyMote";
	case PropKind::Hare: return "Hare";
	case PropKind::Glowmoth: return "Glowmoth";
	case PropKind::Count: break;
	}
	return "Unknown";
}

bool IsCreature(PropKind Kind) { return Kind == PropKind::Hare || Kind == PropKind::Glowmoth; }

void PropMeshSet::ComputeSelection(float MinRadius)
{
	bool bAny = false;
	Vec3 Lo;
	Vec3 Hi;
	for (const MeshData* M : {&Surface, &Foliage, &Emissive, &Water, &WingLeft, &WingRight})
	{
		if (M->Positions.empty())
		{
			continue;
		}
		Vec3 MLo;
		Vec3 MHi;
		M->ComputeBounds(MLo, MHi);
		if (!bAny)
		{
			Lo = MLo;
			Hi = MHi;
			bAny = true;
		}
		else
		{
			Lo = Vec3(Min(Lo.X, MLo.X), Min(Lo.Y, MLo.Y), Min(Lo.Z, MLo.Z));
			Hi = Vec3(Max(Hi.X, MHi.X), Max(Hi.Y, MHi.Y), Max(Hi.Z, MHi.Z));
		}
	}
	if (!bAny)
	{
		SelectCenter = Vec3(0.0f, 0.0f, 0.0f);
		SelectRadius = MinRadius;
		return;
	}
	SelectCenter = (Lo + Hi) * 0.5f;
	const Vec3 Half = (Hi - Lo) * 0.5f;
	// Slightly smaller than the bounding sphere (meshes are rounded), but never below the finger minimum.
	SelectRadius = Max(MinRadius, Max(Half.X, Max(Half.Y, Half.Z)) * 0.95f);
}
} // namespace TreeCore
