#include "Player/TreeCameraComponent.h"

#include "Camera/CameraComponent.h"
#include "Core/LookMath.h"
#include "GameFramework/Actor.h"
#include "GameFramework/Pawn.h"
#include "GameFramework/PlayerController.h"
#include "Misc/App.h"

UTreeCameraComponent::UTreeCameraComponent()
{
	PrimaryComponentTick.bCanEverTick = true;
	PrimaryComponentTick.TickGroup = TG_PostPhysics;
}

void UTreeCameraComponent::Setup(UCameraComponent* InCamera, const FTreeCameraTuning& InTuning, const FVector& InCrownTopLocal)
{
	Camera = InCamera;
	Tuning = InTuning;
	CrownTopLocal = InCrownTopLocal;
	if (Sensitivity <= 0.0f)
	{
		Sensitivity = Tuning.DefaultSensitivity; // not yet set from saved settings
	}
	TargetYaw = CurrentYaw = Tuning.StartYaw;
	TargetPitch = CurrentPitch = Tuning.StartPitch;
	ClampTargetPitch();
	CurrentPitch = TargetPitch;
	ModeBlend = Mode == ETreeCameraMode::Canopy ? 1.0f : 0.0f;
}

void UTreeCameraComponent::AddLookDrag(const FVector2D& DeltaPixels, float ViewportHeight)
{
	TreeCore::LookParams Params;
	Params.DegreesPerScreenHeight = Tuning.DegreesPerScreenHeight;
	Params.Sensitivity = Sensitivity;
	Params.bInvertY = bInvertY;
	const TreeCore::Vec2 Degrees = TreeCore::DragToLookDegrees(
		TreeCore::Vec2(static_cast<float>(DeltaPixels.X), static_cast<float>(DeltaPixels.Y)), ViewportHeight, Params);
	// The player looked around: stop steering toward the selection.
	bHasFocus = false;
	TargetYaw = TreeCore::NormalizeAngleDeg(TargetYaw + Degrees.X);
	TargetPitch += Degrees.Y;
	ClampTargetPitch();
}

void UTreeCameraComponent::SetSensitivity(float Value)
{
	Sensitivity = FMath::Clamp(Value, Tuning.MinSensitivity, Tuning.MaxSensitivity);
}

void UTreeCameraComponent::SetMode(ETreeCameraMode NewMode)
{
	Mode = NewMode;
	ClampTargetPitch();
}

void UTreeCameraComponent::ToggleMode()
{
	SetMode(Mode == ETreeCameraMode::Eye ? ETreeCameraMode::Canopy : ETreeCameraMode::Eye);
}

void UTreeCameraComponent::FocusOn(const FVector& WorldPoint)
{
	bHasFocus = true;
	FocusPoint = WorldPoint;
}

void UTreeCameraComponent::ClearFocus()
{
	bHasFocus = false;
}

void UTreeCameraComponent::ClampTargetPitch()
{
	const bool bCanopy = Mode == ETreeCameraMode::Canopy;
	const float MinPitch = bCanopy ? Tuning.CanopyMinPitch : Tuning.EyeMinPitch;
	const float MaxPitch = bCanopy ? Tuning.CanopyMaxPitch : Tuning.EyeMaxPitch;
	TargetPitch = FMath::Clamp(TargetPitch, MinPitch, MaxPitch);
}

void UTreeCameraComponent::ComputePose(ETreeCameraMode ForMode, float YawDeg, float PitchDeg, FVector& OutLocation, float& OutFov) const
{
	const AActor* Owner = GetOwner();
	const FVector Base = Owner ? Owner->GetActorLocation() : FVector::ZeroVector;
	if (ForMode == ETreeCameraMode::Eye)
	{
		// Pull back horizontally so the crown's own leaves frame the bottom of the view.
		const FVector Flat = FRotator(0.0f, YawDeg, 0.0f).Vector();
		const FVector Pivot = Base + CrownTopLocal + FVector(0.0, 0.0, Tuning.EyeHeightAboveCrown);
		OutLocation = Pivot - Flat * Tuning.EyePullBack;
		OutFov = Tuning.EyeFieldOfView;
	}
	else
	{
		const FVector Forward = FRotator(PitchDeg, YawDeg, 0.0f).Vector();
		const FVector Pivot = Base + FVector(0.0, 0.0, Tuning.CanopyPivotHeight);
		OutLocation = Pivot - Forward * Tuning.CanopyDistance;
		OutFov = Tuning.CanopyFieldOfView;
	}
}

void UTreeCameraComponent::UpdateFocusTarget()
{
	const APawn* Pawn = Cast<APawn>(GetOwner());
	const APlayerController* PC = Pawn ? Cast<APlayerController>(Pawn->GetController()) : nullptr;
	if (!PC || !Camera)
	{
		return;
	}
	int32 Width = 0;
	int32 Height = 0;
	PC->GetViewportSize(Width, Height);
	if (Width <= 0 || Height <= 0)
	{
		return;
	}
	// Angular offset between the screen centre and the desired framing point, measured with the
	// live projection (correct for every aspect ratio and FOV axis constraint).
	FVector CenterOrigin;
	FVector CenterDir;
	FVector FrameOrigin;
	FVector FrameDir;
	if (!PC->DeprojectScreenPositionToWorld(Width * 0.5f, Height * 0.5f, CenterOrigin, CenterDir) ||
		!PC->DeprojectScreenPositionToWorld(Width * Tuning.FocusScreenX, Height * Tuning.FocusScreenY, FrameOrigin, FrameDir))
	{
		return;
	}
	const FRotator CenterRot = CenterDir.Rotation();
	const FRotator FrameRot = FrameDir.Rotation();
	const float OffsetYaw = TreeCore::AngleDeltaDeg(static_cast<float>(CenterRot.Yaw), static_cast<float>(FrameRot.Yaw));
	const float OffsetPitch = static_cast<float>(FrameRot.Pitch - CenterRot.Pitch);

	const FRotator ToPoint = (FocusPoint - Camera->GetComponentLocation()).Rotation();
	TargetYaw = TreeCore::NormalizeAngleDeg(static_cast<float>(ToPoint.Yaw) - OffsetYaw);
	TargetPitch = static_cast<float>(ToPoint.Pitch) - OffsetPitch;
	ClampTargetPitch();
}

void UTreeCameraComponent::TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction)
{
	Super::TickComponent(DeltaTime, TickType, ThisTickFunction);
	if (!Camera)
	{
		return;
	}
	// Real (undilated) time: the camera must stay smooth while the world is in slow motion.
	const float RealDt = FMath::Min(static_cast<float>(FApp::GetDeltaTime()), 0.1f);

	if (bHasFocus)
	{
		UpdateFocusTarget();
	}
	const float RotationTc = bHasFocus ? Tuning.FocusSmoothing : Tuning.RotationSmoothing;
	const float RotAlpha = TreeCore::SmoothingAlpha(RealDt, RotationTc);
	CurrentYaw = TreeCore::NormalizeAngleDeg(CurrentYaw + TreeCore::AngleDeltaDeg(CurrentYaw, TargetYaw) * RotAlpha);
	CurrentPitch += (TargetPitch - CurrentPitch) * RotAlpha;

	const float ModeTarget = Mode == ETreeCameraMode::Canopy ? 1.0f : 0.0f;
	ModeBlend += (ModeTarget - ModeBlend) * TreeCore::SmoothingAlpha(RealDt, Tuning.ModeTransitionSmoothing);

	FVector EyeLocation;
	FVector CanopyLocation;
	float EyeFov = 0.0f;
	float CanopyFov = 0.0f;
	ComputePose(ETreeCameraMode::Eye, CurrentYaw, CurrentPitch, EyeLocation, EyeFov);
	ComputePose(ETreeCameraMode::Canopy, CurrentYaw, CurrentPitch, CanopyLocation, CanopyFov);
	const float Blend = FMath::SmoothStep(0.0f, 1.0f, ModeBlend);

	Camera->SetWorldLocationAndRotation(FMath::Lerp(EyeLocation, CanopyLocation, Blend), FRotator(CurrentPitch, CurrentYaw, 0.0f));
	Camera->SetFieldOfView(FMath::Lerp(EyeFov, CanopyFov, Blend));
}

FVector UTreeCameraComponent::GetViewLocation() const
{
	return Camera ? Camera->GetComponentLocation() : FVector::ZeroVector;
}

FRotator UTreeCameraComponent::GetViewRotation() const
{
	return Camera ? Camera->GetComponentRotation() : FRotator::ZeroRotator;
}
