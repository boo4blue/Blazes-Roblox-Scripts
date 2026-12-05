// Procedural meshes for interactive props, creatures and decorative scenery.
// All meshes are in local space with the ground contact point at the origin.
#pragma once

#include "PropTypes.h"

namespace TreeCore
{
PropMeshSet BuildPropMeshes(PropKind Kind, const PropBuildContext& Context);
// bLowDetail = distant variant (static LOD chosen by distance from the sapling).
PropMeshSet BuildDecorMeshes(DecorKind Kind, uint32_t Seed, bool bLowDetail = false);
} // namespace TreeCore
