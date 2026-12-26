#include "World/MagicMoteField.h"

#include "Core/MeshBuilders.h"
#include "Engine/World.h"
#include "Mesh/TreeMaterialSubsystem.h"
#include "Mesh/TreeMeshAdapter.h"
#include "ProceduralMeshComponent.h"

namespace MagicMoteInternal
{
constexpr float kDriftRadius = 40.0f;
constexpr float kBobHeight = 30.0f;
constexpr float kMinSize = 1.6f;
constexpr float kMaxSize = 3.2f;
} // namespace MagicMoteInternal

AMagicMoteField::AMagicMoteField()
{
	PrimaryActorTick.bCanEverTick = true;
	Mesh = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("Motes"));
	SetRootComponent(Mesh);
	Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	Mesh->SetCastShadow(false);
}

void AMagicMoteField::Setup(const TArray<FVector>& RestPositions, float UpdateHz, uint32 Seed)
{
	using namespace MagicMoteInternal;
	FRandomStream Random(static_cast<int32>(Seed));
	UpdateInterval = 1.0f / FMath::Max(UpdateHz, 1.0f);
	const FLinearColor Palette[] = {FLinearColor(0.75f, 1.0f, 0.55f), FLinearColor(0.55f, 0.85f, 1.0f), FLinearColor(1.0f, 0.9f, 0.55f)};
	Motes.Reset();
	for (int32 I = 0; I < RestPositions.Num(); ++I)
	{
		FMote Mote;
		Mote.Rest = RestPositions[I];
		Mote.Phase = Random.FRandRange(0.0f, TreeCore::kTwoPi);
		Mote.Speed = Random.FRandRange(0.25f, 0.6f);
		Mote.Size = Random.FRandRange(kMinSize, kMaxSize);
		Mote.Color = Palette[Random.RandRange(0, 2)];
		Motes.Add(Mote);
	}
	Template.Clear();
	TreeCore::AppendEllipsoid(Template, TreeCore::Vec3(), TreeCore::Vec3(1.0f, 1.0f, 1.0f), 0, 0.0f, Seed,
		[](const TreeCore::Vec3&, const TreeCore::Vec3&) { return TreeCore::Color(); });
	SetActorLocation(FVector::ZeroVector);
	Rebuild(0.0f);
}

void AMagicMoteField::Rebuild(float Time)
{
	using namespace MagicMoteInternal;
	Scratch.Clear();
	for (const FMote& Mote : Motes)
	{
		const float T = Time * Mote.Speed + Mote.Phase;
		const FVector P = Mote.Rest + FVector(kDriftRadius * FMath::Cos(T), kDriftRadius * FMath::Sin(T * 0.8f), kBobHeight * FMath::Sin(T * 1.7f));
		// Twinkle: size breathes.
		const float Size = Mote.Size * (0.75f + 0.25f * FMath::Sin(T * 3.1f));
		TreeCore::Transform Xf;
		Xf.Translation = TreeMeshAdapter::ToCore(P);
		Xf.Scale = TreeCore::Vec3(Size, Size, Size);
		const uint32_t First = static_cast<uint32_t>(Scratch.Positions.size());
		Scratch.Append(Template, Xf);
		for (size_t V = First; V < Scratch.Colors.size(); ++V)
		{
			Scratch.Colors[V] = TreeCore::Color(Mote.Color.R, Mote.Color.G, Mote.Color.B, 1.0f);
		}
	}
	if (!bCreated)
	{
		const UTreeMaterialSubsystem* Materials = UTreeMaterialSubsystem::Get(this);
		bCreated = TreeMeshAdapter::SetSection(Mesh, 0, Scratch, Materials ? Materials->Get(ETreeMaterial::Emissive) : nullptr);
	}
	else
	{
		TreeMeshAdapter::UpdateSectionPositions(Mesh, 0, Scratch);
	}
}

void AMagicMoteField::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);
	SinceUpdate += DeltaSeconds;
	if (SinceUpdate < UpdateInterval || Motes.Num() == 0)
	{
		return;
	}
	SinceUpdate = 0.0f;
	Rebuild(GetWorld() ? static_cast<float>(GetWorld()->GetTimeSeconds()) : 0.0f);
}
