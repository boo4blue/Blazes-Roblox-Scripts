// Player preferences persisted between sessions (look sensitivity, invert Y).
#pragma once

#include "CoreMinimal.h"
#include "GameFramework/SaveGame.h"

#include "TreeUserSettings.generated.h"

UCLASS()
class TREEEVOLUTION_API UTreeUserSettings : public USaveGame
{
	GENERATED_BODY()

public:
	// < 0 = never set: use the tuning default.
	UPROPERTY()
	float LookSensitivity = -1.0f;

	UPROPERTY()
	bool bInvertY = false;

	static UTreeUserSettings* LoadOrCreate();
	void Save();

	static const TCHAR* SlotName() { return TEXT("TreeUserSettings"); }
};
