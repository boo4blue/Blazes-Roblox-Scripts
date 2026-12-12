#include "ResourceLedger.h"

#include "TreeMath.h"

namespace TreeCore
{
ResourceLedger::ResourceLedger()
{
	Values.fill(0.0f);
	Capacities.fill(100.0f);
}

void ResourceLedger::SetCapacity(ResourceId Id, float Capacity)
{
	const size_t I = ResourceIndex(Id);
	Capacities[I] = Max(Capacity, 0.0f);
	Values[I] = Clamp(Values[I], 0.0f, Capacities[I]);
}

void ResourceLedger::SetValue(ResourceId Id, float Value)
{
	const size_t I = ResourceIndex(Id);
	Values[I] = Clamp(Value, 0.0f, Capacities[I]);
}

float ResourceLedger::GetRoom(ResourceId Id) const
{
	const size_t I = ResourceIndex(Id);
	return Max(Capacities[I] - Values[I], 0.0f);
}

float ResourceLedger::Add(ResourceId Id, float Amount)
{
	if (Amount <= 0.0f)
	{
		return 0.0f;
	}
	const size_t I = ResourceIndex(Id);
	const float Accepted = Min(Amount, GetRoom(Id));
	Values[I] += Accepted;
	return Accepted;
}

bool ResourceLedger::CanAfford(const ResourceAmounts& Cost) const
{
	for (size_t I = 0; I < kResourceCount; ++I)
	{
		if (Cost[I] > 0.0f && Values[I] + 1e-4f < Cost[I])
		{
			return false;
		}
	}
	return true;
}

bool ResourceLedger::Spend(const ResourceAmounts& Cost)
{
	if (!CanAfford(Cost))
	{
		return false;
	}
	for (size_t I = 0; I < kResourceCount; ++I)
	{
		if (Cost[I] > 0.0f)
		{
			Values[I] = Max(Values[I] - Cost[I], 0.0f);
		}
	}
	return true;
}

ResourcePool::ResourcePool()
{
	Amounts.fill(0.0f);
	Capacities.fill(0.0f);
	Regen.fill(0.0f);
}

void ResourcePool::Configure(ResourceId Id, float Capacity, float StartFraction, float RegenPerSecond)
{
	const size_t I = ResourceIndex(Id);
	Capacities[I] = Max(Capacity, 0.0f);
	Amounts[I] = Capacities[I] * Clamp01(StartFraction);
	Regen[I] = Max(RegenPerSecond, 0.0f);
}

float ResourcePool::TotalAmount() const
{
	float Sum = 0.0f;
	for (float A : Amounts)
	{
		Sum += A;
	}
	return Sum;
}

float ResourcePool::TotalCapacity() const
{
	float Sum = 0.0f;
	for (float C : Capacities)
	{
		Sum += C;
	}
	return Sum;
}

float ResourcePool::DepletionFraction() const
{
	const float Cap = TotalCapacity();
	return Cap > 0.0f ? 1.0f - TotalAmount() / Cap : 0.0f;
}

float ResourcePool::Take(ResourceId Id, float Amount)
{
	if (Amount <= 0.0f)
	{
		return 0.0f;
	}
	const size_t I = ResourceIndex(Id);
	const float Taken = Min(Amount, Amounts[I]);
	Amounts[I] -= Taken;
	return Taken;
}

void ResourcePool::TakeAll(ResourceAmounts& OutTaken)
{
	OutTaken = Amounts;
	Amounts.fill(0.0f);
}

void ResourcePool::Tick(float DeltaSeconds)
{
	if (DeltaSeconds <= 0.0f)
	{
		return;
	}
	for (size_t I = 0; I < kResourceCount; ++I)
	{
		Amounts[I] = Min(Amounts[I] + Regen[I] * DeltaSeconds, Capacities[I]);
	}
}

void ResourcePool::Refill() { Amounts = Capacities; }
} // namespace TreeCore
