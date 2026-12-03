// Makes an actor selectable and actionable: definition id, held resources, per-object state
// (analyzed, consumed, protected, health) and the highlight shown while selected.
// Owners (InteractableProp, AmbientCreature) react to the events with their own visuals.
#pragma once

#include "Components/ActorComponent.h"
#include "CoreMinimal.h"
#include "Core/ResourceLedger.h"
#include "Data/TreeTuningTypes.h"

#include "TreeInteractableComponent.generated.h"

class UMaterialInstanceDynamic;
class USphereComponent;

DECLARE_MULTICAST_DELEGATE(FOnTreeInteractableEvent);
DECLARE_MULTICAST_DELEGATE_OneParam(FOnTreeInteractableAmount, float);

UCLASS(ClassGroup = (Tree), meta = (BlueprintSpawnableComponent))
class TREEEVOLUTION_API UTreeInteractableComponent : public UActorComponent
{
	GENERATED_BODY()

public:
	UTreeInteractableComponent();

	// SelectionSphere must already be attached and sized; it is switched to the Interact channel.
	void Initialize(const FString& DefinitionId, USphereComponent* SelectionSphere, float FootprintRadius);
	void SetHighlightMaterials(const TArray<UMaterialInstanceDynamic*>& Materials);

	const FString& GetDefinitionId() const { return DefinitionId; }
	const FTreeObjectDef* GetDefinition() const;
	// Swaps to another definition (e.g. a hare becoming remains). Resets held resources.
	void ChangeDefinition(const FString& NewDefinitionId);

	// ---- Resources held
	float GetAmount(ETreeResource Resource) const { return Pool.GetAmount(TreeTypes::ToCore(Resource)); }
	float GetCapacity(ETreeResource Resource) const { return Pool.GetCapacity(TreeTypes::ToCore(Resource)); }
	float GetDepletion() const { return Pool.DepletionFraction(); }
	float Take(ETreeResource Resource, float Amount);

	// ---- State
	bool IsAvailable() const { return !bConsumed && !bDead; }
	bool IsConsumed() const { return bConsumed; }
	bool IsDead() const { return bDead; }
	bool IsAnalyzed() const { return bAnalyzed; }
	void MarkAnalyzed() { bAnalyzed = true; }
	bool IsProtected() const;
	float GetHealth() const { return Health; }
	float GetMaxHealth() const;
	float GetFootprintRadius() const { return FootprintRadius; }

	// Used up (harvested / shattered). Regrows after the definition's RespawnSeconds.
	void Consume();
	void ApplyDamage(float Amount);
	void Protect(float Seconds);
	// Called after a successful collect so the owner can play a reaction.
	void NotifyCollected(float Amount) { OnCollected.Broadcast(Amount); }

	// ---- Selection
	void SetSelected(bool bSelected);
	bool IsSelected() const { return bIsSelected; }
	FVector GetFocusPoint() const;
	float GetSelectRadius() const;
	// Horizontal distance from Point to the object's edge (0 when inside the footprint).
	float HorizontalDistanceFrom(const FVector& Point) const;

	FOnTreeInteractableEvent OnConsumed;
	FOnTreeInteractableEvent OnRespawned;
	FOnTreeInteractableEvent OnDamaged;
	FOnTreeInteractableEvent OnDied;
	FOnTreeInteractableEvent OnProtected;
	FOnTreeInteractableEvent OnDefinitionChanged;
	FOnTreeInteractableAmount OnCollected;

	virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction) override;

private:
	void ConfigurePool();
	void ApplyHighlight(float Amount);
	void UpdateSelectionCollision();
	float WorldTime() const;

	FString DefinitionId;
	TreeCore::ResourcePool Pool;

	UPROPERTY()
	TObjectPtr<USphereComponent> Sphere;

	UPROPERTY()
	TArray<TObjectPtr<UMaterialInstanceDynamic>> HighlightMaterials;

	float FootprintRadius = 50.0f;
	bool bConsumed = false;
	bool bDead = false;
	bool bAnalyzed = false;
	bool bIsSelected = false;
	float Health = 0.0f;
	float ProtectedUntil = -1.0f;
	float RespawnAt = -1.0f;
	float LastDepletionApplied = -1.0f;
	float LastHighlightApplied = -1.0f;
};
