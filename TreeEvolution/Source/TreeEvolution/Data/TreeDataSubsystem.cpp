#include "Data/TreeDataSubsystem.h"

#include "Engine/GameInstance.h"
#include "Engine/World.h"
#include "JsonObjectConverter.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "TreeEvolution.h"

FString UTreeDataSubsystem::TuningFilePath()
{
	return FPaths::ProjectContentDir() / TEXT("Data/TreeTuning.json");
}

void UTreeDataSubsystem::Initialize(FSubsystemCollectionBase& Collection)
{
	Super::Initialize(Collection);

	FString Text;
	TArray<FString> Errors;
	if (!FFileHelper::LoadFileToString(Text, *TuningFilePath()))
	{
		UE_LOG(LogTree, Error, TEXT("Could not read %s - using built-in defaults (no objects or actions!)"), *TuningFilePath());
	}
	else if (ParseTuning(Text, Tuning, Errors))
	{
		bLoaded = true;
	}
	for (const FString& Error : Errors)
	{
		UE_LOG(LogTree, Error, TEXT("TreeTuning.json: %s"), *Error);
	}
	BuildIndices();
	UE_LOG(LogTree, Log, TEXT("Tuning loaded=%d: %d objects, %d actions, %d resources"), bLoaded ? 1 : 0,
		Tuning.Objects.Num(), Tuning.Actions.Num(), Tuning.Resources.Num());
}

UTreeDataSubsystem* UTreeDataSubsystem::Get(const UObject* WorldContext)
{
	const UWorld* World = WorldContext ? WorldContext->GetWorld() : nullptr;
	const UGameInstance* GameInstance = World ? World->GetGameInstance() : nullptr;
	return GameInstance ? GameInstance->GetSubsystem<UTreeDataSubsystem>() : nullptr;
}

bool UTreeDataSubsystem::ParseTuning(const FString& JsonText, FTreeTuning& OutTuning, TArray<FString>& OutErrors)
{
	OutTuning = FTreeTuning();
	if (!FJsonObjectConverter::JsonObjectStringToUStruct(JsonText, &OutTuning, 0, 0))
	{
		OutErrors.Add(TEXT("JSON could not be parsed into FTreeTuning"));
		return false;
	}

	TSet<FString> ActionIds;
	for (const FTreeActionDef& Action : OutTuning.Actions)
	{
		if (Action.Id.IsEmpty() || ActionIds.Contains(Action.Id))
		{
			OutErrors.Add(FString::Printf(TEXT("Action id '%s' is empty or duplicated"), *Action.Id));
		}
		ActionIds.Add(Action.Id);
		if (!Action.RequiredAbility.IsEmpty() &&
			!OutTuning.Abilities.ContainsByPredicate([&](const FTreeAbilityDef& A) { return A.Id == Action.RequiredAbility; }))
		{
			OutErrors.Add(FString::Printf(TEXT("Action '%s' requires unknown ability '%s'"), *Action.Id, *Action.RequiredAbility));
		}
	}
	TSet<FString> ObjectIds;
	for (const FTreeObjectDef& Object : OutTuning.Objects)
	{
		if (Object.Id.IsEmpty() || ObjectIds.Contains(Object.Id))
		{
			OutErrors.Add(FString::Printf(TEXT("Object id '%s' is empty or duplicated"), *Object.Id));
		}
		ObjectIds.Add(Object.Id);
		for (const FString& ActionId : Object.Actions)
		{
			if (!ActionIds.Contains(ActionId))
			{
				OutErrors.Add(FString::Printf(TEXT("Object '%s' lists unknown action '%s'"), *Object.Id, *ActionId));
			}
		}
	}
	for (const FTreeObjectDef& Object : OutTuning.Objects)
	{
		if (!Object.RemainsId.IsEmpty() && !ObjectIds.Contains(Object.RemainsId))
		{
			OutErrors.Add(FString::Printf(TEXT("Object '%s' has unknown RemainsId '%s'"), *Object.Id, *Object.RemainsId));
		}
	}
	for (int32 R = 0; R < TreeTypes::kResourceCount; ++R)
	{
		const ETreeResource Resource = TreeTypes::ResourceFromIndex(R);
		if (!OutTuning.Resources.ContainsByPredicate([Resource](const FTreeResourceDef& D) { return D.Resource == Resource; }))
		{
			OutErrors.Add(FString::Printf(TEXT("Missing resource definition #%d"), R));
		}
	}
	return OutErrors.Num() == 0;
}

void UTreeDataSubsystem::BuildIndices()
{
	ObjectIndex.Reset();
	ActionIndex.Reset();
	AbilityIndex.Reset();
	for (int32 I = 0; I < Tuning.Objects.Num(); ++I)
	{
		ObjectIndex.Add(Tuning.Objects[I].Id, I);
	}
	for (int32 I = 0; I < Tuning.Actions.Num(); ++I)
	{
		ActionIndex.Add(Tuning.Actions[I].Id, I);
	}
	for (int32 I = 0; I < Tuning.Abilities.Num(); ++I)
	{
		AbilityIndex.Add(Tuning.Abilities[I].Id, I);
	}
	ResourceIndex.Init(INDEX_NONE, TreeTypes::kResourceCount);
	for (int32 I = 0; I < Tuning.Resources.Num(); ++I)
	{
		const int32 Slot = static_cast<int32>(Tuning.Resources[I].Resource);
		if (ResourceIndex.IsValidIndex(Slot))
		{
			ResourceIndex[Slot] = I;
		}
	}
}

const FTreeObjectDef* UTreeDataSubsystem::FindObject(const FString& Id) const
{
	const int32* Index = ObjectIndex.Find(Id);
	return Index ? &Tuning.Objects[*Index] : nullptr;
}

const FTreeActionDef* UTreeDataSubsystem::FindAction(const FString& Id) const
{
	const int32* Index = ActionIndex.Find(Id);
	return Index ? &Tuning.Actions[*Index] : nullptr;
}

const FTreeAbilityDef* UTreeDataSubsystem::FindAbility(const FString& Id) const
{
	const int32* Index = AbilityIndex.Find(Id);
	return Index ? &Tuning.Abilities[*Index] : nullptr;
}

const FTreeResourceDef& UTreeDataSubsystem::GetResource(ETreeResource Resource) const
{
	const int32 Slot = static_cast<int32>(Resource);
	if (ResourceIndex.IsValidIndex(Slot) && ResourceIndex[Slot] != INDEX_NONE)
	{
		return Tuning.Resources[ResourceIndex[Slot]];
	}
	return FallbackResource;
}
