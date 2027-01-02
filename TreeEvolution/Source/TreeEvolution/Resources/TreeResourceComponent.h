// The tree's resource storage (Nature Energy, Mana, Water, Nutrients). Wraps TreeCore::ResourceLedger.
#pragma once

#include "Components/ActorComponent.h"
#include "CoreMinimal.h"
#include "Core/ResourceLedger.h"
#include "Data/TreeTuningTypes.h"

#include "TreeResourceComponent.generated.h"

// Resource, new value, change (positive = gained).
DECLARE_MULTICAST_DELEGATE_ThreeParams(FOnTreeResourceChanged, ETreeResource, float, float);

UCLASS(ClassGroup = (Tree), meta = (BlueprintSpawnableComponent))
class TREEEVOLUTION_API UTreeResourceComponent : public UActorComponent
{
	GENERATED_BODY()

public:
	UTreeResourceComponent();

	void Configure(const TArray<FTreeResourceDef>& Definitions);

	float GetValue(ETreeResource Resource) const { return Ledger.GetValue(TreeTypes::ToCore(Resource)); }
	float GetCapacity(ETreeResource Resource) const { return Ledger.GetCapacity(TreeTypes::ToCore(Resource)); }
	float GetRoom(ETreeResource Resource) const { return Ledger.GetRoom(TreeTypes::ToCore(Resource)); }

	// Returns what was actually stored.
	float Add(ETreeResource Resource, float Amount);
	bool CanAfford(const TArray<FTreeResourceAmount>& Cost) const;
	// All-or-nothing.
	bool Spend(const TArray<FTreeResourceAmount>& Cost);

	FOnTreeResourceChanged OnResourceChanged;

	virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction) override;

	static TreeCore::ResourceAmounts ToAmounts(const TArray<FTreeResourceAmount>& Cost);

private:
	TreeCore::ResourceLedger Ledger;
	TreeCore::ResourceAmounts Regen{};
	// Passive regen accumulates silently and only notifies in whole units to keep the HUD calm.
	TreeCore::ResourceAmounts RegenNotifyAccumulator{};
};
