// Centralized world time-scale manager. Systems request a slow-down and get a handle back; the
// slowest active request wins and the result eases in/out in REAL time. Widgets (Slate ticks on
// real time) and the camera (uses FApp::GetDeltaTime) are never slowed.
#pragma once

#include "CoreMinimal.h"
#include "Core/TimeScaleStack.h"
#include "Subsystems/WorldSubsystem.h"

#include "TreeTimeScaleSubsystem.generated.h"

USTRUCT(BlueprintType)
struct FTreeTimeRequest
{
	GENERATED_BODY()

	uint32 Id = TreeCore::TimeScaleStack::kInvalidHandle;
	bool IsValid() const { return Id != TreeCore::TimeScaleStack::kInvalidHandle; }
};

UCLASS()
class TREEEVOLUTION_API UTreeTimeScaleSubsystem : public UTickableWorldSubsystem
{
	GENERATED_BODY()

public:
	static UTreeTimeScaleSubsystem* Get(const UObject* WorldContext);

	// Returns a handle to release later. EaseSeconds: how quickly time reaches TargetScale.
	FTreeTimeRequest RequestTimeScale(float TargetScale, float EaseSeconds);
	// Safe to call with an invalid / already released handle. Resets the handle.
	void ReleaseTimeScale(FTreeTimeRequest& Request);

	float GetCurrentScale() const { return Stack.GetCurrent(); }
	float GetTargetScale() const { return Stack.GetTarget(); }

	// Ease time used when returning toward normal speed.
	void SetRestoreEaseSeconds(float Seconds) { RestoreEaseSeconds = Seconds; }

	virtual void Tick(float DeltaTime) override;
	virtual TStatId GetStatId() const override;
	virtual void Deinitialize() override;

private:
	TreeCore::TimeScaleStack Stack;
	float RestoreEaseSeconds = 0.25f;
	float LastApplied = 1.0f;
};
