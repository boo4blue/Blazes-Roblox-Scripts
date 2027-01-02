#include "World/InteractableProp.h"

#include "Components/SphereComponent.h"
#include "Core/PropGenerators.h"
#include "Data/TreeDataSubsystem.h"
#include "Interaction/TreeInteractableComponent.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Mesh/TreeMaterialSubsystem.h"
#include "Mesh/TreeMeshAdapter.h"
#include "Misc/App.h"
#include "ProceduralMeshComponent.h"

namespace InteractablePropInternal
{
constexpr float kSquashSeconds = 0.35f;
constexpr float kSquashAmount = 0.12f;
constexpr float kDrainedScale = 0.82f; // plants shrink to this when fully drained
constexpr float kFloatBob = 8.0f;      // cm, ley motes
constexpr float kFloatHz = 0.35f;
constexpr float kRegrowStartScale = 0.15f;
} // namespace InteractablePropInternal

AInteractableProp::AInteractableProp()
{
	PrimaryActorTick.bCanEverTick = true;

	Root = CreateDefaultSubobject<USceneComponent>(TEXT("Root"));
	SetRootComponent(Root);

	Mesh = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("Mesh"));
	Mesh->SetupAttachment(Root);
	Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);

	SelectSphere = CreateDefaultSubobject<USphereComponent>(TEXT("SelectSphere"));
	SelectSphere->SetupAttachment(Root);
	SelectSphere->SetHiddenInGame(true);

	Interactable = CreateDefaultSubobject<UTreeInteractableComponent>(TEXT("Interactable"));
}

void AInteractableProp::Setup(const TreeCore::Placement& Placement, const TreeCore::TerrainParams& Terrain, float CullDistance)
{
	using TreeCore::PropKind;
	Kind = Placement.Kind;
	SetActorLocationAndRotation(TreeMeshAdapter::ToUE(Placement.Position), FRotator(0.0f, Placement.Yaw * TreeCore::kRadToDeg, 0.0f));

	TreeCore::PropBuildContext Context;
	Context.Terrain = &Terrain;
	Context.WorldPosition = Placement.Position;
	Context.Yaw = Placement.Yaw;
	Context.Radius = Placement.Radius;
	Context.Seed = Placement.Seed;
	const TreeCore::PropMeshSet Set = TreeCore::BuildPropMeshes(Kind, Context);

	TArray<UMaterialInstanceDynamic*> Materials;
	TreeMeshAdapter::SetPropSections(Mesh, Set, UTreeMaterialSubsystem::Get(this), true, Materials);
	Mesh->SetCullDistance(CullDistance);
	// Water and flat things should not cast shadows (cheaper, and looks cleaner on mobile).
	Mesh->SetCastShadow(Kind != PropKind::Pond && Kind != PropKind::Spring && Kind != PropKind::LeyMote);

	SelectSphere->SetRelativeLocation(TreeMeshAdapter::ToUE(Set.SelectCenter));
	SelectSphere->SetSphereRadius(Set.SelectRadius);
	Interactable->Initialize(UTF8_TO_TCHAR(TreeCore::PropDefinitionId(Kind)), SelectSphere, Placement.Radius);
	Interactable->SetHighlightMaterials(Materials);
	Interactable->OnConsumed.AddUObject(this, &AInteractableProp::HandleConsumed);
	Interactable->OnRespawned.AddUObject(this, &AInteractableProp::HandleRespawned);
	Interactable->OnCollected.AddUObject(this, &AInteractableProp::HandleCollected);

	bShrinksWhenDrained = Kind == PropKind::Sunpetal || Kind == PropKind::Dewfern || Kind == PropKind::Thornberry ||
						  Kind == PropKind::Glowcap || Kind == PropKind::Puffball || Kind == PropKind::SeedPod || Kind == PropKind::LeyMote;
	bFloats = Kind == PropKind::LeyMote;
	FloatPhase = static_cast<float>(Placement.Seed % 1000u) * 0.01f;
	if (const UTreeDataSubsystem* Data = UTreeDataSubsystem::Get(this))
	{
		RegrowSeconds = Data->GetTuning().Interaction.RegrowSeconds;
	}
}

void AInteractableProp::HandleConsumed()
{
	Mesh->SetVisibility(false);
	RegrowElapsed = -1.0f;
}

void AInteractableProp::HandleRespawned()
{
	Mesh->SetVisibility(true);
	RegrowElapsed = 0.0f;
}

void AInteractableProp::HandleCollected(float Amount)
{
	if (Amount > 0.0f)
	{
		SquashRemaining = InteractablePropInternal::kSquashSeconds;
	}
}

void AInteractableProp::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);
	using namespace InteractablePropInternal;
	if (Interactable->IsConsumed())
	{
		return;
	}
	float Scale = 1.0f;
	if (bShrinksWhenDrained)
	{
		Scale *= FMath::Lerp(1.0f, kDrainedScale, Interactable->GetDepletion());
	}
	if (RegrowElapsed >= 0.0f)
	{
		RegrowElapsed += DeltaSeconds;
		const float T = FMath::Clamp(RegrowElapsed / FMath::Max(RegrowSeconds, 0.01f), 0.0f, 1.0f);
		Scale *= FMath::Lerp(kRegrowStartScale, 1.0f, FMath::InterpEaseOut(0.0f, 1.0f, T, 2.0f));
		if (T >= 1.0f)
		{
			RegrowElapsed = -1.0f;
		}
	}
	FVector Scale3D(Scale);
	if (SquashRemaining > 0.0f)
	{
		SquashRemaining = FMath::Max(0.0f, SquashRemaining - static_cast<float>(FApp::GetDeltaTime()));
		const float Wave = FMath::Sin(PI * (1.0f - SquashRemaining / kSquashSeconds));
		Scale3D *= FVector(1.0f + kSquashAmount * Wave, 1.0f + kSquashAmount * Wave, 1.0f - kSquashAmount * Wave);
	}
	Mesh->SetRelativeScale3D(Scale3D);
	if (bFloats)
	{
		const float Time = GetWorld() ? static_cast<float>(GetWorld()->GetTimeSeconds()) : 0.0f;
		Mesh->SetRelativeLocation(FVector(0.0, 0.0, kFloatBob * FMath::Sin(TreeCore::kTwoPi * kFloatHz * Time + FloatPhase)));
	}
}
