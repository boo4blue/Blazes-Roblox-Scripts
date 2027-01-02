#include "UI/ActionButtonWidget.h"

#include "Components/Button.h"
#include "Components/ButtonSlot.h"
#include "Components/HorizontalBox.h"
#include "Components/HorizontalBoxSlot.h"
#include "Components/SizeBox.h"
#include "Components/TextBlock.h"
#include "Components/VerticalBox.h"
#include "Core/HudLayout.h"
#include "UI/TreeIconWidget.h"
#include "UI/TreeUIStyle.h"

UWidget* UActionButtonWidget::BuildContent()
{
	using namespace TreeUIStyle;
	USizeBox* Cell = Make<USizeBox>(TEXT("Cell"));
	Cell->SetHeightOverride(TreeCore::HudMetrics::kActionCellHeight);

	Button = Make<UButton>(TEXT("Button"));
	Button->SetStyle(CellButtonStyle());
	Button->SetTouchMethod(EButtonTouchMethod::DownAndUp);
	Button->SetClickMethod(EButtonClickMethod::DownAndUp);
	Button->OnClicked.AddDynamic(this, &UActionButtonWidget::HandleClicked);
	Cell->SetContent(Button);

	UHorizontalBox* Row = Make<UHorizontalBox>();
	if (UButtonSlot* ButtonSlot = Cast<UButtonSlot>(Button->SetContent(Row)))
	{
		ButtonSlot->SetPadding(FMargin(18.0f, 10.0f));
		ButtonSlot->SetHorizontalAlignment(HAlign_Fill);
		ButtonSlot->SetVerticalAlignment(VAlign_Center);
	}

	Icon = Make<UTreeIconWidget>();
	Icon->SetIconSize(IconMedium);
	Icon->SetStrokeWidth(IconStroke);
	UHorizontalBoxSlot* IconSlot = Row->AddChildToHorizontalBox(Icon);
	IconSlot->SetVerticalAlignment(VAlign_Center);
	IconSlot->SetPadding(FMargin(0.0f, 0.0f, 16.0f, 0.0f));

	UVerticalBox* Texts = Make<UVerticalBox>();
	UHorizontalBoxSlot* TextSlot = Row->AddChildToHorizontalBox(Texts);
	TextSlot->SetVerticalAlignment(VAlign_Center);
	TextSlot->SetSize(FSlateChildSize(ESlateSizeRule::Fill));

	Label = Make<UTextBlock>();
	Label->SetFont(Font(FontBody, true));
	Texts->AddChildToVerticalBox(Label);

	Detail = Make<UTextBlock>();
	Detail->SetFont(Font(FontSmall));
	Detail->SetAutoWrapText(true);
	Texts->AddChildToVerticalBox(Detail);
	return Cell;
}

void UActionButtonWidget::SetView(const FTreeActionView& View)
{
	using namespace TreeUIStyle;
	ActionId = View.ActionId;
	if (!Button)
	{
		TakeWidget(); // builds the widget tree on first use
	}
	if (!Button)
	{
		return;
	}
	const bool bAvailable = View.State == ETreeActionState::Available;
	const bool bLocked = View.State == ETreeActionState::Locked;

	Icon->SetIcon(bLocked ? ETreeIcon::Lock : View.Icon);
	Icon->SetColor(bAvailable ? Accent : (bLocked ? Locked : TextDisabled));
	Label->SetText(View.Label);
	Label->SetColorAndOpacity(FSlateColor(bAvailable ? Text : TextDisabled));

	FText Line;
	if (bAvailable)
	{
		Line = View.StatusText.IsEmpty() ? View.Description
										 : FText::Format(NSLOCTEXT("TreeUI", "DescCost", "{0} ({1})"), View.Description, View.StatusText);
	}
	else
	{
		Line = View.StatusText;
	}
	Detail->SetText(Line);
	Detail->SetColorAndOpacity(FSlateColor(bAvailable ? TextDim : (bLocked ? Locked : Warning)));
	// Greyed look without disabling input (taps on greyed cells explain the reason).
	Button->SetBackgroundColor(bAvailable ? FLinearColor::White : FLinearColor(0.7f, 0.7f, 0.7f, 0.8f));
}

void UActionButtonWidget::HandleClicked()
{
	if (!ActionId.IsEmpty())
	{
		OnChosen.Broadcast(ActionId);
	}
}
