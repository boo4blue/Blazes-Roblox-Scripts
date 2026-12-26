#include "UI/ToastWidget.h"

#include "Components/Border.h"
#include "Components/TextBlock.h"
#include "UI/TreeUIStyle.h"

UWidget* UToastWidget::BuildContent()
{
	UBorder* Frame = Make<UBorder>(TEXT("ToastFrame"));
	Frame->SetBrush(TreeUIStyle::PanelBrush());
	Frame->SetPadding(FMargin(32.0f, 14.0f));
	Frame->SetHorizontalAlignment(HAlign_Center);
	Frame->SetVerticalAlignment(VAlign_Center);
	Frame->SetVisibility(ESlateVisibility::HitTestInvisible);

	Label = Make<UTextBlock>(TEXT("ToastText"));
	Label->SetFont(TreeUIStyle::Font(TreeUIStyle::FontToast, true));
	Label->SetColorAndOpacity(FSlateColor(TreeUIStyle::Text));
	Label->SetJustification(ETextJustify::Center);
	Label->SetShadowOffset(FVector2D(1.0, 1.0));
	Label->SetShadowColorAndOpacity(TreeUIStyle::TextShadow);
	Frame->SetContent(Label);

	SetVisibility(ESlateVisibility::HitTestInvisible);
	SetRenderOpacity(0.0f);
	return Frame;
}

void UToastWidget::Show(const FText& Message, float Seconds)
{
	if (Label)
	{
		Label->SetText(Message);
	}
	Remaining = Seconds;
	SetRenderOpacity(1.0f);
}

void UToastWidget::NativeTick(const FGeometry& MyGeometry, float InDeltaTime)
{
	Super::NativeTick(MyGeometry, InDeltaTime);
	if (Remaining <= 0.0f)
	{
		return;
	}
	Remaining = FMath::Max(0.0f, Remaining - InDeltaTime);
	// Hold, then fade out at the end.
	SetRenderOpacity(FMath::Clamp(Remaining / TreeUIStyle::ToastFadeSeconds, 0.0f, 1.0f));
}
