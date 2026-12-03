// A small glowing orb that flies from a collected object into the tree's crown, so every gain
// is visible in the world as well as on the HUD. Moves on real time (snappy in slow motion).
#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"

#include "ResourceWisp.generated.h"

class ATreePawn;
class UProceduralMeshComponent;

UCLASS()
class TREEEVOLUTION_API AResourceWisp : public AActor
{
	GENERATED_BODY()

public:
	AResourceWisp();

	static AResourceWisp* Launch(UWorld* World, const FVector& From, ATreePawn* Target, const FLinearColor& Color, float FlightSeconds, float DelaySeconds);

	virtual void Tick(float DeltaSeconds) override;

private:
	void Init(const FVector& From, ATreePawn* Target, const FLinearColor& Color, float FlightSeconds, float DelaySeconds);

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UProceduralMeshComponent> Mesh;

	TWeakObjectPtr<ATreePawn> TargetTree;
	FVector Start = FVector::ZeroVector;
	FVector Control = FVector::ZeroVector;
	float Flight = 0.8f;
	float Elapsed = 0.0f;
};
