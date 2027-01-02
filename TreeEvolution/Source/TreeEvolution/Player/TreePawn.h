// The player: a sapling that cannot move. Owns the tree mesh, the first-person camera rig,
// resource storage, evolution progress and the selection / action logic.
#pragma once

#include "CoreMinimal.h"
#include "Data/TreeTypes.h"
#include "GameFramework/Pawn.h"

#include "TreePawn.generated.h"

class UCameraComponent;
class UMaterialInstanceDynamic;
class UProceduralMeshComponent;
class UTreeCameraComponent;
class UTreeInteractionComponent;
class UTreeProgressComponent;
class UTreeResourceComponent;

UCLASS()
class TREEEVOLUTION_API ATreePawn : public APawn
{
	GENERATED_BODY()

public:
	ATreePawn();

	UTreeCameraComponent* GetCameraRig() const { return CameraRig; }
	UTreeResourceComponent* GetResources() const { return Resources; }
	UTreeInteractionComponent* GetInteraction() const { return Interaction; }

	FVector GetCrownWorldLocation() const;
	// Brief glow on the crown when resources arrive.
	void PlayGainPulse(const FLinearColor& Color);

	virtual void Tick(float DeltaSeconds) override;

protected:
	virtual void BeginPlay() override;

private:
	void BuildSapling();
	void OnResourceChanged(ETreeResource Resource, float NewValue, float Delta);

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<USceneComponent> Root;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UProceduralMeshComponent> SaplingMesh;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UCameraComponent> Camera;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UTreeCameraComponent> CameraRig;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UTreeResourceComponent> Resources;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UTreeProgressComponent> Progress;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UTreeInteractionComponent> Interaction;

	UPROPERTY()
	TArray<TObjectPtr<UMaterialInstanceDynamic>> SaplingMaterials;

	FVector CrownTopLocal = FVector(0.0, 0.0, 140.0);
	FLinearColor PulseColor = FLinearColor::White;
	float PulseRemaining = 0.0f;
	float PulseDuration = 0.6f;
};
