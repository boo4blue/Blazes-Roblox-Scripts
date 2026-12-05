#include "UI/SettingsPanelWidget.h"

#include "Components/Border.h"
#include "Components/Button.h"
#include "Components/ButtonSlot.h"
#include "Components/CheckBox.h"
#include "Components/HorizontalBox.h"
#include "Components/HorizontalBoxSlot.h"
#include "Components/Overlay.h"
#include "Components/OverlaySlot.h"
#include "Components/SizeBox.h"
#include "Components/Slider.h"
#include "Components/TextBlock.h"
#include "Components/VerticalBox.h"
#include "Components/VerticalBoxSlot.h"
#include "Core/HudLayout.h"
#include "Data/TreeDataSubsystem.h"
#include "UI/TreeIconWidget.h"
#include "UI/TreeUIStyle.h"
#include "World/TreePlayerController.h"

namespace SettingsPanelInternal
{
constexpr float kPanelWidth = 760.0f;
constexpr float kRowHeight = 120.0f;
constexpr float kSliderWidth = 360.0f;
constexpr float kSliderStep = 0.05f;
constexpr float kCheckBoxScale = 2.2f;
} // namespace SettingsPanelInternal

UWidget* USettingsPanelWidget::BuildContent()
{
	using namespace TreeUIStyle;
	using namespace SettingsPanelInternal;
	namespace HM = TreeCore::HudMetrics;
	const UTreeDataSubsystem* Data = UTreeDataSubsystem::Get(this);
	const FTreeCameraTuning Camera = Data ? Data->GetTuning().Camera : FTreeCameraTuning();

	UOverlay* Root = Make<UOverlay>(TEXT("SettingsRoot"));

	// Full-screen dim: tapping it closes the panel.
	UButton* Backdrop = Make<UButton>(TEXT("Backdrop"));
	Backdrop->SetStyle(InvisibleButtonStyle());
	Backdrop->OnClicked.AddDynamic(this, &USettingsPanelWidget::HandleCloseClicked);
	UBorder* DimLayer = Make<UBorder>();
	DimLayer->SetBrushColor(Dim);
	DimLayer->SetVisibility(ESlateVisibility::HitTestInvisible);
	UOverlaySlot* DimSlot = Root->AddChildToOverlay(DimLayer);
	DimSlot->SetHorizontalAlignment(HAlign_Fill);
	DimSlot->SetVerticalAlignment(VAlign_Fill);
	UOverlaySlot* BackdropSlot = Root->AddChildToOverlay(Backdrop);
	BackdropSlot->SetHorizontalAlignment(HAlign_Fill);
	BackdropSlot->SetVerticalAlignment(VAlign_Fill);

	USizeBox* Sizer = Make<USizeBox>();
	Sizer->SetWidthOverride(kPanelWidth);
	UOverlaySlot* PanelSlot = Root->AddChildToOverlay(Sizer);
	PanelSlot->SetHorizontalAlignment(HAlign_Center);
	PanelSlot->SetVerticalAlignment(VAlign_Center);

	UBorder* Frame = Make<UBorder>(TEXT("SettingsFrame"));
	Frame->SetBrush(PanelBrush());
	Frame->SetPadding(FMargin(HM::kPanelPadding));
	Sizer->SetContent(Frame);
	UVerticalBox* Column = Make<UVerticalBox>();
	Frame->SetContent(Column);

	// Header
	UHorizontalBox* Header = Make<UHorizontalBox>();
	Column->AddChildToVerticalBox(Header);
	UTreeIconWidget* Gear = Make<UTreeIconWidget>();
	Gear->SetIcon(ETreeIcon::Settings);
	Gear->SetIconSize(IconMedium);
	Gear->SetStrokeWidth(IconStroke);
	Gear->SetColor(Accent);
	UHorizontalBoxSlot* GearSlot = Header->AddChildToHorizontalBox(Gear);
	GearSlot->SetVerticalAlignment(VAlign_Center);
	GearSlot->SetPadding(FMargin(0.0f, 0.0f, 16.0f, 0.0f));
	UTextBlock* Title = Make<UTextBlock>();
	Title->SetText(NSLOCTEXT("TreeUI", "SettingsTitle", "Settings"));
	Title->SetFont(Font(FontTitle, true));
	Title->SetColorAndOpacity(FSlateColor(Text));
	UHorizontalBoxSlot* TitleSlot = Header->AddChildToHorizontalBox(Title);
	TitleSlot->SetVerticalAlignment(VAlign_Center);
	TitleSlot->SetSize(FSlateChildSize(ESlateSizeRule::Fill));
	USizeBox* CloseBox = Make<USizeBox>();
	CloseBox->SetWidthOverride(HM::kCloseButtonSize);
	CloseBox->SetHeightOverride(HM::kCloseButtonSize);
	UButton* Close = Make<UButton>(TEXT("SettingsClose"));
	Close->SetStyle(RoundButtonStyle());
	Close->OnClicked.AddDynamic(this, &USettingsPanelWidget::HandleCloseClicked);
	UTreeIconWidget* CloseIcon = Make<UTreeIconWidget>();
	CloseIcon->SetIcon(ETreeIcon::Close);
	CloseIcon->SetIconSize(IconSmall);
	CloseIcon->SetStrokeWidth(IconStroke);
	CloseIcon->SetColor(Text);
	if (UButtonSlot* CloseSlot = Cast<UButtonSlot>(Close->SetContent(CloseIcon)))
	{
		CloseSlot->SetHorizontalAlignment(HAlign_Center);
		CloseSlot->SetVerticalAlignment(VAlign_Center);
	}
	CloseBox->SetContent(Close);
	Header->AddChildToHorizontalBox(CloseBox)->SetVerticalAlignment(VAlign_Center);

	// Sensitivity row
	USizeBox* SensRowBox = Make<USizeBox>();
	SensRowBox->SetHeightOverride(kRowHeight);
	UHorizontalBox* SensRow = Make<UHorizontalBox>();
	SensRowBox->SetContent(SensRow);
	Column->AddChildToVerticalBox(SensRowBox);
	UTextBlock* SensLabel = Make<UTextBlock>();
	SensLabel->SetText(NSLOCTEXT("TreeUI", "LookSensitivity", "Look sensitivity"));
	SensLabel->SetFont(Font(FontBody, true));
	SensLabel->SetColorAndOpacity(FSlateColor(Text));
	UHorizontalBoxSlot* SensLabelSlot = SensRow->AddChildToHorizontalBox(SensLabel);
	SensLabelSlot->SetVerticalAlignment(VAlign_Center);
	SensLabelSlot->SetSize(FSlateChildSize(ESlateSizeRule::Fill));
	USizeBox* SliderBox = Make<USizeBox>();
	SliderBox->SetWidthOverride(kSliderWidth);
	Sensitivity = Make<USlider>(TEXT("Sensitivity"));
	Sensitivity->SetMinValue(Camera.MinSensitivity);
	Sensitivity->SetMaxValue(Camera.MaxSensitivity);
	Sensitivity->SetStepSize(kSliderStep);
	Sensitivity->SetSliderBarColor(BarTrack * 2.0f);
	Sensitivity->SetSliderHandleColor(Accent);
	Sensitivity->OnValueChanged.AddDynamic(this, &USettingsPanelWidget::HandleSensitivityChanged);
	SliderBox->SetContent(Sensitivity);
	SensRow->AddChildToHorizontalBox(SliderBox)->SetVerticalAlignment(VAlign_Center);
	SensitivityValue = Make<UTextBlock>();
	SensitivityValue->SetFont(Font(FontValue, true));
	SensitivityValue->SetColorAndOpacity(FSlateColor(Accent));
	SensitivityValue->SetMinDesiredWidth(90.0f);
	SensitivityValue->SetJustification(ETextJustify::Right);
	SensRow->AddChildToHorizontalBox(SensitivityValue)->SetVerticalAlignment(VAlign_Center);

	// Invert Y row
	USizeBox* InvertRowBox = Make<USizeBox>();
	InvertRowBox->SetHeightOverride(kRowHeight);
	UHorizontalBox* InvertRow = Make<UHorizontalBox>();
	InvertRowBox->SetContent(InvertRow);
	Column->AddChildToVerticalBox(InvertRowBox);
	UTextBlock* InvertLabel = Make<UTextBlock>();
	InvertLabel->SetText(NSLOCTEXT("TreeUI", "InvertY", "Invert vertical look"));
	InvertLabel->SetFont(Font(FontBody, true));
	InvertLabel->SetColorAndOpacity(FSlateColor(Text));
	UHorizontalBoxSlot* InvertLabelSlot = InvertRow->AddChildToHorizontalBox(InvertLabel);
	InvertLabelSlot->SetVerticalAlignment(VAlign_Center);
	InvertLabelSlot->SetSize(FSlateChildSize(ESlateSizeRule::Fill));
	InvertY = Make<UCheckBox>(TEXT("InvertY"));
	InvertY->OnCheckStateChanged.AddDynamic(this, &USettingsPanelWidget::HandleInvertChanged);
	// The default check box is desktop-sized; scaling it also scales its touch area.
	InvertY->SetRenderScale(FVector2D(kCheckBoxScale, kCheckBoxScale));
	USizeBox* CheckBox = Make<USizeBox>();
	CheckBox->SetMinDesiredWidth(HM::kCloseButtonSize);
	CheckBox->SetMinDesiredHeight(HM::kCloseButtonSize);
	CheckBox->SetContent(InvertY);
	InvertRow->AddChildToHorizontalBox(CheckBox)->SetVerticalAlignment(VAlign_Center);

	return Root;
}

void USettingsPanelWidget::Open()
{
	if (!Sensitivity)
	{
		TakeWidget();
	}
	if (const ATreePlayerController* PC = Cast<ATreePlayerController>(GetOwningPlayer()))
	{
		Sensitivity->SetValue(PC->GetLookSensitivity());
		UpdateValueText(PC->GetLookSensitivity());
		InvertY->SetIsChecked(PC->GetInvertY());
	}
}

void USettingsPanelWidget::UpdateValueText(float Value)
{
	SensitivityValue->SetText(FText::FromString(FString::Printf(TEXT("%.2fx"), Value)));
}

void USettingsPanelWidget::HandleSensitivityChanged(float Value)
{
	if (ATreePlayerController* PC = Cast<ATreePlayerController>(GetOwningPlayer()))
	{
		PC->SetLookSensitivity(Value);
		UpdateValueText(PC->GetLookSensitivity());
	}
}

void USettingsPanelWidget::HandleInvertChanged(bool bIsChecked)
{
	if (ATreePlayerController* PC = Cast<ATreePlayerController>(GetOwningPlayer()))
	{
		PC->SetInvertY(bIsChecked);
	}
}

void USettingsPanelWidget::HandleCloseClicked()
{
	OnClosed.Broadcast();
}
