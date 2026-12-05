#include "World/TreePlayerController.h"

#include "Blueprint/UserWidget.h"
#include "Components/InputComponent.h"
#include "Data/TreeDataSubsystem.h"
#include "Input/TreeTouchInputComponent.h"
#include "Interaction/TreeInteractionComponent.h"
#include "Misc/CoreDelegates.h"
#include "Player/TreeCameraComponent.h"
#include "Player/TreePawn.h"
#include "Settings/TreeUserSettings.h"
#include "UI/TreeHUDWidget.h"

ATreePlayerController::ATreePlayerController()
{
	TouchInput = CreateDefaultSubobject<UTreeTouchInputComponent>(TEXT("TouchInput"));
	bEnableTouchEvents = true;
	bEnableClickEvents = false;
	bShowMouseCursor = true; // desktop / PIE testing; mobile has no cursor
}

ATreePawn* ATreePlayerController::GetTreePawn() const
{
	return Cast<ATreePawn>(GetPawn());
}

void ATreePlayerController::BeginPlay()
{
	Super::BeginPlay();
	if (!IsLocalController())
	{
		return;
	}
	if (const UTreeDataSubsystem* Data = UTreeDataSubsystem::Get(this))
	{
		TouchInput->Configure(Data->GetTuning().Input);
		if (UTreeTimeScaleSubsystem* Time = UTreeTimeScaleSubsystem::Get(this))
		{
			Time->SetRestoreEaseSeconds(Data->GetTuning().Time.RestoreEaseSeconds);
		}
	}
	TouchInput->OnLookDrag.AddUObject(this, &ATreePlayerController::OnLookDrag);
	TouchInput->OnTap.AddUObject(this, &ATreePlayerController::OnTap);
	DeactivateHandle = FCoreDelegates::ApplicationWillDeactivateDelegate.AddUObject(this, &ATreePlayerController::OnAppDeactivated);

	Settings = UTreeUserSettings::LoadOrCreate();
	ApplySettingsToPawn();

	// Game + UI: widgets get first refusal on every touch; whatever they do not consume reaches
	// the touch bindings below.
	FInputModeGameAndUI Mode;
	Mode.SetLockMouseToViewportBehavior(EMouseLockMode::DoNotLock);
	Mode.SetHideCursorDuringCapture(false);
	SetInputMode(Mode);

	HUD = CreateWidget<UTreeHUDWidget>(this, UTreeHUDWidget::StaticClass());
	if (HUD)
	{
		HUD->AddToViewport(0);
	}
}

void ATreePlayerController::EndPlay(const EEndPlayReason::Type EndPlayReason)
{
	FCoreDelegates::ApplicationWillDeactivateDelegate.Remove(DeactivateHandle);
	if (UTreeTimeScaleSubsystem* Time = UTreeTimeScaleSubsystem::Get(this))
	{
		Time->ReleaseTimeScale(SettingsSlowRequest);
	}
	Super::EndPlay(EndPlayReason);
}

void ATreePlayerController::SetupInputComponent()
{
	Super::SetupInputComponent();
	InputComponent->BindTouch(IE_Pressed, this, &ATreePlayerController::OnTouchPressed);
	InputComponent->BindTouch(IE_Repeat, this, &ATreePlayerController::OnTouchMoved);
	InputComponent->BindTouch(IE_Released, this, &ATreePlayerController::OnTouchReleased);
}

void ATreePlayerController::OnPossess(APawn* InPawn)
{
	Super::OnPossess(InPawn);
	ApplySettingsToPawn();
}

void ATreePlayerController::OnTouchPressed(ETouchIndex::Type FingerIndex, FVector Location)
{
	if (!bSettingsOpen)
	{
		TouchInput->HandleTouchBegan(static_cast<int32>(FingerIndex), FVector2D(Location.X, Location.Y));
	}
}

void ATreePlayerController::OnTouchMoved(ETouchIndex::Type FingerIndex, FVector Location)
{
	TouchInput->HandleTouchMoved(static_cast<int32>(FingerIndex), FVector2D(Location.X, Location.Y));
}

void ATreePlayerController::OnTouchReleased(ETouchIndex::Type FingerIndex, FVector Location)
{
	TouchInput->HandleTouchEnded(static_cast<int32>(FingerIndex), FVector2D(Location.X, Location.Y));
}

void ATreePlayerController::OnLookDrag(const FVector2D& DeltaPixels, float ViewportHeight)
{
	if (ATreePawn* Tree = GetTreePawn())
	{
		Tree->GetCameraRig()->AddLookDrag(DeltaPixels, ViewportHeight);
	}
}

void ATreePlayerController::OnTap(const FVector2D& ScreenPixels)
{
	if (ATreePawn* Tree = GetTreePawn())
	{
		Tree->GetInteraction()->HandleTap(ScreenPixels);
	}
}

void ATreePlayerController::OnAppDeactivated()
{
	TouchInput->CancelAllTouches();
}

void ATreePlayerController::ApplySettingsToPawn()
{
	ATreePawn* Tree = GetTreePawn();
	if (!Tree || !Settings)
	{
		return;
	}
	UTreeCameraComponent* Rig = Tree->GetCameraRig();
	if (Settings->LookSensitivity > 0.0f)
	{
		Rig->SetSensitivity(Settings->LookSensitivity);
	}
	Rig->SetInvertY(Settings->bInvertY);
}

float ATreePlayerController::GetLookSensitivity() const
{
	const ATreePawn* Tree = GetTreePawn();
	return Tree ? Tree->GetCameraRig()->GetSensitivity() : 1.0f;
}

bool ATreePlayerController::GetInvertY() const
{
	const ATreePawn* Tree = GetTreePawn();
	return Tree && Tree->GetCameraRig()->GetInvertY();
}

void ATreePlayerController::SetLookSensitivity(float Value)
{
	if (ATreePawn* Tree = GetTreePawn())
	{
		Tree->GetCameraRig()->SetSensitivity(Value);
		if (Settings)
		{
			Settings->LookSensitivity = Tree->GetCameraRig()->GetSensitivity();
		}
	}
}

void ATreePlayerController::SetInvertY(bool bInvert)
{
	if (ATreePawn* Tree = GetTreePawn())
	{
		Tree->GetCameraRig()->SetInvertY(bInvert);
	}
	if (Settings)
	{
		Settings->bInvertY = bInvert;
	}
}

void ATreePlayerController::SetSettingsOpen(bool bOpen)
{
	if (bOpen == bSettingsOpen)
	{
		return;
	}
	bSettingsOpen = bOpen;
	TouchInput->CancelAllTouches();
	UTreeTimeScaleSubsystem* Time = UTreeTimeScaleSubsystem::Get(this);
	const UTreeDataSubsystem* Data = UTreeDataSubsystem::Get(this);
	if (bOpen && Time && Data)
	{
		SettingsSlowRequest = Time->RequestTimeScale(Data->GetTuning().Time.SettingsTimeScale, Data->GetTuning().Time.SlowEaseSeconds);
	}
	else if (Time)
	{
		Time->ReleaseTimeScale(SettingsSlowRequest);
		if (Settings)
		{
			Settings->Save();
		}
	}
}

void ATreePlayerController::ToggleCameraMode()
{
	if (ATreePawn* Tree = GetTreePawn())
	{
		Tree->GetCameraRig()->ToggleMode();
	}
}
