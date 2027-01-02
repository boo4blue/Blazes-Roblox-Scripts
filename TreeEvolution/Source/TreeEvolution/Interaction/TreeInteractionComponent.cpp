#include "Interaction/TreeInteractionComponent.h"

#include "Data/TreeDataSubsystem.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "Interaction/TreeInteractableComponent.h"
#include "Interaction/TreeSelectionTrace.h"
#include "Player/TreeCameraComponent.h"
#include "Player/TreePawn.h"
#include "Player/TreeProgressComponent.h"
#include "Resources/TreeResourceComponent.h"
#include "World/ResourceWisp.h"

UTreeInteractionComponent::UTreeInteractionComponent()
{
	PrimaryComponentTick.bCanEverTick = true;
}

FTreeActorContext UTreeInteractionComponent::MakeContext() const
{
	FTreeActorContext Context;
	if (const AActor* Owner = GetOwner())
	{
		Context.Resources = Owner->FindComponentByClass<UTreeResourceComponent>();
		Context.Progress = Owner->FindComponentByClass<UTreeProgressComponent>();
		Context.TrunkLocation = Owner->GetActorLocation();
	}
	return Context;
}

void UTreeInteractionComponent::HandleTap(const FVector2D& ScreenPixels)
{
	const APawn* Pawn = Cast<APawn>(GetOwner());
	const APlayerController* PC = Pawn ? Cast<APlayerController>(Pawn->GetController()) : nullptr;
	const UTreeDataSubsystem* Data = UTreeDataSubsystem::Get(this);
	if (!PC || !Data)
	{
		return;
	}
	const FTreeInputTuning& Input = Data->GetTuning().Input;
	UTreeInteractableComponent* Hit =
		TreeSelection::FindAtScreenPosition(PC, ScreenPixels, Input.SelectionMaxDistance, Input.SelectionSweepRadius, GetOwner());
	if (Hit)
	{
		Select(Hit);
	}
	else
	{
		Deselect();
	}
}

void UTreeInteractionComponent::Select(UTreeInteractableComponent* Target)
{
	if (!Target || !Target->IsAvailable())
	{
		Deselect();
		return;
	}
	if (Selection.Get() == Target)
	{
		return;
	}
	if (UTreeInteractableComponent* Old = Selection.Get())
	{
		Old->SetSelected(false);
	}
	Selection = Target;
	bShowDetails = false;
	Target->SetSelected(true);

	const UTreeDataSubsystem* Data = UTreeDataSubsystem::Get(this);
	UTreeTimeScaleSubsystem* Time = UTreeTimeScaleSubsystem::Get(this);
	if (Data && Time && !SlowRequest.IsValid())
	{
		SlowRequest = Time->RequestTimeScale(Data->GetTuning().Time.SelectionTimeScale, Data->GetTuning().Time.SlowEaseSeconds);
	}
	if (UTreeCameraComponent* Rig = GetOwner()->FindComponentByClass<UTreeCameraComponent>())
	{
		Rig->FocusOn(Target->GetFocusPoint());
	}
	OnSelectionChanged.Broadcast(Target);
}

void UTreeInteractionComponent::Deselect()
{
	UTreeInteractableComponent* Old = Selection.Get();
	const bool bHadSelection = Old != nullptr || SlowRequest.IsValid();
	if (Old)
	{
		Old->SetSelected(false);
	}
	Selection.Reset();
	bShowDetails = false;
	if (UTreeTimeScaleSubsystem* Time = UTreeTimeScaleSubsystem::Get(this))
	{
		Time->ReleaseTimeScale(SlowRequest);
	}
	if (UTreeCameraComponent* Rig = GetOwner() ? GetOwner()->FindComponentByClass<UTreeCameraComponent>() : nullptr)
	{
		Rig->ClearFocus();
	}
	if (bHadSelection)
	{
		OnSelectionChanged.Broadcast(nullptr);
	}
}

void UTreeInteractionComponent::ExecuteAction(const FString& ActionId)
{
	UTreeInteractableComponent* Target = Selection.Get();
	const UTreeDataSubsystem* Data = UTreeDataSubsystem::Get(this);
	UTreeResourceComponent* Resources = GetOwner()->FindComponentByClass<UTreeResourceComponent>();
	if (!Target || !Data || !Resources)
	{
		return;
	}
	const FTreeActionOutcome Outcome = TreeActionExecutor::Execute(*Data, ActionId, *Target, *Resources, MakeContext());
	if (!Outcome.Message.IsEmpty())
	{
		OnMessage.Broadcast(Outcome.Message);
	}
	if (!Outcome.bSucceeded)
	{
		OnSelectionRefresh.Broadcast();
		return;
	}
	if (Outcome.Gained.Num() > 0)
	{
		LaunchWisps(*Target, Outcome.Gained);
	}
	if (Outcome.bShowInspectDetails)
	{
		bShowDetails = true;
	}
	if (Outcome.bTargetGone || !Target->IsAvailable())
	{
		Deselect();
	}
	else
	{
		OnSelectionRefresh.Broadcast();
	}
}

void UTreeInteractionComponent::LaunchWisps(const UTreeInteractableComponent& From, const TArray<FTreeResourceAmount>& Gained)
{
	ATreePawn* Tree = Cast<ATreePawn>(GetOwner());
	const UTreeDataSubsystem* Data = UTreeDataSubsystem::Get(this);
	if (!Tree || !Data)
	{
		return;
	}
	const float Flight = Data->GetTuning().Interaction.WispFlightSeconds;
	for (int32 I = 0; I < Gained.Num(); ++I)
	{
		const FLinearColor Color = Data->GetResource(Gained[I].Resource).Color;
		// Stagger multiple resources so they read as separate streams.
		AResourceWisp::Launch(GetWorld(), From.GetFocusPoint(), Tree, Color, Flight, 0.12f * static_cast<float>(I));
	}
}

void UTreeInteractionComponent::TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction)
{
	Super::TickComponent(DeltaTime, TickType, ThisTickFunction);
	UTreeInteractableComponent* Target = Selection.Get();
	if (!Target)
	{
		if (SlowRequest.IsValid())
		{
			Deselect(); // selection destroyed under us
		}
		return;
	}
	if (!Target->IsAvailable())
	{
		Deselect();
		return;
	}
	if (UTreeCameraComponent* Rig = GetOwner()->FindComponentByClass<UTreeCameraComponent>())
	{
		Rig->UpdateFocusPoint(Target->GetFocusPoint()); // creatures move
	}
}

void UTreeInteractionComponent::EndPlay(const EEndPlayReason::Type EndPlayReason)
{
	if (UTreeTimeScaleSubsystem* Time = UTreeTimeScaleSubsystem::Get(this))
	{
		Time->ReleaseTimeScale(SlowRequest);
	}
	Super::EndPlay(EndPlayReason);
}
