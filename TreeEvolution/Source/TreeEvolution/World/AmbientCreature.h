// Ambient wildlife: mossback hares that hop around the clearing and glowmoths that circle the
// flowers. Selectable like any object. Reactions: an attacked hare flees (and becomes remains at
// 0 health); a protected creature shelters next to the sapling for a while.
#pragma once

#include "Core/ForestLayout.h"
#include "CoreMinimal.h"
#include "Data/TreeTuningTypes.h"
#include "GameFramework/Actor.h"

#include "AmbientCreature.generated.h"

class UProceduralMeshComponent;
class USphereComponent;
class UTreeInteractableComponent;

UCLASS()
class TREEEVOLUTION_API AAmbientCreature : public AActor
{
	GENERATED_BODY()

public:
	AAmbientCreature();

	void Setup(const TreeCore::Placement& Placement, const TreeCore::TerrainParams& Terrain, const FVector& InTreeLocation);

	UTreeInteractableComponent* GetInteractable() const { return Interactable; }

	virtual void Tick(float DeltaSeconds) override;

private:
	enum class EHareState : uint8
	{
		Resting,
		Hopping,
		Dead
	};

	void TickHare(float Dt);
	void TickMoth(float Dt);
	void StartHop(const FVector2D& Target, float Seconds);
	FVector2D PickWanderTarget();
	FVector2D PickFleeTarget() const;
	FVector2D PickShelterTarget() const;
	bool IsWalkable(const FVector2D& P) const;
	float Ground(const FVector2D& P) const;

	void HandleDamaged();
	void HandleDied();
	void HandleProtected();

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<USceneComponent> Root;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UProceduralMeshComponent> Body;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UProceduralMeshComponent> WingLeft;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UProceduralMeshComponent> WingRight;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<USphereComponent> SelectSphere;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UTreeInteractableComponent> Interactable;

	TreeCore::PropKind Kind = TreeCore::PropKind::Hare;
	TreeCore::TerrainParams Terrain;
	FTreeCreatureTuning Tuning;
	FRandomStream Random;
	FVector Home = FVector::ZeroVector;
	FVector TreeLocation = FVector::ZeroVector;

	// Hare
	EHareState HareState = EHareState::Resting;
	float StateTimer = 0.0f;
	FVector2D HopFrom = FVector2D::ZeroVector;
	FVector2D HopTo = FVector2D::ZeroVector;
	float HopDuration = 0.3f;
	int32 FleeHopsLeft = 0;

	// Moth
	float OrbitAngle = 0.0f;
	float FlapTime = 0.0f;
	float CurrentYaw = 0.0f;
};
