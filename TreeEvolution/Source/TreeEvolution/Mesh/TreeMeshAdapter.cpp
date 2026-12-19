#include "Mesh/TreeMeshAdapter.h"

#include "Materials/MaterialInstanceDynamic.h"
#include "ProceduralMeshComponent.h"

namespace TreeMeshAdapter
{
namespace TreeMeshAdapterInternal
{
void ConvertVertices(const TreeCore::MeshData& Mesh, TArray<FVector>& OutPositions, TArray<FVector>& OutNormals,
	TArray<FVector2D>& OutUVs, TArray<FLinearColor>& OutColors)
{
	const int32 Count = static_cast<int32>(Mesh.Positions.size());
	OutPositions.SetNumUninitialized(Count);
	OutNormals.SetNumUninitialized(Count);
	OutUVs.SetNumUninitialized(Count);
	OutColors.SetNumUninitialized(Count);
	for (int32 I = 0; I < Count; ++I)
	{
		const size_t S = static_cast<size_t>(I);
		OutPositions[I] = ToUE(Mesh.Positions[S]);
		OutNormals[I] = ToUE(Mesh.Normals[S]);
		OutUVs[I] = FVector2D(Mesh.UVs[S].X, Mesh.UVs[S].Y);
		const TreeCore::Color& C = Mesh.Colors[S];
		OutColors[I] = FLinearColor(C.R, C.G, C.B, C.A);
	}
}
} // namespace TreeMeshAdapterInternal

bool SetSection(UProceduralMeshComponent* Component, int32 SectionIndex, const TreeCore::MeshData& Mesh, UMaterialInterface* Material)
{
	if (!Component || Mesh.IsEmpty())
	{
		return false;
	}
	TArray<FVector> Positions;
	TArray<FVector> Normals;
	TArray<FVector2D> UVs;
	TArray<FLinearColor> Colors;
	TreeMeshAdapterInternal::ConvertVertices(Mesh, Positions, Normals, UVs, Colors);

	TArray<int32> Triangles;
	Triangles.SetNumUninitialized(static_cast<int32>(Mesh.Indices.size()));
	for (int32 I = 0; I < Triangles.Num(); ++I)
	{
		Triangles[I] = static_cast<int32>(Mesh.Indices[static_cast<size_t>(I)]);
	}
	// TreeCore uses Unreal's front-face convention, so indices are passed through unchanged.
	Component->CreateMeshSection_LinearColor(SectionIndex, Positions, Triangles, Normals, UVs, Colors, TArray<FProcMeshTangent>(), false);
	Component->SetMaterial(SectionIndex, Material);
	return true;
}

void UpdateSectionPositions(UProceduralMeshComponent* Component, int32 SectionIndex, const TreeCore::MeshData& Mesh)
{
	if (!Component || Mesh.IsEmpty())
	{
		return;
	}
	TArray<FVector> Positions;
	TArray<FVector> Normals;
	TArray<FVector2D> UVs;
	TArray<FLinearColor> Colors;
	TreeMeshAdapterInternal::ConvertVertices(Mesh, Positions, Normals, UVs, Colors);
	Component->UpdateMeshSection_LinearColor(SectionIndex, Positions, Normals, UVs, Colors, TArray<FProcMeshTangent>());
}

void SetPropSections(UProceduralMeshComponent* Component, const TreeCore::PropMeshSet& Set, UTreeMaterialSubsystem* Materials,
	bool bDynamic, TArray<UMaterialInstanceDynamic*>& OutMaterials)
{
	struct FFamily
	{
		const TreeCore::MeshData* Mesh;
		ETreeMaterial Kind;
	};
	const FFamily Families[] = {
		{&Set.Surface, ETreeMaterial::Surface},
		{&Set.Foliage, ETreeMaterial::Foliage},
		{&Set.Emissive, ETreeMaterial::Emissive},
		{&Set.Water, ETreeMaterial::Water},
	};
	int32 Section = 0;
	for (const FFamily& Family : Families)
	{
		if (Family.Mesh->IsEmpty())
		{
			continue;
		}
		UMaterialInterface* Material = Materials ? Materials->Get(Family.Kind) : nullptr;
		if (bDynamic && Material)
		{
			UMaterialInstanceDynamic* Dynamic = UMaterialInstanceDynamic::Create(Material, Component);
			OutMaterials.Add(Dynamic);
			Material = Dynamic;
		}
		SetSection(Component, Section++, *Family.Mesh, Material);
	}
}
} // namespace TreeMeshAdapter
