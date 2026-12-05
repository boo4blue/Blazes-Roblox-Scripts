// Universal tap-to-select: owns the current selection, slows the world while something is
// selected, steers the camera to frame it and runs actions chosen in the panel.
#pragma once

#include "Actions/TreeActionExecutor.h"
#include "Components/ActorComponent.h"
#include "CoreMinimal.h"
#include "Time/TreeTimeScaleSubsystem.h"

#include "TreeInteractionComponent.generated.h"

class UTreeInteractableComponent;

DECLARE_MULTICAST_DELEGATE_OneParam(FOnTreeSelectionChanged, UTreeInteractableComponent* /*NewSelection or null*/);
DECLARE_MULTICAST_DELEGATE_OneParam(FOnTreeMessage, const FText&);
DECLARE_MULTICAST_DELEGATE(FOnTreeSelectionRefresh);

UCLASS(ClassGroup = (Tree), meta = (BlueprintSpawnableComponent))
class TREEEVOLUTION_API UTreeInteractionComponent : public UActorComponent
{
	GENERATED_BODY()

public:
	UTreeInteractionComponent();

	void HandleTap(const FVector2D& ScreenPixels);
	void Select(UTreeInteractableComponent* Target);
	void Deselect();
	void ExecuteAction(const FString& ActionId);

	UTreeInteractableComponent* GetSelection() const { return Selection.Get(); }
	bool IsShowingDetails() const { return bShowDetails; }
	FTreeActorContext MakeContext() const;

	FOnTreeSelectionChanged OnSelectionChanged;
	FOnTreeSelectionRefresh OnSelectionRefresh; // same selection, state changed (details shown...)
	FOnTreeMessage OnMessage;

	virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction) override;
	virtual void EndPlay(const EEndPlayReason::Type EndPlayReason) override;

private:
	void LaunchWisps(const UTreeInteractableComponent& From, const TArray<FTreeResourceAmount>& Gained);

	TWeakObjectPtr<UTreeInteractableComponent> Selection;
	FTreeTimeRequest SlowRequest;
	bool bShowDetails = false;
};
