// Base for widgets whose tree is built in C++ (no Widget Blueprint assets to keep in sync).
// Subclasses implement BuildContent() and return the root widget.
#pragma once

#include "Blueprint/UserWidget.h"
#include "CoreMinimal.h"

#include "TreeNativeWidget.generated.h"

UCLASS(Abstract)
class TREEEVOLUTION_API UTreeNativeWidget : public UUserWidget
{
	GENERATED_BODY()

protected:
	virtual TSharedRef<SWidget> RebuildWidget() override;
	virtual UWidget* BuildContent() PURE_VIRTUAL(UTreeNativeWidget::BuildContent, return nullptr;);

	template <typename T>
	T* Make(FName Name = NAME_None)
	{
		return WidgetTree->ConstructWidget<T>(T::StaticClass(), Name);
	}

	bool bContentBuilt = false;
};
