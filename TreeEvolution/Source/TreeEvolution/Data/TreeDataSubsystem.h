// Loads Content/Data/TreeTuning.json once per game instance and serves lookups by id.
#pragma once

#include "CoreMinimal.h"
#include "Data/TreeTuningTypes.h"
#include "Subsystems/GameInstanceSubsystem.h"

#include "TreeDataSubsystem.generated.h"

UCLASS()
class TREEEVOLUTION_API UTreeDataSubsystem : public UGameInstanceSubsystem
{
	GENERATED_BODY()

public:
	virtual void Initialize(FSubsystemCollectionBase& Collection) override;

	// Convenience accessor from any world object. Never null while a game instance exists.
	static UTreeDataSubsystem* Get(const UObject* WorldContext);

	const FTreeTuning& GetTuning() const { return Tuning; }
	bool IsLoaded() const { return bLoaded; }

	const FTreeObjectDef* FindObject(const FString& Id) const;
	const FTreeActionDef* FindAction(const FString& Id) const;
	const FTreeAbilityDef* FindAbility(const FString& Id) const;
	const FTreeResourceDef& GetResource(ETreeResource Resource) const;

	// Parses JSON text into OutTuning and checks cross references. Used by Initialize and tests.
	static bool ParseTuning(const FString& JsonText, FTreeTuning& OutTuning, TArray<FString>& OutErrors);
	static FString TuningFilePath();

private:
	void BuildIndices();

	UPROPERTY()
	FTreeTuning Tuning;

	TMap<FString, int32> ObjectIndex;
	TMap<FString, int32> ActionIndex;
	TMap<FString, int32> AbilityIndex;
	TArray<int32> ResourceIndex; // ETreeResource -> index in Tuning.Resources
	FTreeResourceDef FallbackResource;
	bool bLoaded = false;
};
