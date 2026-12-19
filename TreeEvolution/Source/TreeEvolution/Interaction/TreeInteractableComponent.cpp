#include "Interaction/TreeInteractableComponent.h"

#include "Components/SphereComponent.h"
#include "Data/TreeDataSubsystem.h"
#include "Engine/World.h"
#include "Interaction/TreeSelectionTrace.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Mesh/TreeMaterialSubsystem.h"
#include "Misc/App.h"

UTreeInteractableComponent::UTreeInteractableComponent()
{
	PrimaryComponentTick.bCanEverTick = true;
	PrimaryComponentTick.TickInterval = 0.0f;
}

void UTreeInteractableComponent::Initialize(const FString& InDefinitionId, USphereComponent* SelectionSphere, float InFootprintRadius)
{
	DefinitionId = InDefinitionId;
	Sphere = SelectionSphere;
	FootprintRadius = InFootprintRadius;
	if (Sphere)
	{
		Sphere->SetCollisionEnabled(ECollisionEnabled::QueryOnly);
		Sphere->SetCollisionResponseToAllChannels(ECR_Ignore);
		Sphere->SetCollisionResponseToChannel(TreeSelection::InteractChannel, ECR_Block);
		Sphere->SetGenerateOverlapEvents(false);
		Sphere->SetCanEverAffectNavigation(false);
	}
	ConfigurePool();
	Health = GetMaxHealth();
}

void UTreeInteractableComponent::SetHighlightMaterials(const TArray<UMaterialInstanceDynamic*>& Materials)
{
	HighlightMaterials.Reset();
	for (UMaterialInstanceDynamic* Material : Materials)
	{
		HighlightMaterials.Add(Material);
	}
	LastHighlightApplied = -1.0f;
	LastDepletionApplied = -1.0f;
}

const FTreeObjectDef* UTreeInteractableComponent::GetDefinition() const
{
	const UTreeDataSubsystem* Data = UTreeDataSubsystem::Get(this);
	return Data ? Data->FindObject(DefinitionId) : nullptr;
}

void UTreeInteractableComponent::ChangeDefinition(const FString& NewDefinitionId)
{
	DefinitionId = NewDefinitionId;
	bAnalyzed = false;
	ConfigurePool();
	OnDefinitionChanged.Broadcast();
}

void UTreeInteractableComponent::ConfigurePool()
{
	Pool = TreeCore::ResourcePool();
	if (const FTreeObjectDef* Def = GetDefinition())
	{
		for (const FTreeResourceHold& Hold : Def->Holds)
		{
			Pool.Configure(TreeTypes::ToCore(Hold.Resource), Hold.Capacity, Hold.StartFraction, Hold.RegenPerSecond);
		}
	}
}

float UTreeInteractableComponent::Take(ETreeResource Resource, float Amount)
{
	return Pool.Take(TreeTypes::ToCore(Resource), Amount);
}

float UTreeInteractableComponent::WorldTime() const
{
	const UWorld* World = GetWorld();
	return World ? static_cast<float>(World->GetTimeSeconds()) : 0.0f;
}

bool UTreeInteractableComponent::IsProtected() const
{
	return ProtectedUntil > WorldTime();
}

float UTreeInteractableComponent::GetMaxHealth() const
{
	const FTreeObjectDef* Def = GetDefinition();
	return Def ? Def->MaxHealth : 0.0f;
}

void UTreeInteractableComponent::Consume()
{
	if (bConsumed)
	{
		return;
	}
	bConsumed = true;
	const FTreeObjectDef* Def = GetDefinition();
	RespawnAt = (Def && Def->RespawnSeconds > 0.0f) ? WorldTime() + Def->RespawnSeconds : -1.0f;
	UpdateSelectionCollision();
	OnConsumed.Broadcast();
}

void UTreeInteractableComponent::ApplyDamage(float Amount)
{
	if (bDead || Amount <= 0.0f)
	{
		return;
	}
	Health = FMath::Max(0.0f, Health - Amount);
	OnDamaged.Broadcast();
	if (Health <= 0.0f)
	{
		bDead = true;
		const FTreeObjectDef* Def = GetDefinition();
		const FString Remains = Def ? Def->RemainsId : FString();
		OnDied.Broadcast();
		if (!Remains.IsEmpty())
		{
			// The body stays in the world as a new, interactable object.
			bDead = false;
			ChangeDefinition(Remains);
			Health = 0.0f;
		}
		UpdateSelectionCollision();
	}
}

void UTreeInteractableComponent::Protect(float Seconds)
{
	ProtectedUntil = WorldTime() + Seconds;
	OnProtected.Broadcast();
}

void UTreeInteractableComponent::SetSelected(bool bSelected)
{
	bIsSelected = bSelected;
	if (!bSelected)
	{
		ApplyHighlight(0.0f);
	}
}

FVector UTreeInteractableComponent::GetFocusPoint() const
{
	if (Sphere)
	{
		return Sphere->GetComponentLocation();
	}
	const AActor* Owner = GetOwner();
	return Owner ? Owner->GetActorLocation() : FVector::ZeroVector;
}

float UTreeInteractableComponent::GetSelectRadius() const
{
	return Sphere ? Sphere->GetScaledSphereRadius() : FootprintRadius;
}

float UTreeInteractableComponent::HorizontalDistanceFrom(const FVector& Point) const
{
	const AActor* Owner = GetOwner();
	if (!Owner)
	{
		return 0.0f;
	}
	const float Dist = static_cast<float>(FVector::Dist2D(Owner->GetActorLocation(), Point));
	return FMath::Max(0.0f, Dist - FootprintRadius);
}

void UTreeInteractableComponent::UpdateSelectionCollision()
{
	if (Sphere)
	{
		Sphere->SetCollisionEnabled(IsAvailable() ? ECollisionEnabled::QueryOnly : ECollisionEnabled::NoCollision);
	}
}

void UTreeInteractableComponent::ApplyHighlight(float Amount)
{
	if (FMath::IsNearlyEqual(Amount, LastHighlightApplied, 0.01f))
	{
		return;
	}
	LastHighlightApplied = Amount;
	const UTreeDataSubsystem* Data = UTreeDataSubsystem::Get(this);
	const FLinearColor Color = Data ? Data->GetTuning().Interaction.HighlightColor : FLinearColor::Green;
	for (UMaterialInstanceDynamic* Material : HighlightMaterials)
	{
		if (Material)
		{
			Material->SetScalarParameterValue(TreeMaterialParams::HighlightAmount, Amount);
			Material->SetVectorParameterValue(TreeMaterialParams::HighlightColor, Color);
		}
	}
}

void UTreeInteractableComponent::TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction)
{
	Super::TickComponent(DeltaTime, TickType, ThisTickFunction);

	if (bConsumed)
	{
		if (RespawnAt > 0.0f && WorldTime() >= RespawnAt)
		{
			bConsumed = false;
			RespawnAt = -1.0f;
			Pool.Refill();
			UpdateSelectionCollision();
			OnRespawned.Broadcast();
		}
		return;
	}
	Pool.Tick(DeltaTime);

	const float Depletion = Pool.DepletionFraction();
	if (!FMath::IsNearlyEqual(Depletion, LastDepletionApplied, 0.01f))
	{
		LastDepletionApplied = Depletion;
		for (UMaterialInstanceDynamic* Material : HighlightMaterials)
		{
			if (Material)
			{
				Material->SetScalarParameterValue(TreeMaterialParams::Depletion, Depletion);
			}
		}
	}
	if (bIsSelected)
	{
		// Pulse on real time so the highlight stays lively in slow motion.
		const UTreeDataSubsystem* Data = UTreeDataSubsystem::Get(this);
		const float Speed = Data ? Data->GetTuning().Interaction.HighlightPulseSpeed : 3.0f;
		const float Pulse = 0.65f + 0.35f * FMath::Sin(static_cast<float>(FApp::GetCurrentTime()) * Speed);
		ApplyHighlight(Pulse);
	}
}
