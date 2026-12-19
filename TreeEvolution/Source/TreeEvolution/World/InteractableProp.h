// A static interactive object of the clearing (plant, mushroom, rock, crystal, water, log, seed,
// ley mote). Geometry comes from TreeCore; behaviour from UTreeInteractableComponent + JSON data.
// Visual reactions: shrinks a little as it is drained, squashes when absorbed from, disappears
// when harvested / shattered and regrows when it respawns.
#pragma once

#include "Core/ForestLayout.h"
#include "CoreMinimal.h"
#include "GameFramework/Actor.h"

#include "InteractableProp.generated.h"

class UProceduralMeshComponent;
class USphereComponent;
class UTreeInteractableComponent;

UCLASS()
class TREEEVOLUTION_API AInteractableProp : public AActor
{
	GENERATED_BODY()

public:
	AInteractableProp();

	void Setup(const TreeCore::Placement& Placement, const TreeCore::TerrainParams& Terrain, float CullDistance);

	UTreeInteractableComponent* GetInteractable() const { return Interactable; }

	virtual void Tick(float DeltaSeconds) override;

private:
	void HandleConsumed();
	void HandleRespawned();
	void HandleCollected(float Amount);

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<USceneComponent> Root;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UProceduralMeshComponent> Mesh;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<USphereComponent> SelectSphere;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UTreeInteractableComponent> Interactable;

	TreeCore::PropKind Kind = TreeCore::PropKind::Count;
	bool bShrinksWhenDrained = false;
	bool bFloats = false;
	float FloatPhase = 0.0f;
	float SquashRemaining = 0.0f; // real seconds
	float RegrowElapsed = -1.0f;  // world seconds since respawn, -1 = not regrowing
	float RegrowSeconds = 2.0f;
};
