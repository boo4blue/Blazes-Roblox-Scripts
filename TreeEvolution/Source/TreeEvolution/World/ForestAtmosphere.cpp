#include "World/ForestAtmosphere.h"

#include "Components/DirectionalLightComponent.h"
#include "Components/ExponentialHeightFogComponent.h"
#include "Components/PostProcessComponent.h"
#include "Components/SkyAtmosphereComponent.h"
#include "Components/SkyLightComponent.h"

AForestAtmosphere::AForestAtmosphere()
{
	PrimaryActorTick.bCanEverTick = false;

	Root = CreateDefaultSubobject<USceneComponent>(TEXT("Root"));
	SetRootComponent(Root);
	Root->SetMobility(EComponentMobility::Movable);

	Sun = CreateDefaultSubobject<UDirectionalLightComponent>(TEXT("Sun"));
	Sun->SetupAttachment(Root);
	Sun->SetMobility(EComponentMobility::Movable);
	Sun->SetAtmosphereSunLight(true);
	Sun->SetCastShadows(true);

	Sky = CreateDefaultSubobject<USkyAtmosphereComponent>(TEXT("Sky"));
	Sky->SetupAttachment(Root);

	SkyLight = CreateDefaultSubobject<USkyLightComponent>(TEXT("SkyLight"));
	SkyLight->SetupAttachment(Root);
	SkyLight->SetMobility(EComponentMobility::Movable);
	SkyLight->SourceType = ESkyLightSourceType::SLS_CapturedScene;

	Fog = CreateDefaultSubobject<UExponentialHeightFogComponent>(TEXT("Fog"));
	Fog->SetupAttachment(Root);

	PostProcess = CreateDefaultSubobject<UPostProcessComponent>(TEXT("PostProcess"));
	PostProcess->SetupAttachment(Root);
	PostProcess->bUnbound = true;
}

void AForestAtmosphere::Apply(const FTreeAtmosphereTuning& Tuning)
{
	Sun->SetWorldRotation(FRotator(Tuning.SunPitch, Tuning.SunYaw, 0.0f));
	Sun->SetIntensity(Tuning.SunIntensityLux);
	Sun->SetLightColor(Tuning.SunColor);
	Sun->SetDynamicShadowDistanceMovableLight(Tuning.ShadowDistance);

	SkyLight->SetIntensity(Tuning.SkyLightIntensity);
	SkyLight->RecaptureSky();

	Fog->SetFogDensity(Tuning.FogDensity);
	Fog->SetFogHeightFalloff(Tuning.FogHeightFalloff);
	Fog->SetFogInscatteringColor(Tuning.FogColor);
	Fog->SetStartDistance(Tuning.FogStartDistance);
	Fog->SetVolumetricFog(false);

	FPostProcessSettings& Settings = PostProcess->Settings;
	Settings.bOverride_BloomIntensity = true;
	Settings.BloomIntensity = Tuning.BloomIntensity;
	Settings.bOverride_ColorSaturation = true;
	Settings.ColorSaturation = FVector4(Tuning.Saturation, Tuning.Saturation, Tuning.Saturation, 1.0f);
	Settings.bOverride_VignetteIntensity = true;
	Settings.VignetteIntensity = Tuning.VignetteIntensity;
}
