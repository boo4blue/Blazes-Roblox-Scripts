// Lighting and mood for the clearing: low warm sun, sky atmosphere + sky light, height fog and a
// light post-process (bloom for glowing magic, mild vignette). All movable / dynamic so the
// level needs no light build; mobile-friendly settings (no volumetric fog, limited shadow range).
#pragma once

#include "CoreMinimal.h"
#include "Data/TreeTuningTypes.h"
#include "GameFramework/Actor.h"

#include "ForestAtmosphere.generated.h"

class UDirectionalLightComponent;
class UExponentialHeightFogComponent;
class UPostProcessComponent;
class USkyAtmosphereComponent;
class USkyLightComponent;

UCLASS()
class TREEEVOLUTION_API AForestAtmosphere : public AActor
{
	GENERATED_BODY()

public:
	AForestAtmosphere();

	void Apply(const FTreeAtmosphereTuning& Tuning);

private:
	UPROPERTY(VisibleAnywhere)
	TObjectPtr<USceneComponent> Root;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UDirectionalLightComponent> Sun;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<USkyAtmosphereComponent> Sky;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<USkyLightComponent> SkyLight;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UExponentialHeightFogComponent> Fog;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UPostProcessComponent> PostProcess;
};
