#include "Input/TreeTouchInputComponent.h"

#include "GameFramework/PlayerController.h"
#include "HAL/PlatformTime.h"

void UTreeTouchInputComponent::Configure(const FTreeInputTuning& Tuning)
{
	TreeCore::GestureParams Params;
	Params.TapSlopFraction = Tuning.TapSlopFraction;
	Params.TapMaxSeconds = Tuning.TapMaxSeconds;
	Params.LookZoneStartFraction = Tuning.LookZoneStartFraction;
	Classifier.SetParams(Params);
}

FVector2D UTreeTouchInputComponent::GetViewportSize() const
{
	int32 Width = 0;
	int32 Height = 0;
	if (const APlayerController* PC = Cast<APlayerController>(GetOwner()))
	{
		PC->GetViewportSize(Width, Height);
	}
	return FVector2D(FMath::Max(Width, 1), FMath::Max(Height, 1));
}

void UTreeTouchInputComponent::HandleTouchBegan(int32 TouchId, const FVector2D& Position)
{
	const FVector2D Size = GetViewportSize();
	Classifier.TouchBegan(TouchId, TreeCore::Vec2(static_cast<float>(Position.X), static_cast<float>(Position.Y)),
		FPlatformTime::Seconds(), TreeCore::Vec2(static_cast<float>(Size.X), static_cast<float>(Size.Y)));
}

void UTreeTouchInputComponent::HandleTouchMoved(int32 TouchId, const FVector2D& Position)
{
	Dispatch(Classifier.TouchMoved(TouchId, TreeCore::Vec2(static_cast<float>(Position.X), static_cast<float>(Position.Y)),
		FPlatformTime::Seconds()));
}

void UTreeTouchInputComponent::HandleTouchEnded(int32 TouchId, const FVector2D& Position)
{
	Dispatch(Classifier.TouchEnded(TouchId, TreeCore::Vec2(static_cast<float>(Position.X), static_cast<float>(Position.Y)),
		FPlatformTime::Seconds()));
}

void UTreeTouchInputComponent::CancelAllTouches()
{
	Classifier.CancelAll();
}

void UTreeTouchInputComponent::Dispatch(const TreeCore::GestureEvent& Event)
{
	switch (Event.Type)
	{
	case TreeCore::GestureEvent::EType::LookDelta:
		OnLookDrag.Broadcast(FVector2D(Event.Delta.X, Event.Delta.Y), static_cast<float>(GetViewportSize().Y));
		break;
	case TreeCore::GestureEvent::EType::Tap:
		OnTap.Broadcast(FVector2D(Event.Position.X, Event.Position.Y));
		break;
	case TreeCore::GestureEvent::EType::None:
		break;
	}
}
