#include "Player/TreePawn.h"

#include "Camera/CameraComponent.h"
#include "Core/SaplingGenerator.h"
#include "Data/TreeDataSubsystem.h"
#include "Interaction/TreeInteractionComponent.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Mesh/TreeMaterialSubsystem.h"
#include "Mesh/TreeMeshAdapter.h"
#include "Misc/App.h"
#include "Player/TreeCameraComponent.h"
#include "Player/TreeProgressComponent.h"
#include "ProceduralMeshComponent.h"
#include "Resources/TreeResourceComponent.h"

ATreePawn::ATreePawn()
{
	PrimaryActorTick.bCanEverTick = true;

	Root = CreateDefaultSubobject<USceneComponent>(TEXT("Root"));
	SetRootComponent(Root);

	SaplingMesh = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("Sapling"));
	SaplingMesh->SetupAttachment(Root);
	SaplingMesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	SaplingMesh->SetCastShadow(true);

	Camera = CreateDefaultSubobject<UCameraComponent>(TEXT("Camera"));
	Camera->SetupAttachment(Root);
	Camera->bUsePawnControlRotation = false;

	CameraRig = CreateDefaultSubobject<UTreeCameraComponent>(TEXT("CameraRig"));
	Resources = CreateDefaultSubobject<UTreeResourceComponent>(TEXT("Resources"));
	Progress = CreateDefaultSubobject<UTreeProgressComponent>(TEXT("Progress"));
	Interaction = CreateDefaultSubobject<UTreeInteractionComponent>(TEXT("Interaction"));

	AutoPossessPlayer = EAutoReceiveInput::Disabled;
}

void ATreePawn::BeginPlay()
{
	Super::BeginPlay();
	const UTreeDataSubsystem* Data = UTreeDataSubsystem::Get(this);
	if (!Data)
	{
		return;
	}
	const FTreeTuning& Tuning = Data->GetTuning();
	BuildSapling();
	CameraRig->Setup(Camera, Tuning.Camera, CrownTopLocal);
	Resources->OnResourceChanged.AddUObject(this, &ATreePawn::OnResourceChanged);
	Resources->Configure(Tuning.Resources);
	Progress->SetUnlockedAbilities(Tuning.StartingAbilities);
	PulseDuration = Tuning.Interaction.GainPulseSeconds;
}

void ATreePawn::BuildSapling()
{
	const UTreeDataSubsystem* Data = UTreeDataSubsystem::Get(this);
	const FTreeWorldTuning& World = Data->GetTuning().World;
	TreeCore::SaplingParams Params;
	Params.Height = World.SaplingHeight;
	Params.TrunkBaseRadius = World.SaplingTrunkRadius;
	Params.BranchCount = World.SaplingBranches;
	Params.RootCount = World.SaplingRoots;
	Params.Seed = static_cast<uint32>(World.Seed) ^ 0x5A9u;
	const TreeCore::SaplingMeshes Meshes = TreeCore::BuildSapling(Params);
	CrownTopLocal = TreeMeshAdapter::ToUE(Meshes.CrownTop);

	TreeCore::PropMeshSet Set;
	Set.Surface = Meshes.Bark;
	Set.Foliage = Meshes.Leaves;
	TArray<UMaterialInstanceDynamic*> Created;
	TreeMeshAdapter::SetPropSections(SaplingMesh, Set, UTreeMaterialSubsystem::Get(this), true, Created);
	SaplingMaterials.Reset();
	for (UMaterialInstanceDynamic* Material : Created)
	{
		SaplingMaterials.Add(Material);
	}
}

FVector ATreePawn::GetCrownWorldLocation() const
{
	return GetActorTransform().TransformPosition(CrownTopLocal * 0.75);
}

void ATreePawn::PlayGainPulse(const FLinearColor& Color)
{
	PulseColor = Color;
	PulseRemaining = PulseDuration;
}

void ATreePawn::OnResourceChanged(ETreeResource Resource, float NewValue, float Delta)
{
	if (Delta > 0.0f)
	{
		if (const UTreeDataSubsystem* Data = UTreeDataSubsystem::Get(this))
		{
			PlayGainPulse(Data->GetResource(Resource).Color);
		}
	}
}

void ATreePawn::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);
	if (PulseRemaining <= 0.0f)
	{
		return;
	}
	PulseRemaining = FMath::Max(0.0f, PulseRemaining - static_cast<float>(FApp::GetDeltaTime()));
	const float Amount = PulseDuration > 0.0f ? FMath::Sin(PI * (1.0f - PulseRemaining / PulseDuration)) : 0.0f;
	for (UMaterialInstanceDynamic* Material : SaplingMaterials)
	{
		if (Material)
		{
			Material->SetScalarParameterValue(TreeMaterialParams::HighlightAmount, Amount * 0.8f);
			Material->SetVectorParameterValue(TreeMaterialParams::HighlightColor, PulseColor);
		}
	}
}
