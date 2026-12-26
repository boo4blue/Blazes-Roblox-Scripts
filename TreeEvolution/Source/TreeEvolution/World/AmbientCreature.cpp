#include "World/AmbientCreature.h"

#include "Components/SphereComponent.h"
#include "Core/LookMath.h"
#include "Core/PropGenerators.h"
#include "Core/TerrainGenerator.h"
#include "Data/TreeDataSubsystem.h"
#include "Interaction/TreeInteractableComponent.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Mesh/TreeMaterialSubsystem.h"
#include "Mesh/TreeMeshAdapter.h"
#include "ProceduralMeshComponent.h"

namespace AmbientCreatureInternal
{
constexpr float kTreeKeepOut = 150.0f;     // never hop into the sapling
constexpr float kShelterDistance = 190.0f; // protected hares rest this far from the trunk
constexpr float kPondKeepOut = 40.0f;
constexpr float kClearingFraction = 0.92f;
constexpr float kFleeHopScale = 1.3f;
constexpr float kFleeHopTime = 0.7f;
constexpr float kChainedHopPause = 0.05f;
constexpr float kMothFollow = 0.08f;          // seconds, smoothing toward the orbit point
constexpr float kMothShelterHeight = 170.0f;  // above the trunk base
constexpr int32 kWanderAttempts = 8;
} // namespace AmbientCreatureInternal

AAmbientCreature::AAmbientCreature()
{
	PrimaryActorTick.bCanEverTick = true;

	Root = CreateDefaultSubobject<USceneComponent>(TEXT("Root"));
	SetRootComponent(Root);

	Body = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("Body"));
	Body->SetupAttachment(Root);
	Body->SetCollisionEnabled(ECollisionEnabled::NoCollision);

	WingLeft = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("WingLeft"));
	WingLeft->SetupAttachment(Body);
	WingLeft->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	WingLeft->SetCastShadow(false);

	WingRight = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("WingRight"));
	WingRight->SetupAttachment(Body);
	WingRight->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	WingRight->SetCastShadow(false);

	SelectSphere = CreateDefaultSubobject<USphereComponent>(TEXT("SelectSphere"));
	SelectSphere->SetupAttachment(Root);
	SelectSphere->SetHiddenInGame(true);

	Interactable = CreateDefaultSubobject<UTreeInteractableComponent>(TEXT("Interactable"));
}

void AAmbientCreature::Setup(const TreeCore::Placement& Placement, const TreeCore::TerrainParams& InTerrain, const FVector& InTreeLocation)
{
	Kind = Placement.Kind;
	Terrain = InTerrain;
	TreeLocation = InTreeLocation;
	Random.Initialize(static_cast<int32>(Placement.Seed));
	if (const UTreeDataSubsystem* Data = UTreeDataSubsystem::Get(this))
	{
		Tuning = Data->GetTuning().Creatures;
	}
	Home = TreeMeshAdapter::ToUE(Placement.Position);
	CurrentYaw = Placement.Yaw * TreeCore::kRadToDeg;
	SetActorLocationAndRotation(Home, FRotator(0.0f, CurrentYaw, 0.0f));
	OrbitAngle = Random.FRandRange(0.0f, TreeCore::kTwoPi);

	TreeCore::PropBuildContext Context;
	Context.Terrain = &Terrain;
	Context.WorldPosition = Placement.Position;
	Context.Yaw = Placement.Yaw;
	Context.Radius = Placement.Radius;
	Context.Seed = Placement.Seed;
	const TreeCore::PropMeshSet Set = TreeCore::BuildPropMeshes(Kind, Context);

	UTreeMaterialSubsystem* Materials = UTreeMaterialSubsystem::Get(this);
	TArray<UMaterialInstanceDynamic*> Dynamic;
	TreeMeshAdapter::SetPropSections(Body, Set, Materials, true, Dynamic);
	UMaterialInterface* WingBase = Materials ? Materials->Get(ETreeMaterial::Emissive) : nullptr;
	for (UProceduralMeshComponent* Wing : {WingLeft.Get(), WingRight.Get()})
	{
		const TreeCore::MeshData& WingMesh = Wing == WingLeft.Get() ? Set.WingLeft : Set.WingRight;
		if (WingMesh.IsEmpty())
		{
			continue;
		}
		UMaterialInstanceDynamic* WingMaterial = WingBase ? UMaterialInstanceDynamic::Create(WingBase, this) : nullptr;
		if (TreeMeshAdapter::SetSection(Wing, 0, WingMesh, WingMaterial) && WingMaterial)
		{
			Dynamic.Add(WingMaterial);
		}
	}

	SelectSphere->SetRelativeLocation(TreeMeshAdapter::ToUE(Set.SelectCenter));
	SelectSphere->SetSphereRadius(Set.SelectRadius);
	Interactable->Initialize(UTF8_TO_TCHAR(TreeCore::PropDefinitionId(Kind)), SelectSphere, Placement.Radius);
	Interactable->SetHighlightMaterials(Dynamic);
	Interactable->OnDamaged.AddUObject(this, &AAmbientCreature::HandleDamaged);
	Interactable->OnDied.AddUObject(this, &AAmbientCreature::HandleDied);
	Interactable->OnProtected.AddUObject(this, &AAmbientCreature::HandleProtected);

	StateTimer = Random.FRandRange(Tuning.HareRestMin, Tuning.HareRestMax);
}

float AAmbientCreature::Ground(const FVector2D& P) const
{
	return TreeCore::TerrainHeight(Terrain, static_cast<float>(P.X), static_cast<float>(P.Y));
}

bool AAmbientCreature::IsWalkable(const FVector2D& P) const
{
	using namespace AmbientCreatureInternal;
	if (P.Size() > Terrain.ClearingRadius * kClearingFraction)
	{
		return false;
	}
	if (FVector2D::Distance(P, FVector2D(TreeLocation)) < kTreeKeepOut)
	{
		return false;
	}
	for (const TreeCore::PondShape& Pond : Terrain.Ponds)
	{
		if (FVector2D::Distance(P, FVector2D(Pond.Center.X, Pond.Center.Y)) < Pond.Radius + kPondKeepOut)
		{
			return false;
		}
	}
	return true;
}

FVector2D AAmbientCreature::PickWanderTarget()
{
	using namespace AmbientCreatureInternal;
	const FVector2D Current(GetActorLocation());
	const FVector2D ToHome = FVector2D(Home) - Current;
	const bool bFarFromHome = ToHome.Size() > Tuning.HareWanderRadius;
	for (int32 Attempt = 0; Attempt < kWanderAttempts; ++Attempt)
	{
		float Angle = Random.FRandRange(-PI, PI);
		if (bFarFromHome)
		{
			// Drift back toward home.
			Angle = FMath::Atan2(static_cast<float>(ToHome.Y), static_cast<float>(ToHome.X)) + Random.FRandRange(-1.0f, 1.0f);
		}
		const FVector2D Candidate = Current + FVector2D(FMath::Cos(Angle), FMath::Sin(Angle)) * Tuning.HareHopDistance;
		if (IsWalkable(Candidate))
		{
			return Candidate;
		}
	}
	return Current;
}

FVector2D AAmbientCreature::PickFleeTarget() const
{
	using namespace AmbientCreatureInternal;
	const FVector2D Current(GetActorLocation());
	const FVector2D Away = (Current - FVector2D(TreeLocation)).GetSafeNormal();
	const float BaseAngle = FMath::Atan2(static_cast<float>(Away.Y), static_cast<float>(Away.X));
	// Try straight away first, then fan out.
	const float Offsets[] = {0.0f, 0.5f, -0.5f, 1.0f, -1.0f, 1.6f, -1.6f};
	for (const float Offset : Offsets)
	{
		const float Angle = BaseAngle + Offset;
		const FVector2D Candidate = Current + FVector2D(FMath::Cos(Angle), FMath::Sin(Angle)) * (Tuning.HareHopDistance * kFleeHopScale);
		if (IsWalkable(Candidate))
		{
			return Candidate;
		}
	}
	return Current;
}

FVector2D AAmbientCreature::PickShelterTarget() const
{
	using namespace AmbientCreatureInternal;
	const FVector2D Current(GetActorLocation());
	const FVector2D ToTree = FVector2D(TreeLocation) - Current;
	const float Dist = static_cast<float>(ToTree.Size());
	const float Step = FMath::Min(Tuning.HareHopDistance, Dist - kShelterDistance);
	if (Step <= 1.0f)
	{
		return Current;
	}
	const FVector2D Candidate = Current + ToTree.GetSafeNormal() * Step;
	return IsWalkable(Candidate) ? Candidate : Current;
}

void AAmbientCreature::StartHop(const FVector2D& Target, float Seconds)
{
	HopFrom = FVector2D(GetActorLocation());
	HopTo = Target;
	HopDuration = FMath::Max(Seconds, 0.05f);
	StateTimer = 0.0f;
	HareState = EHareState::Hopping;
	const FVector2D Dir = HopTo - HopFrom;
	if (!Dir.IsNearlyZero())
	{
		CurrentYaw = FMath::RadiansToDegrees(FMath::Atan2(static_cast<float>(Dir.Y), static_cast<float>(Dir.X)));
	}
}

void AAmbientCreature::TickHare(float Dt)
{
	using namespace AmbientCreatureInternal;
	switch (HareState)
	{
	case EHareState::Dead:
		return;
	case EHareState::Resting:
	{
		StateTimer -= Dt;
		if (StateTimer > 0.0f)
		{
			return;
		}
		const FVector2D Current(GetActorLocation());
		FVector2D Target = Current;
		float Seconds = Tuning.HareHopSeconds;
		if (FleeHopsLeft > 0)
		{
			Target = PickFleeTarget();
			Seconds *= kFleeHopTime;
		}
		else if (Interactable->IsProtected())
		{
			Target = PickShelterTarget();
		}
		else
		{
			Target = PickWanderTarget();
		}
		if (Target.Equals(Current, 1.0))
		{
			FleeHopsLeft = 0;
			StateTimer = Random.FRandRange(Tuning.HareRestMin, Tuning.HareRestMax);
			return;
		}
		StartHop(Target, Seconds);
		return;
	}
	case EHareState::Hopping:
	{
		StateTimer += Dt;
		const float T = FMath::Clamp(StateTimer / HopDuration, 0.0f, 1.0f);
		const FVector2D P = FMath::Lerp(HopFrom, HopTo, static_cast<double>(T));
		const float Z = Ground(P) + Tuning.HareHopHeight * FMath::Sin(PI * T);
		SetActorLocationAndRotation(FVector(P.X, P.Y, Z), FRotator(0.0f, CurrentYaw, 0.0f));
		if (T >= 1.0f)
		{
			HareState = EHareState::Resting;
			if (FleeHopsLeft > 0)
			{
				--FleeHopsLeft;
				StateTimer = kChainedHopPause;
			}
			else
			{
				StateTimer = Interactable->IsProtected() ? kChainedHopPause : Random.FRandRange(Tuning.HareRestMin, Tuning.HareRestMax);
			}
		}
		return;
	}
	}
}

void AAmbientCreature::TickMoth(float Dt)
{
	using namespace AmbientCreatureInternal;
	const bool bShelter = Interactable->IsProtected();
	const FVector Center = bShelter ? TreeLocation + FVector(0.0, 0.0, kMothShelterHeight) : Home;
	OrbitAngle += Tuning.MothOrbitSpeed * Dt;
	FlapTime += Dt;
	const FVector Orbit(FMath::Cos(OrbitAngle) * Tuning.MothOrbitRadius, FMath::Sin(OrbitAngle) * Tuning.MothOrbitRadius,
		Tuning.MothBobHeight * FMath::Sin(OrbitAngle * 2.3f));
	const FVector Desired = Center + Orbit;
	const FVector Current = GetActorLocation();
	const FVector Next = FMath::Lerp(Current, Desired, static_cast<double>(TreeCore::SmoothingAlpha(Dt, kMothFollow)));
	const FVector Velocity = Next - Current;
	if (Velocity.SizeSquared2D() > 0.0001)
	{
		CurrentYaw = static_cast<float>(Velocity.Rotation().Yaw);
	}
	SetActorLocationAndRotation(Next, FRotator(0.0f, CurrentYaw, 0.0f));

	const float Flap = Tuning.MothWingFlapDegrees * FMath::Sin(TreeCore::kTwoPi * Tuning.MothWingFlapHz * FlapTime);
	WingLeft->SetRelativeRotation(FRotator(0.0f, 0.0f, Flap));
	WingRight->SetRelativeRotation(FRotator(0.0f, 0.0f, -Flap));
}

void AAmbientCreature::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);
	if (Kind == TreeCore::PropKind::Glowmoth)
	{
		TickMoth(DeltaSeconds);
	}
	else
	{
		TickHare(DeltaSeconds);
	}
}

void AAmbientCreature::HandleDamaged()
{
	if (HareState != EHareState::Dead)
	{
		FleeHopsLeft = FMath::RoundToInt(Tuning.HareFleeHops);
		if (HareState == EHareState::Resting)
		{
			StateTimer = 0.0f;
		}
	}
}

void AAmbientCreature::HandleDied()
{
	HareState = EHareState::Dead;
	FleeHopsLeft = 0;
	const FVector2D P(GetActorLocation());
	// Lies on its side where it fell.
	SetActorLocationAndRotation(FVector(P.X, P.Y, Ground(P)), FRotator(0.0f, CurrentYaw, 90.0f));
}

void AAmbientCreature::HandleProtected()
{
	FleeHopsLeft = 0;
	if (HareState == EHareState::Resting)
	{
		StateTimer = 0.0f;
	}
}
