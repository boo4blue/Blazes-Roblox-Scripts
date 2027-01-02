// Builds the whole starting clearing at load from a deterministic seed: terrain, merged decor
// chunks (grass, flowers, pebbles, ferns, forest wall), interactive props, wildlife, magic motes
// and the atmosphere. The level file itself stays empty.
#pragma once

#include "Core/ForestLayout.h"
#include "CoreMinimal.h"
#include "GameFramework/Actor.h"

#include "ForestDirector.generated.h"

class UProceduralMeshComponent;

UCLASS()
class TREEEVOLUTION_API AForestDirector : public AActor
{
	GENERATED_BODY()

public:
	AForestDirector();

	// Idempotent. Called by the game mode before the player pawn is placed.
	void Generate();
	bool IsGenerated() const { return bGenerated; }

	const TreeCore::ForestLayout& GetLayout() const { return Layout; }
	float GroundHeightAt(float X, float Y) const;

private:
	UProceduralMeshComponent* AddMeshComponent(const FName& Name, const FVector& Location);
	void BuildTerrainAndDecor();
	void SpawnProps();
	void SpawnAtmosphereAndMotes();

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<USceneComponent> Root;

	UPROPERTY()
	TArray<TObjectPtr<UProceduralMeshComponent>> MeshComponents;

	TreeCore::ForestLayout Layout;
	bool bGenerated = false;
};
