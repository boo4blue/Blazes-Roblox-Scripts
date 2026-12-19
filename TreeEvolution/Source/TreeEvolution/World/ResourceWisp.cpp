#include "World/ResourceWisp.h"

#include "Core/MeshBuilders.h"
#include "Engine/World.h"
#include "Mesh/TreeMaterialSubsystem.h"
#include "Mesh/TreeMeshAdapter.h"
#include "Misc/App.h"
#include "Player/TreePawn.h"
#include "ProceduralMeshComponent.h"

namespace ResourceWispInternal
{
constexpr float kOrbRadius = 7.0f;
constexpr float kArcHeight = 120.0f;
} // namespace ResourceWispInternal

AResourceWisp::AResourceWisp()
{
	PrimaryActorTick.bCanEverTick = true;
	Mesh = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("Orb"));
	SetRootComponent(Mesh);
	Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	Mesh->SetCastShadow(false);
}

AResourceWisp* AResourceWisp::Launch(UWorld* World, const FVector& From, ATreePawn* Target, const FLinearColor& Color, float FlightSeconds,
	float DelaySeconds)
{
	if (!World || !Target)
	{
		return nullptr;
	}
	FActorSpawnParameters Params;
	Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
	AResourceWisp* Wisp = World->SpawnActor<AResourceWisp>(From, FRotator::ZeroRotator, Params);
	if (Wisp)
	{
		Wisp->Init(From, Target, Color, FlightSeconds, DelaySeconds);
	}
	return Wisp;
}

void AResourceWisp::Init(const FVector& From, ATreePawn* Target, const FLinearColor& Color, float FlightSeconds, float DelaySeconds)
{
	TargetTree = Target;
	Start = From;
	Flight = FMath::Max(FlightSeconds, 0.05f);
	Elapsed = -DelaySeconds;
	const FVector End = Target->GetCrownWorldLocation();
	Control = (Start + End) * 0.5 + FVector(0.0, 0.0, ResourceWispInternal::kArcHeight);

	TreeCore::MeshData Orb;
	const TreeCore::Color OrbColor(Color.R, Color.G, Color.B, 1.0f);
	TreeCore::AppendEllipsoid(Orb, TreeCore::Vec3(), TreeCore::Vec3(ResourceWispInternal::kOrbRadius, ResourceWispInternal::kOrbRadius,
		ResourceWispInternal::kOrbRadius), 1, 0.0f, 1u, [&OrbColor](const TreeCore::Vec3&, const TreeCore::Vec3&) { return OrbColor; });
	const UTreeMaterialSubsystem* Materials = UTreeMaterialSubsystem::Get(this);
	TreeMeshAdapter::SetSection(Mesh, 0, Orb, Materials ? Materials->Get(ETreeMaterial::Emissive) : nullptr);
	SetActorHiddenInGame(DelaySeconds > 0.0f);
}

void AResourceWisp::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);
	ATreePawn* Target = TargetTree.Get();
	if (!Target)
	{
		Destroy();
		return;
	}
	Elapsed += static_cast<float>(FApp::GetDeltaTime());
	if (Elapsed < 0.0f)
	{
		return;
	}
	SetActorHiddenInGame(false);
	const float T = FMath::Clamp(Elapsed / Flight, 0.0f, 1.0f);
	const float Eased = FMath::InterpEaseInOut(0.0f, 1.0f, T, 2.0f);
	const FVector End = Target->GetCrownWorldLocation();
	// Quadratic Bezier: Start -> Control -> End.
	const FVector A = FMath::Lerp(Start, Control, Eased);
	const FVector B = FMath::Lerp(Control, End, Eased);
	SetActorLocation(FMath::Lerp(A, B, Eased));
	SetActorScale3D(FVector(FMath::Lerp(1.0f, 0.35f, T * T)));
	if (T >= 1.0f)
	{
		Destroy();
	}
}
