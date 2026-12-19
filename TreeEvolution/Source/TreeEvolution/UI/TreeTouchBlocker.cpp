#include "UI/TreeTouchBlocker.h"

void UTreeTouchBlocker::NativeOnInitialized()
{
	Super::NativeOnInitialized();
	// Must be hit-testable itself (UserWidgets default to letting hits through to children only).
	SetVisibility(ESlateVisibility::Visible);
}

FReply UTreeTouchBlocker::NativeOnTouchStarted(const FGeometry& InGeometry, const FPointerEvent& InGestureEvent)
{
	return FReply::Handled();
}

FReply UTreeTouchBlocker::NativeOnTouchMoved(const FGeometry& InGeometry, const FPointerEvent& InGestureEvent)
{
	return FReply::Handled();
}

FReply UTreeTouchBlocker::NativeOnTouchEnded(const FGeometry& InGeometry, const FPointerEvent& InGestureEvent)
{
	return FReply::Handled();
}

FReply UTreeTouchBlocker::NativeOnMouseButtonDown(const FGeometry& InGeometry, const FPointerEvent& InMouseEvent)
{
	return FReply::Handled();
}

FReply UTreeTouchBlocker::NativeOnMouseButtonUp(const FGeometry& InGeometry, const FPointerEvent& InMouseEvent)
{
	return FReply::Handled();
}
