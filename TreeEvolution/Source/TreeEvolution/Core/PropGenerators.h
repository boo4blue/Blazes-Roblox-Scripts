// Procedural meshes for interactive props, creatures and decorative scenery.
// All meshes are in local space with the ground contact point at the origin.
#pragma once

#include "PropTypes.h"

namespace TreeCore
{
PropMeshSet BuildPropMeshes(PropKind Kind, const PropBuildContext& Context);
PropMeshSet BuildDecorMeshes(DecorKind Kind, uint32_t Seed);
} // namespace TreeCore
