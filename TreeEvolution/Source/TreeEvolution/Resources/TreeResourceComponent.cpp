#include "Resources/TreeResourceComponent.h"

UTreeResourceComponent::UTreeResourceComponent()
{
	PrimaryComponentTick.bCanEverTick = true;
	PrimaryComponentTick.TickInterval = 0.25f;
}

void UTreeResourceComponent::Configure(const TArray<FTreeResourceDef>& Definitions)
{
	Regen.fill(0.0f);
	for (const FTreeResourceDef& Def : Definitions)
	{
		const TreeCore::ResourceId Id = TreeTypes::ToCore(Def.Resource);
		Ledger.SetCapacity(Id, Def.Capacity);
		Ledger.SetValue(Id, Def.Start);
		Regen[TreeCore::ResourceIndex(Id)] = Def.RegenPerSecond;
		OnResourceChanged.Broadcast(Def.Resource, Ledger.GetValue(Id), 0.0f);
	}
}

float UTreeResourceComponent::Add(ETreeResource Resource, float Amount)
{
	const float Stored = Ledger.Add(TreeTypes::ToCore(Resource), Amount);
	if (Stored > 0.0f)
	{
		OnResourceChanged.Broadcast(Resource, GetValue(Resource), Stored);
	}
	return Stored;
}

TreeCore::ResourceAmounts UTreeResourceComponent::ToAmounts(const TArray<FTreeResourceAmount>& Cost)
{
	TreeCore::ResourceAmounts Amounts{};
	for (const FTreeResourceAmount& Entry : Cost)
	{
		Amounts[TreeCore::ResourceIndex(TreeTypes::ToCore(Entry.Resource))] += Entry.Amount;
	}
	return Amounts;
}

bool UTreeResourceComponent::CanAfford(const TArray<FTreeResourceAmount>& Cost) const
{
	return Ledger.CanAfford(ToAmounts(Cost));
}

bool UTreeResourceComponent::Spend(const TArray<FTreeResourceAmount>& Cost)
{
	const TreeCore::ResourceAmounts Amounts = ToAmounts(Cost);
	if (!Ledger.Spend(Amounts))
	{
		return false;
	}
	for (int32 R = 0; R < TreeTypes::kResourceCount; ++R)
	{
		const float Spent = Amounts[static_cast<size_t>(R)];
		if (Spent > 0.0f)
		{
			const ETreeResource Resource = TreeTypes::ResourceFromIndex(R);
			OnResourceChanged.Broadcast(Resource, GetValue(Resource), -Spent);
		}
	}
	return true;
}

void UTreeResourceComponent::TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction)
{
	Super::TickComponent(DeltaTime, TickType, ThisTickFunction);
	for (int32 R = 0; R < TreeTypes::kResourceCount; ++R)
	{
		const size_t S = static_cast<size_t>(R);
		if (Regen[S] <= 0.0f)
		{
			continue;
		}
		const ETreeResource Resource = TreeTypes::ResourceFromIndex(R);
		const float Stored = Ledger.Add(TreeTypes::ToCore(Resource), Regen[S] * DeltaTime);
		RegenNotifyAccumulator[S] += Stored;
		if (RegenNotifyAccumulator[S] >= 1.0f)
		{
			// Delta 0: value changed but no "+N" popup for slow passive income.
			OnResourceChanged.Broadcast(Resource, GetValue(Resource), 0.0f);
			RegenNotifyAccumulator[S] = 0.0f;
		}
	}
}
