// Converts TreeCore::MeshData into ProceduralMeshComponent sections.
#pragma once

#include "CoreMinimal.h"
#include "Core/MeshData.h"
#include "Core/PropTypes.h"
#include "Mesh/TreeMaterialSubsystem.h"

class UProceduralMeshComponent;
class UMaterialInterface;

namespace TreeMeshAdapter
{
// Adds (or replaces) section SectionIndex. Empty meshes are skipped; returns false then.
// No collision is ever created: selection uses dedicated sphere colliders.
bool SetSection(UProceduralMeshComponent* Component, int32 SectionIndex, const TreeCore::MeshData& Mesh, UMaterialInterface* Material);

// Fast path for meshes whose vertices move every frame (same topology as the section).
void UpdateSectionPositions(UProceduralMeshComponent* Component, int32 SectionIndex, const TreeCore::MeshData& Mesh);

// Creates one section per non-empty material family in Set (Surface, Foliage, Emissive, Water),
// using fresh dynamic material instances when bDynamic (needed for highlight / depletion).
// Returns the created materials (for parameter changes) in OutMaterials.
void SetPropSections(UProceduralMeshComponent* Component, const TreeCore::PropMeshSet& Set, UTreeMaterialSubsystem* Materials,
	bool bDynamic, TArray<UMaterialInstanceDynamic*>& OutMaterials);

inline FVector ToUE(const TreeCore::Vec3& V) { return FVector(V.X, V.Y, V.Z); }
inline TreeCore::Vec3 ToCore(const FVector& V)
{
	return TreeCore::Vec3(static_cast<float>(V.X), static_cast<float>(V.Y), static_cast<float>(V.Z));
}
} // namespace TreeMeshAdapter
