// Resolves the four project materials (created by Scripts/setup_project.py) with an engine
// fallback so the game still renders (without highlight / wind) if the script was not run.
#pragma once

#include "CoreMinimal.h"
#include "Subsystems/GameInstanceSubsystem.h"

#include "TreeMaterialSubsystem.generated.h"

class UMaterialInterface;

UENUM()
enum class ETreeMaterial : uint8
{
	Surface,  // opaque, vertex colour
	Foliage,  // two-sided, vertex-alpha wind sway
	Emissive, // vertex colour glows
	Water,    // translucent
	Count UMETA(Hidden)
};

namespace TreeMaterialParams
{
// Scalar / vector parameters every project material exposes.
constexpr const TCHAR* HighlightAmount = TEXT("HighlightAmount");
constexpr const TCHAR* HighlightColor = TEXT("HighlightColor");
constexpr const TCHAR* Depletion = TEXT("Depletion");
} // namespace TreeMaterialParams

UCLASS()
class TREEEVOLUTION_API UTreeMaterialSubsystem : public UGameInstanceSubsystem
{
	GENERATED_BODY()

public:
	virtual void Initialize(FSubsystemCollectionBase& Collection) override;

	static UTreeMaterialSubsystem* Get(const UObject* WorldContext);

	UMaterialInterface* Get(ETreeMaterial Kind) const;
	bool UsingFallback() const { return bUsingFallback; }

	static const TCHAR* MaterialPath(ETreeMaterial Kind);

private:
	UPROPERTY()
	TArray<TObjectPtr<UMaterialInterface>> Materials;

	bool bUsingFallback = false;
};
