// Procedural geometry for ambient wildlife. Creatures face +X.
#pragma once

#include "PropTypes.h"

#include <cstdint>

namespace TreeCore
{
// Mossback hare, ~40 cm long, feet at Z = 0.
void BuildHareMeshes(PropMeshSet& Out, uint32_t Seed);
// Glowmoth: dark body in Surface, glowing wings in WingLeft / WingRight hinged at the origin.
void BuildGlowmothMeshes(PropMeshSet& Out, uint32_t Seed);
} // namespace TreeCore
