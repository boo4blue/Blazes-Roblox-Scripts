#include "Time/TreeTimeScaleSubsystem.h"

#include "Engine/World.h"
#include "Kismet/GameplayStatics.h"
#include "Misc/App.h"

UTreeTimeScaleSubsystem* UTreeTimeScaleSubsystem::Get(const UObject* WorldContext)
{
	UWorld* World = WorldContext ? WorldContext->GetWorld() : nullptr;
	return World ? World->GetSubsystem<UTreeTimeScaleSubsystem>() : nullptr;
}

FTreeTimeRequest UTreeTimeScaleSubsystem::RequestTimeScale(float TargetScale, float EaseSeconds)
{
	FTreeTimeRequest Request;
	Request.Id = Stack.Push(TargetScale, EaseSeconds);
	return Request;
}

void UTreeTimeScaleSubsystem::ReleaseTimeScale(FTreeTimeRequest& Request)
{
	if (Request.IsValid())
	{
		Stack.Release(Request.Id);
	}
	Request.Id = TreeCore::TimeScaleStack::kInvalidHandle;
}

void UTreeTimeScaleSubsystem::Tick(float DeltaTime)
{
	Super::Tick(DeltaTime);
	// DeltaTime is dilated; the eased blend must run on undilated wall-clock time.
	Stack.Tick(static_cast<float>(FApp::GetDeltaTime()), RestoreEaseSeconds);
	const float Scale = Stack.GetCurrent();
	if (!FMath::IsNearlyEqual(Scale, LastApplied, 0.0005f))
	{
		UGameplayStatics::SetGlobalTimeDilation(GetWorld(), Scale);
		LastApplied = Scale;
	}
}

TStatId UTreeTimeScaleSubsystem::GetStatId() const
{
	RETURN_QUICK_DECLARE_CYCLE_STAT(UTreeTimeScaleSubsystem, STATGROUP_Tickables);
}

void UTreeTimeScaleSubsystem::Deinitialize()
{
	Stack.ReleaseAll();
	Super::Deinitialize();
}
