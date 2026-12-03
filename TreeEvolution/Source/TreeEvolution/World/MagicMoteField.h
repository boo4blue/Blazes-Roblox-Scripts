// Drifting glowing motes over the clearing (the "magic" in the air). One procedural mesh holds
// every mote; vertices are rewritten at a capped rate, so the whole field is a single draw call.
#pragma once

#include "Core/MeshData.h"
#include "CoreMinimal.h"
#include "GameFramework/Actor.h"

#include "MagicMoteField.generated.h"

class UProceduralMeshComponent;

UCLASS()
class TREEEVOLUTION_API AMagicMoteField : public AActor
{
	GENERATED_BODY()

public:
	AMagicMoteField();

	// One mote per rest position (world space); each drifts and twinkles around it.
	void Setup(const TArray<FVector>& RestPositions, float UpdateHz, uint32 Seed);

	virtual void Tick(float DeltaSeconds) override;

private:
	void Rebuild(float Time);

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UProceduralMeshComponent> Mesh;

	struct FMote
	{
		FVector Rest;
		float Phase = 0.0f;
		float Speed = 1.0f;
		float Size = 2.0f;
		FLinearColor Color;
	};
	TArray<FMote> Motes;
	TreeCore::MeshData Template; // unit icosahedron
	TreeCore::MeshData Scratch;
	float UpdateInterval = 1.0f / 30.0f;
	float SinceUpdate = 0.0f;
	bool bCreated = false;
};
