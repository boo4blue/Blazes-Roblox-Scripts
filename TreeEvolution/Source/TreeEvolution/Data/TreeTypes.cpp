#include "Data/TreeTypes.h"

static_assert(static_cast<int32>(ETreeResource::Count) == static_cast<int32>(TreeCore::ResourceId::Count), "ETreeResource must mirror TreeCore::ResourceId");
static_assert(static_cast<int32>(ETreeIcon::Count) == static_cast<int32>(TreeCore::IconId::Count), "ETreeIcon must mirror TreeCore::IconId");
static_assert(static_cast<int32>(ETreeIcon::Animal) == static_cast<int32>(TreeCore::IconId::Animal), "ETreeIcon order must match TreeCore::IconId");
static_assert(static_cast<int32>(ETreeIcon::NatureEnergy) == static_cast<int32>(TreeCore::IconId::NatureEnergy), "Resource icons must start at NatureEnergy");
static_assert(static_cast<int32>(ETreeActionState::Available) == static_cast<int32>(TreeCore::ActionState::Available), "ETreeActionState must mirror TreeCore::ActionState");
