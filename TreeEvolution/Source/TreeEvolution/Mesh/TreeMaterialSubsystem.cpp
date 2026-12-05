#include "Mesh/TreeMaterialSubsystem.h"

#include "Engine/GameInstance.h"
#include "Engine/World.h"
#include "Materials/MaterialInterface.h"
#include "TreeEvolution.h"

namespace TreeMaterialInternal
{
// Cooked via DirectoriesToAlwaysCook in DefaultGame.ini.
const TCHAR* const kFallbackMaterial = TEXT("/Engine/EngineDebugMaterials/VertexColorMaterial.VertexColorMaterial");
} // namespace TreeMaterialInternal

const TCHAR* UTreeMaterialSubsystem::MaterialPath(ETreeMaterial Kind)
{
	switch (Kind)
	{
	case ETreeMaterial::Surface: return TEXT("/Game/TreeEvolution/Materials/M_TE_Surface.M_TE_Surface");
	case ETreeMaterial::Foliage: return TEXT("/Game/TreeEvolution/Materials/M_TE_Foliage.M_TE_Foliage");
	case ETreeMaterial::Emissive: return TEXT("/Game/TreeEvolution/Materials/M_TE_Emissive.M_TE_Emissive");
	case ETreeMaterial::Water: return TEXT("/Game/TreeEvolution/Materials/M_TE_Water.M_TE_Water");
	case ETreeMaterial::Count: break;
	}
	return TEXT("");
}

void UTreeMaterialSubsystem::Initialize(FSubsystemCollectionBase& Collection)
{
	Super::Initialize(Collection);
	UMaterialInterface* Fallback = LoadObject<UMaterialInterface>(nullptr, TreeMaterialInternal::kFallbackMaterial);
	Materials.SetNum(static_cast<int32>(ETreeMaterial::Count));
	for (int32 I = 0; I < Materials.Num(); ++I)
	{
		UMaterialInterface* Loaded = LoadObject<UMaterialInterface>(nullptr, MaterialPath(static_cast<ETreeMaterial>(I)));
		if (!Loaded)
		{
			bUsingFallback = true;
			Loaded = Fallback;
		}
		Materials[I] = Loaded;
	}
	if (bUsingFallback)
	{
		UE_LOG(LogTree, Warning, TEXT("Project materials missing - run Scripts/setup_project.py in the editor. Using %s."), TreeMaterialInternal::kFallbackMaterial);
	}
}

UTreeMaterialSubsystem* UTreeMaterialSubsystem::Get(const UObject* WorldContext)
{
	const UWorld* World = WorldContext ? WorldContext->GetWorld() : nullptr;
	const UGameInstance* GameInstance = World ? World->GetGameInstance() : nullptr;
	return GameInstance ? GameInstance->GetSubsystem<UTreeMaterialSubsystem>() : nullptr;
}

UMaterialInterface* UTreeMaterialSubsystem::Get(ETreeMaterial Kind) const
{
	const int32 Index = static_cast<int32>(Kind);
	return Materials.IsValidIndex(Index) ? Materials[Index].Get() : nullptr;
}
