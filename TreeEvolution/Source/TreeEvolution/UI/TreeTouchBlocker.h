// A native widget that swallows every touch / click landing on it, so touching a panel never
// reaches the game viewport (no camera rotation, no accidental world selection behind UI).
#pragma once

#include "CoreMinimal.h"
#include "UI/TreeNativeWidget.h"

#include "TreeTouchBlocker.generated.h"

UCLASS(Abstract)
class TREEEVOLUTION_API UTreeTouchBlocker : public UTreeNativeWidget
{
	GENERATED_BODY()

protected:
	virtual void NativeOnInitialized() override;
	virtual FReply NativeOnTouchStarted(const FGeometry& InGeometry, const FPointerEvent& InGestureEvent) override;
	virtual FReply NativeOnTouchMoved(const FGeometry& InGeometry, const FPointerEvent& InGestureEvent) override;
	virtual FReply NativeOnTouchEnded(const FGeometry& InGeometry, const FPointerEvent& InGestureEvent) override;
	virtual FReply NativeOnMouseButtonDown(const FGeometry& InGeometry, const FPointerEvent& InMouseEvent) override;
	virtual FReply NativeOnMouseButtonUp(const FGeometry& InGeometry, const FPointerEvent& InMouseEvent) override;
};
