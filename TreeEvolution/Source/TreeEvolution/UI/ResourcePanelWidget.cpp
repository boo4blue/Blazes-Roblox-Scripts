#include "UI/ResourcePanelWidget.h"

#include "Components/Border.h"
#include "Components/HorizontalBox.h"
#include "Components/HorizontalBoxSlot.h"
#include "Components/SizeBox.h"
#include "Components/TextBlock.h"
#include "Components/VerticalBox.h"
#include "Components/VerticalBoxSlot.h"
#include "Core/HudLayout.h"
#include "Data/TreeDataSubsystem.h"
#include "Resources/TreeResourceComponent.h"
#include "UI/TreeIconWidget.h"
#include "UI/TreeUIStyle.h"

UWidget* UResourcePanelWidget::BuildContent()
{
	using namespace TreeUIStyle;
	namespace HM = TreeCore::HudMetrics;
	const UTreeDataSubsystem* Data = UTreeDataSubsystem::Get(this);

	UBorder* Frame = Make<UBorder>(TEXT("ResourceFrame"));
	Frame->SetBrush(PanelBrush());
	Frame->SetPadding(FMargin(HM::kResourcePanelPadding));
	UVerticalBox* List = Make<UVerticalBox>();
	Frame->SetContent(List);

	Rows.SetNum(TreeTypes::kResourceCount);
	for (int32 R = 0; R < TreeTypes::kResourceCount; ++R)
	{
		const ETreeResource Resource = TreeTypes::ResourceFromIndex(R);
		const FTreeResourceDef* Def = Data ? &Data->GetResource(Resource) : nullptr;
		const FLinearColor Color = Def ? Def->Color : FLinearColor::White;

		USizeBox* RowBox = Make<USizeBox>();
		RowBox->SetHeightOverride(HM::kResourceRowHeight);
		UHorizontalBox* Row = Make<UHorizontalBox>();
		RowBox->SetContent(Row);
		List->AddChildToVerticalBox(RowBox);

		UTreeIconWidget* Icon = Make<UTreeIconWidget>();
		Icon->SetIcon(TreeTypes::ResourceIcon(Resource));
		Icon->SetColor(Color);
		Icon->SetIconSize(IconSmall);
		Icon->SetStrokeWidth(IconStroke);
		UHorizontalBoxSlot* IconSlot = Row->AddChildToHorizontalBox(Icon);
		IconSlot->SetVerticalAlignment(VAlign_Center);
		IconSlot->SetPadding(FMargin(0.0f, 0.0f, 12.0f, 0.0f));

		// Name above a bar.
		UVerticalBox* NameAndBar = Make<UVerticalBox>();
		UHorizontalBoxSlot* NameSlot = Row->AddChildToHorizontalBox(NameAndBar);
		NameSlot->SetVerticalAlignment(VAlign_Center);
		NameSlot->SetSize(FSlateChildSize(ESlateSizeRule::Fill));

		UTextBlock* Name = Make<UTextBlock>();
		Name->SetText(FText::FromString(Def ? Def->DisplayName : FString()));
		Name->SetFont(Font(FontSmall, true));
		Name->SetColorAndOpacity(FSlateColor(TextDim));
		NameAndBar->AddChildToVerticalBox(Name);

		USizeBox* Track = Make<USizeBox>();
		Track->SetWidthOverride(BarWidth);
		Track->SetHeightOverride(BarHeight);
		UBorder* TrackFrame = Make<UBorder>();
		TrackFrame->SetBrush(RoundedBrush(BarTrack, BarHeight * 0.5f));
		TrackFrame->SetPadding(FMargin(0.0f));
		TrackFrame->SetHorizontalAlignment(HAlign_Left);
		TrackFrame->SetVerticalAlignment(VAlign_Fill);
		Track->SetContent(TrackFrame);
		USizeBox* Fill = Make<USizeBox>();
		Fill->SetWidthOverride(0.0f);
		UBorder* FillFrame = Make<UBorder>();
		FillFrame->SetBrush(RoundedBrush(Color, BarHeight * 0.5f));
		Fill->SetContent(FillFrame);
		TrackFrame->SetContent(Fill);
		UVerticalBoxSlot* TrackSlot = NameAndBar->AddChildToVerticalBox(Track);
		TrackSlot->SetPadding(FMargin(0.0f, 4.0f, 0.0f, 0.0f));
		TrackSlot->SetHorizontalAlignment(HAlign_Left);

		UTextBlock* Value = Make<UTextBlock>();
		Value->SetFont(Font(FontValue, true));
		Value->SetColorAndOpacity(FSlateColor(Text));
		Value->SetJustification(ETextJustify::Right);
		UHorizontalBoxSlot* ValueSlot = Row->AddChildToHorizontalBox(Value);
		ValueSlot->SetVerticalAlignment(VAlign_Center);
		ValueSlot->SetPadding(FMargin(8.0f, 0.0f, 0.0f, 0.0f));

		UTextBlock* DeltaLabel = Make<UTextBlock>();
		DeltaLabel->SetFont(Font(FontSmall, true));
		DeltaLabel->SetRenderOpacity(0.0f);
		USizeBox* DeltaBox = Make<USizeBox>();
		DeltaBox->SetWidthOverride(52.0f);
		DeltaBox->SetContent(DeltaLabel);
		UHorizontalBoxSlot* DeltaSlot = Row->AddChildToHorizontalBox(DeltaBox);
		DeltaSlot->SetVerticalAlignment(VAlign_Center);
		DeltaSlot->SetPadding(FMargin(8.0f, 0.0f, 0.0f, 0.0f));

		Rows[R].BarFill = Fill;
		Rows[R].Value = Value;
		Rows[R].DeltaLabel = DeltaLabel;
	}
	return Frame;
}

void UResourcePanelWidget::Bind(UTreeResourceComponent* InResources)
{
	if (Resources.Get() == InResources)
	{
		return;
	}
	if (UTreeResourceComponent* Old = Resources.Get())
	{
		Old->OnResourceChanged.Remove(ChangedHandle);
	}
	Resources = InResources;
	if (InResources)
	{
		ChangedHandle = InResources->OnResourceChanged.AddUObject(this, &UResourcePanelWidget::HandleChanged);
		for (int32 R = 0; R < Rows.Num(); ++R)
		{
			Rows[R].Displayed = InResources->GetValue(TreeTypes::ResourceFromIndex(R));
		}
	}
}

void UResourcePanelWidget::HandleChanged(ETreeResource Resource, float NewValue, float Delta)
{
	const int32 Index = static_cast<int32>(Resource);
	if (!Rows.IsValidIndex(Index) || FMath::Abs(Delta) < 0.5f)
	{
		return;
	}
	FRow& Row = Rows[Index];
	const int32 Rounded = FMath::RoundToInt(Delta);
	Row.DeltaLabel->SetText(FText::FromString(FString::Printf(TEXT("%s%d"), Rounded > 0 ? TEXT("+") : TEXT(""), Rounded)));
	Row.DeltaLabel->SetColorAndOpacity(FSlateColor(Rounded > 0 ? TreeUIStyle::Accent : TreeUIStyle::Warning));
	Row.DeltaRemaining = TreeUIStyle::DeltaLabelSeconds;
}

void UResourcePanelWidget::NativeTick(const FGeometry& MyGeometry, float InDeltaTime)
{
	Super::NativeTick(MyGeometry, InDeltaTime);
	const UTreeResourceComponent* Source = Resources.Get();
	if (!Source)
	{
		return;
	}
	const float Chase = FMath::Clamp(InDeltaTime * TreeUIStyle::ValueCountSpeed, 0.0f, 1.0f);
	for (int32 R = 0; R < Rows.Num(); ++R)
	{
		FRow& Row = Rows[R];
		const ETreeResource Resource = TreeTypes::ResourceFromIndex(R);
		const float Target = Source->GetValue(Resource);
		const float Capacity = FMath::Max(Source->GetCapacity(Resource), 1.0f);
		Row.Displayed = FMath::Abs(Target - Row.Displayed) < 0.05f ? Target : FMath::Lerp(Row.Displayed, Target, Chase);
		Row.BarFill->SetWidthOverride(TreeUIStyle::BarWidth * FMath::Clamp(Row.Displayed / Capacity, 0.0f, 1.0f));
		Row.Value->SetText(FText::FromString(FString::Printf(TEXT("%d / %d"), FMath::FloorToInt(Row.Displayed + 0.001f), FMath::RoundToInt(Capacity))));
		if (Row.DeltaRemaining > 0.0f)
		{
			Row.DeltaRemaining = FMath::Max(0.0f, Row.DeltaRemaining - InDeltaTime);
			Row.DeltaLabel->SetRenderOpacity(FMath::Clamp(Row.DeltaRemaining / (TreeUIStyle::DeltaLabelSeconds * 0.5f), 0.0f, 1.0f));
		}
	}
}

void UResourcePanelWidget::NativeDestruct()
{
	if (UTreeResourceComponent* Old = Resources.Get())
	{
		Old->OnResourceChanged.Remove(ChangedHandle);
	}
	Super::NativeDestruct();
}
