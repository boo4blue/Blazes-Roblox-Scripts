#include "Settings/TreeUserSettings.h"

#include "Kismet/GameplayStatics.h"

UTreeUserSettings* UTreeUserSettings::LoadOrCreate()
{
	if (UGameplayStatics::DoesSaveGameExist(SlotName(), 0))
	{
		if (UTreeUserSettings* Loaded = Cast<UTreeUserSettings>(UGameplayStatics::LoadGameFromSlot(SlotName(), 0)))
		{
			return Loaded;
		}
	}
	return Cast<UTreeUserSettings>(UGameplayStatics::CreateSaveGameObject(UTreeUserSettings::StaticClass()));
}

void UTreeUserSettings::Save()
{
	UGameplayStatics::SaveGameToSlot(this, SlotName(), 0);
}
