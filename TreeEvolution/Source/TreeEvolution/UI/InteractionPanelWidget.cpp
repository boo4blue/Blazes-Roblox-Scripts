#include "UI/InteractionPanelWidget.h"

#include "Components/Border.h"
#include "Components/Button.h"
#include "Components/ButtonSlot.h"
#include "Components/HorizontalBox.h"
#include "Components/HorizontalBoxSlot.h"
#include "Components/SizeBox.h"
#include "Components/TextBlock.h"
#include "Components/UniformGridPanel.h"
#include "Components/UniformGridSlot.h"
#include "Components/VerticalBox.h"
#include "Components/VerticalBoxSlot.h"
#include "Core/HudLayout.h"
#include "Data/TreeDataSubsystem.h"
#include "Interaction/TreeInteractableComponent.h"
#include "UI/TreeIconWidget.h"
#include "UI/TreeUIStyle.h"

#define LOCTEXT_NAMESPACE "TreeUI"

UWidget* UInteractionPanelWidget::BuildContent()
{
	using namespace TreeUIStyle;
	namespace HM = TreeCore::HudMetrics;

	UBorder* Frame = Make<UBorder>(TEXT("PanelFrame"));
	Frame->SetBrush(PanelBrush());
	Frame->SetPadding(FMargin(HM::kPanelPadding));
	UVerticalBox* Column = Make<UVerticalBox>();
	Frame->SetContent(Column);

	// ---- Header: category icon | name + category | close
	USizeBox* HeaderBox = Make<USizeBox>();
	HeaderBox->SetHeightOverride(HM::kPanelHeaderHeight);
	UHorizontalBox* Header = Make<UHorizontalBox>();
	HeaderBox->SetContent(Header);
	Column->AddChildToVerticalBox(HeaderBox);

	CategoryIcon = Make<UTreeIconWidget>();
	CategoryIcon->SetIconSize(IconLarge);
	CategoryIcon->SetStrokeWidth(IconStroke);
	CategoryIcon->SetColor(Accent);
	UHorizontalBoxSlot* IconSlot = Header->AddChildToHorizontalBox(CategoryIcon);
	IconSlot->SetVerticalAlignment(VAlign_Center);
	IconSlot->SetPadding(FMargin(0.0f, 0.0f, 20.0f, 0.0f));

	UVerticalBox* Titles = Make<UVerticalBox>();
	UHorizontalBoxSlot* TitleSlot = Header->AddChildToHorizontalBox(Titles);
	TitleSlot->SetVerticalAlignment(VAlign_Center);
	TitleSlot->SetSize(FSlateChildSize(ESlateSizeRule::Fill));
	NameText = Make<UTextBlock>();
	NameText->SetFont(Font(FontTitle, true));
	NameText->SetColorAndOpacity(FSlateColor(Text));
	NameText->SetShadowOffset(FVector2D(1.0, 1.0));
	NameText->SetShadowColorAndOpacity(TextShadow);
	Titles->AddChildToVerticalBox(NameText);
	CategoryText = Make<UTextBlock>();
	CategoryText->SetFont(Font(FontSmall, true));
	CategoryText->SetColorAndOpacity(FSlateColor(Accent));
	Titles->AddChildToVerticalBox(CategoryText);

	USizeBox* CloseBox = Make<USizeBox>();
	CloseBox->SetWidthOverride(HM::kCloseButtonSize);
	CloseBox->SetHeightOverride(HM::kCloseButtonSize);
	CloseButton = Make<UButton>(TEXT("Close"));
	CloseButton->SetStyle(RoundButtonStyle());
	CloseButton->SetTouchMethod(EButtonTouchMethod::DownAndUp);
	CloseButton->OnClicked.AddDynamic(this, &UInteractionPanelWidget::HandleCloseClicked);
	UTreeIconWidget* CloseIcon = Make<UTreeIconWidget>();
	CloseIcon->SetIcon(ETreeIcon::Close);
	CloseIcon->SetIconSize(IconSmall);
	CloseIcon->SetStrokeWidth(IconStroke);
	CloseIcon->SetColor(Text);
	if (UButtonSlot* CloseSlot = Cast<UButtonSlot>(CloseButton->SetContent(CloseIcon)))
	{
		CloseSlot->SetHorizontalAlignment(HAlign_Center);
		CloseSlot->SetVerticalAlignment(VAlign_Center);
	}
	CloseBox->SetContent(CloseButton);
	UHorizontalBoxSlot* CloseSlotInHeader = Header->AddChildToHorizontalBox(CloseBox);
	CloseSlotInHeader->SetVerticalAlignment(VAlign_Center);

	// ---- Body: description or inspect / analyze details (fixed height, clipped)
	USizeBox* BodyBox = Make<USizeBox>();
	BodyBox->SetHeightOverride(HM::kPanelBodyHeight);
	BodyBox->SetClipping(EWidgetClipping::ClipToBounds);
	BodyText = Make<UTextBlock>();
	BodyText->SetFont(Font(FontBody));
	BodyText->SetColorAndOpacity(FSlateColor(TextDim));
	BodyText->SetAutoWrapText(true);
	BodyBox->SetContent(BodyText);
	UVerticalBoxSlot* BodySlot = Column->AddChildToVerticalBox(BodyBox);
	BodySlot->SetPadding(FMargin(0.0f, HM::kPanelSectionGap, 0.0f, HM::kPanelSectionGap));

	// ---- Actions
	ActionGrid = Make<UUniformGridPanel>(TEXT("Actions"));
	ActionGrid->SetSlotPadding(FMargin(HM::kActionCellGap * 0.5f));
	ActionGrid->SetMinDesiredSlotHeight(HM::kActionCellHeight);
	Column->AddChildToVerticalBox(ActionGrid);

	USizeBox* Sizer = Make<USizeBox>(TEXT("PanelSizer"));
	Sizer->SetWidthOverride(HM::kPanelWidth);
	Sizer->SetContent(Frame);
	return Sizer;
}

FText UInteractionPanelWidget::BuildBodyText(const UTreeInteractableComponent& Target, const FTreeActorContext& Context, bool bShowDetails) const
{
	const UTreeDataSubsystem* Data = UTreeDataSubsystem::Get(this);
	const FTreeObjectDef* Def = Target.GetDefinition();
	if (!Data || !Def)
	{
		return FText::GetEmpty();
	}
	FString Body;
	if (!bShowDetails)
	{
		Body = Def->Description;
	}
	else
	{
		Body = Def->InspectText;
		FString Holds;
		for (const FTreeResourceHold& Hold : Def->Holds)
		{
			if (!Holds.IsEmpty())
			{
				Holds += TEXT(", ");
			}
			Holds += FString::Printf(TEXT("%s %d/%d"), *Data->GetResource(Hold.Resource).DisplayName, FMath::FloorToInt(Target.GetAmount(Hold.Resource)),
				FMath::RoundToInt(Target.GetCapacity(Hold.Resource)));
		}
		if (Target.IsAnalyzed())
		{
			Body += FString::Printf(TEXT("\nHolds: %s"), Holds.IsEmpty() ? TEXT("nothing you can use") : *Holds);
			if (Target.GetMaxHealth() > 0.0f)
			{
				Body += FString::Printf(TEXT("  |  Health %d/%d"), FMath::CeilToInt(Target.GetHealth()), FMath::RoundToInt(Target.GetMaxHealth()));
			}
		}
		else
		{
			Body += TEXT("\nHolds: unknown - Analyze to reveal");
		}
	}
	const float Beyond = Target.HorizontalDistanceFrom(Context.TrunkLocation) - Data->GetTuning().Interaction.RootReach;
	if (Beyond > 0.0f)
	{
		Body += FString::Printf(TEXT("\n%.1f m beyond root reach"), Beyond / 100.0f);
	}
	if (Target.IsProtected())
	{
		Body += TEXT("\nSheltered by your leaves");
	}
	return FText::FromString(Body);
}

void UInteractionPanelWidget::Refresh(const UTreeInteractableComponent& Target, const FTreeActorContext& Context, bool bShowDetails)
{
	const UTreeDataSubsystem* Data = UTreeDataSubsystem::Get(this);
	const FTreeObjectDef* Def = Target.GetDefinition();
	if (!Data || !Def || !NameText)
	{
		return;
	}
	CategoryIcon->SetIcon(Def->CategoryIcon);
	NameText->SetText(FText::FromString(Def->DisplayName));
	CategoryText->SetText(FText::FromString(Def->Category.ToUpper()));
	BodyText->SetText(BuildBodyText(Target, Context, bShowDetails));

	const TArray<FTreeActionView> Views = TreeActionEvaluator::EvaluateActions(*Data, Target, Context);
	VisibleActions = Views.Num();
	const int32 Columns = TreeCore::HudMetrics::kActionColumns;
	while (ButtonPool.Num() < Views.Num())
	{
		UActionButtonWidget* Button = CreateWidget<UActionButtonWidget>(this, UActionButtonWidget::StaticClass());
		Button->OnChosen.AddUObject(this, &UInteractionPanelWidget::HandleActionChosen);
		const int32 Index = ButtonPool.Num();
		UUniformGridSlot* GridSlot = ActionGrid->AddChildToUniformGrid(Button, Index / Columns, Index % Columns);
		GridSlot->SetHorizontalAlignment(HAlign_Fill);
		GridSlot->SetVerticalAlignment(VAlign_Fill);
		ButtonPool.Add(Button);
	}
	for (int32 I = 0; I < ButtonPool.Num(); ++I)
	{
		const bool bUsed = I < Views.Num();
		ButtonPool[I]->SetVisibility(bUsed ? ESlateVisibility::Visible : ESlateVisibility::Collapsed);
		if (bUsed)
		{
			ButtonPool[I]->SetView(Views[I]);
		}
	}
}

void UInteractionPanelWidget::HandleCloseClicked()
{
	OnCloseRequested.Broadcast();
}

void UInteractionPanelWidget::HandleActionChosen(const FString& ActionId)
{
	OnActionChosen.Broadcast(ActionId);
}

#undef LOCTEXT_NAMESPACE
