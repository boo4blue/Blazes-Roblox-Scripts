#include "UI/TreeNativeWidget.h"

#include "Blueprint/WidgetTree.h"

TSharedRef<SWidget> UTreeNativeWidget::RebuildWidget()
{
	if (!WidgetTree)
	{
		WidgetTree = NewObject<UWidgetTree>(this, TEXT("WidgetTree"), RF_Transient);
	}
	if (!bContentBuilt)
	{
		bContentBuilt = true;
		WidgetTree->RootWidget = BuildContent();
	}
	return Super::RebuildWidget();
}
