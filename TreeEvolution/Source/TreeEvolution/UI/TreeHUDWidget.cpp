#include "UI/TreeHUDWidget.h"

#include "Blueprint/SlateBlueprintLibrary.h"
#include "Components/Button.h"
#include "Components/ButtonSlot.h"
#include "Components/CanvasPanel.h"
#include "Components/CanvasPanelSlot.h"
#include "Components/HorizontalBox.h"
#include "Components/HorizontalBoxSlot.h"
#include "Components/SafeZone.h"
#include "Components/SizeBox.h"
#include "Core/HudLayout.h"
#include "Data/TreeDataSubsystem.h"
#include "Camera/PlayerCameraManager.h"
#include "GameFramework/PlayerController.h"
#include "Interaction/TreeInteractableComponent.h"
#include "Interaction/TreeInteractionComponent.h"
#include "Player/TreeCameraComponent.h"
#include "Player/TreePawn.h"
#include "Resources/TreeResourceComponent.h"
#include "UI/InteractionPanelWidget.h"
#include "UI/ResourcePanelWidget.h"
#include "UI/SettingsPanelWidget.h"
#include "UI/ToastWidget.h"
#include "UI/TreeIconWidget.h"
#include "UI/TreeUIStyle.h"
#include "World/TreePlayerController.h"

namespace TreeHUDInternal
{
UCanvasPanelSlot* AddToCanvas(UCanvasPanel* Canvas, UWidget* Widget, int32 ZOrder)
{
	UCanvasPanelSlot* CanvasSlot = Canvas->AddChildToCanvas(Widget);
	CanvasSlot->SetAnchors(FAnchors(0.0f, 0.0f));
	CanvasSlot->SetAutoSize(true);
	CanvasSlot->SetZOrder(ZOrder);
	return CanvasSlot;
}
} // namespace TreeHUDInternal

UButton* UTreeHUDWidget::MakeTopButton(ETreeIcon Icon, UTreeIconWidget*& OutIcon)
{
	using namespace TreeUIStyle;
	UButton* Button = Make<UButton>();
	Button->SetStyle(RoundButtonStyle());
	Button->SetTouchMethod(EButtonTouchMethod::DownAndUp);
	OutIcon = Make<UTreeIconWidget>();
	OutIcon->SetIcon(Icon);
	OutIcon->SetIconSize(IconMedium);
	OutIcon->SetStrokeWidth(IconStroke);
	OutIcon->SetColor(Text);
	if (UButtonSlot* ButtonSlot = Cast<UButtonSlot>(Button->SetContent(OutIcon)))
	{
		ButtonSlot->SetHorizontalAlignment(HAlign_Center);
		ButtonSlot->SetVerticalAlignment(VAlign_Center);
	}
	return Button;
}

UWidget* UTreeHUDWidget::BuildContent()
{
	using namespace TreeHUDInternal;
	namespace HM = TreeCore::HudMetrics;
	APlayerController* PC = GetOwningPlayer();

	USafeZone* Safe = Make<USafeZone>(TEXT("Safe"));
	Canvas = Make<UCanvasPanel>(TEXT("Canvas"));
	Safe->SetContent(Canvas);
	// The HUD root itself never eats touches: only its panels and buttons do.
	SetVisibility(ESlateVisibility::SelfHitTestInvisible);

	ResourcePanel = CreateWidget<UResourcePanelWidget>(PC, UResourcePanelWidget::StaticClass());
	AddToCanvas(Canvas, ResourcePanel, 1);

	UHorizontalBox* Buttons = Make<UHorizontalBox>(TEXT("TopButtons"));
	UTreeIconWidget* ViewIconRaw = nullptr;
	UButton* ViewButton = MakeTopButton(ETreeIcon::View, ViewIconRaw);
	ViewIcon = ViewIconRaw;
	ViewButton->OnClicked.AddDynamic(this, &UTreeHUDWidget::HandleViewClicked);
	UTreeIconWidget* SettingsIcon = nullptr;
	UButton* SettingsButton = MakeTopButton(ETreeIcon::Settings, SettingsIcon);
	SettingsButton->OnClicked.AddDynamic(this, &UTreeHUDWidget::HandleSettingsClicked);
	for (UButton* Button : {ViewButton, SettingsButton})
	{
		USizeBox* Box = Make<USizeBox>();
		Box->SetWidthOverride(HM::kTopButtonSize);
		Box->SetHeightOverride(HM::kTopButtonSize);
		Box->SetContent(Button);
		UHorizontalBoxSlot* ButtonSlot = Buttons->AddChildToHorizontalBox(Box);
		ButtonSlot->SetPadding(FMargin(Button == ViewButton ? 0.0f : HM::kGap, 0.0f, 0.0f, 0.0f));
	}
	TopButtons = Buttons;
	AddToCanvas(Canvas, Buttons, 1);

	Toast = CreateWidget<UToastWidget>(PC, UToastWidget::StaticClass());
	AddToCanvas(Canvas, Toast, 2)->SetAlignment(FVector2D(0.5, 0.0));

	Panel = CreateWidget<UInteractionPanelWidget>(PC, UInteractionPanelWidget::StaticClass());
	Panel->SetVisibility(ESlateVisibility::Collapsed);
	AddToCanvas(Canvas, Panel, 3);
	Panel->OnActionChosen.AddUObject(this, &UTreeHUDWidget::HandleActionChosen);
	Panel->OnCloseRequested.AddUObject(this, &UTreeHUDWidget::HandlePanelClose);

	Settings = CreateWidget<USettingsPanelWidget>(PC, USettingsPanelWidget::StaticClass());
	Settings->SetVisibility(ESlateVisibility::Collapsed);
	UCanvasPanelSlot* SettingsSlot = Canvas->AddChildToCanvas(Settings);
	SettingsSlot->SetAnchors(FAnchors(0.0f, 0.0f, 1.0f, 1.0f));
	SettingsSlot->SetOffsets(FMargin(0.0f));
	SettingsSlot->SetZOrder(10);
	Settings->OnClosed.AddUObject(this, &UTreeHUDWidget::HandleSettingsClosed);
	return Safe;
}

void UTreeHUDWidget::TryBind()
{
	if (BoundPawn.IsValid())
	{
		return;
	}
	const APlayerController* PC = GetOwningPlayer();
	ATreePawn* Tree = PC ? Cast<ATreePawn>(PC->GetPawn()) : nullptr;
	if (!Tree)
	{
		return;
	}
	BoundPawn = Tree;
	ResourcePanel->Bind(Tree->GetResources());
	UTreeInteractionComponent* Interaction = Tree->GetInteraction();
	SelectionHandle = Interaction->OnSelectionChanged.AddUObject(this, &UTreeHUDWidget::HandleSelectionChanged);
	RefreshHandle = Interaction->OnSelectionRefresh.AddUObject(this, &UTreeHUDWidget::HandleSelectionRefresh);
	MessageHandle = Interaction->OnMessage.AddUObject(this, &UTreeHUDWidget::HandleMessage);
}

void UTreeHUDWidget::Unbind()
{
	if (ATreePawn* Tree = BoundPawn.Get())
	{
		UTreeInteractionComponent* Interaction = Tree->GetInteraction();
		Interaction->OnSelectionChanged.Remove(SelectionHandle);
		Interaction->OnSelectionRefresh.Remove(RefreshHandle);
		Interaction->OnMessage.Remove(MessageHandle);
	}
	BoundPawn.Reset();
}

void UTreeHUDWidget::NativeDestruct()
{
	Unbind();
	Super::NativeDestruct();
}

void UTreeHUDWidget::NativeTick(const FGeometry& MyGeometry, float InDeltaTime)
{
	Super::NativeTick(MyGeometry, InDeltaTime);
	TryBind();
	UpdateLayout();
	UpdatePanel(InDeltaTime);
}

void UTreeHUDWidget::UpdateLayout()
{
	using namespace TreeCore;
	if (!Canvas)
	{
		return;
	}
	const FVector2D Size = Canvas->GetCachedGeometry().GetLocalSize();
	if (Size.X <= 1.0 || Size.Y <= 1.0)
	{
		return;
	}
	// The SafeZone already removed the insets, so the canvas itself is the safe area.
	const HudLayout Layout = ComputeHudLayout(Vec2(static_cast<float>(Size.X), static_cast<float>(Size.Y)), SafeInsets());
	if (UCanvasPanelSlot* ResourceSlot = Cast<UCanvasPanelSlot>(ResourcePanel->Slot))
	{
		ResourceSlot->SetPosition(FVector2D(Layout.ResourcePanel.X, Layout.ResourcePanel.Y));
	}
	if (UCanvasPanelSlot* ButtonsSlot = Cast<UCanvasPanelSlot>(TopButtons->Slot))
	{
		ButtonsSlot->SetPosition(FVector2D(Layout.TopButtons.X, Layout.TopButtons.Y));
	}
	if (UCanvasPanelSlot* ToastSlot = Cast<UCanvasPanelSlot>(Toast->Slot))
	{
		ToastSlot->SetPosition(FVector2D(Layout.Toast.X + Layout.Toast.W * 0.5f, Layout.Toast.Y));
	}
}

void UTreeHUDWidget::UpdatePanel(float RealDelta)
{
	using namespace TreeCore;
	const ATreePawn* Tree = BoundPawn.Get();
	UTreeInteractableComponent* Target = Tree ? Tree->GetInteraction()->GetSelection() : nullptr;
	if (!bPanelOpen || !Target)
	{
		return;
	}
	RefreshAccumulator += RealDelta;
	if (RefreshAccumulator >= TreeUIStyle::PanelRefreshSeconds)
	{
		RefreshAccumulator = 0.0f;
		RefreshPanel();
	}

	// Open animation (real time, unaffected by slow motion).
	PanelOpenAlpha = FMath::Min(1.0f, PanelOpenAlpha + RealDelta / TreeUIStyle::FadeSeconds);
	const float Eased = FMath::InterpEaseOut(0.0f, 1.0f, PanelOpenAlpha, 2.0f);
	Panel->SetRenderOpacity(Eased);
	const float Scale = FMath::Lerp(TreeUIStyle::PanelOpenScale, 1.0f, Eased);
	Panel->SetRenderScale(FVector2D(Scale, Scale));

	// Float next to the object (right side preferred), clamped to the free HUD area.
	const FVector2D CanvasSize = Canvas->GetCachedGeometry().GetLocalSize();
	const HudLayout Layout = ComputeHudLayout(Vec2(static_cast<float>(CanvasSize.X), static_cast<float>(CanvasSize.Y)), SafeInsets());
	FVector2D Anchor(Layout.PanelArea.X, Layout.PanelArea.Y + Layout.PanelArea.H * 0.5f);
	float Gap = HudMetrics::kPanelAnchorGap;
	FVector2D ScreenPixels;
	const APlayerController* PC = GetOwningPlayer();
	if (PC && PC->ProjectWorldLocationToScreen(Target->GetFocusPoint(), ScreenPixels, false))
	{
		USlateBlueprintLibrary::ScreenToWidgetLocal(this, Canvas->GetCachedGeometry(), ScreenPixels, Anchor, false);
		// Measure the gap from the object's on-screen edge, not its centre.
		const FVector Right = PC->PlayerCameraManager ? PC->PlayerCameraManager->GetCameraRotation().RotateVector(FVector::RightVector) : FVector::RightVector;
		FVector2D EdgePixels;
		if (PC->ProjectWorldLocationToScreen(Target->GetFocusPoint() + Right * Target->GetSelectRadius(), EdgePixels, false))
		{
			FVector2D EdgeLocal;
			USlateBlueprintLibrary::ScreenToWidgetLocal(this, Canvas->GetCachedGeometry(), EdgePixels, EdgeLocal, false);
			Gap += FMath::Min(static_cast<float>(FMath::Abs(EdgeLocal.X - Anchor.X)), TreeUIStyle::MaxAnchorEdgeOffset);
		}
	}
	FVector2D PanelSize = Panel->GetDesiredSize();
	if (PanelSize.X < 1.0 || PanelSize.Y < 1.0)
	{
		PanelSize = FVector2D(HudMetrics::kPanelWidth, InteractionPanelHeight(Panel->GetVisibleActionCount()));
	}
	const Rect Placed = PlaceFloatingPanel(Vec2(static_cast<float>(Anchor.X), static_cast<float>(Anchor.Y)),
		Vec2(static_cast<float>(PanelSize.X), static_cast<float>(PanelSize.Y)), Layout.PanelArea, Gap);
	if (UCanvasPanelSlot* PanelSlot = Cast<UCanvasPanelSlot>(Panel->Slot))
	{
		PanelSlot->SetPosition(FVector2D(Placed.X, Placed.Y));
	}
}

void UTreeHUDWidget::RefreshPanel()
{
	const ATreePawn* Tree = BoundPawn.Get();
	if (!Tree)
	{
		return;
	}
	UTreeInteractionComponent* Interaction = Tree->GetInteraction();
	if (const UTreeInteractableComponent* Target = Interaction->GetSelection())
	{
		Panel->Refresh(*Target, Interaction->MakeContext(), Interaction->IsShowingDetails());
	}
}

void UTreeHUDWidget::HandleSelectionChanged(UTreeInteractableComponent* NewSelection)
{
	bPanelOpen = NewSelection != nullptr;
	if (bPanelOpen)
	{
		PanelOpenAlpha = 0.0f;
		RefreshAccumulator = 0.0f;
		Panel->SetRenderOpacity(0.0f);
		Panel->SetVisibility(ESlateVisibility::Visible);
		RefreshPanel();
	}
	else
	{
		Panel->SetVisibility(ESlateVisibility::Collapsed);
	}
}

void UTreeHUDWidget::HandleSelectionRefresh()
{
	RefreshPanel();
}

void UTreeHUDWidget::HandleMessage(const FText& Message)
{
	const UTreeDataSubsystem* Data = UTreeDataSubsystem::Get(this);
	Toast->Show(Message, Data ? Data->GetTuning().Interaction.ToastSeconds : 2.5f);
}

void UTreeHUDWidget::HandleActionChosen(const FString& ActionId)
{
	if (ATreePawn* Tree = BoundPawn.Get())
	{
		Tree->GetInteraction()->ExecuteAction(ActionId);
	}
}

void UTreeHUDWidget::HandlePanelClose()
{
	if (ATreePawn* Tree = BoundPawn.Get())
	{
		Tree->GetInteraction()->Deselect();
	}
}

void UTreeHUDWidget::HandleViewClicked()
{
	if (ATreePlayerController* PC = Cast<ATreePlayerController>(GetOwningPlayer()))
	{
		PC->ToggleCameraMode();
	}
	if (const ATreePawn* Tree = BoundPawn.Get())
	{
		const bool bCanopy = Tree->GetCameraRig()->GetMode() == ETreeCameraMode::Canopy;
		ViewIcon->SetColor(bCanopy ? TreeUIStyle::Accent : TreeUIStyle::Text);
	}
}

void UTreeHUDWidget::HandleSettingsClicked()
{
	if (ATreePlayerController* PC = Cast<ATreePlayerController>(GetOwningPlayer()))
	{
		PC->SetSettingsOpen(true);
	}
	Settings->Open();
	Settings->SetVisibility(ESlateVisibility::Visible);
}

void UTreeHUDWidget::HandleSettingsClosed()
{
	Settings->SetVisibility(ESlateVisibility::Collapsed);
	if (ATreePlayerController* PC = Cast<ATreePlayerController>(GetOwningPlayer()))
	{
		PC->SetSettingsOpen(false);
	}
}
