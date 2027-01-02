// Stored resource values. ResourceLedger = the tree's storage; ResourcePool = what an object holds.
#pragma once

#include <array>
#include <cstddef>

namespace TreeCore
{
enum class ResourceId : int
{
	NatureEnergy = 0,
	Mana = 1,
	Water = 2,
	Nutrients = 3,
	Count = 4
};
constexpr size_t kResourceCount = static_cast<size_t>(ResourceId::Count);

using ResourceAmounts = std::array<float, kResourceCount>;

inline size_t ResourceIndex(ResourceId Id) { return static_cast<size_t>(Id); }

class ResourceLedger
{
public:
	ResourceLedger();

	void SetCapacity(ResourceId Id, float Capacity);
	void SetValue(ResourceId Id, float Value); // clamped to [0, capacity]

	float GetValue(ResourceId Id) const { return Values[ResourceIndex(Id)]; }
	float GetCapacity(ResourceId Id) const { return Capacities[ResourceIndex(Id)]; }
	float GetRoom(ResourceId Id) const;

	// Adds up to Amount; returns how much was actually stored (0 when full or Amount <= 0).
	float Add(ResourceId Id, float Amount);
	bool CanAfford(const ResourceAmounts& Cost) const;
	// All-or-nothing spend. Returns false (and changes nothing) if any resource is short.
	bool Spend(const ResourceAmounts& Cost);

private:
	ResourceAmounts Values;
	ResourceAmounts Capacities;
};

// Resources held by a world object, with optional regeneration up to capacity.
class ResourcePool
{
public:
	ResourcePool();

	void Configure(ResourceId Id, float Capacity, float StartFraction, float RegenPerSecond);
	float GetAmount(ResourceId Id) const { return Amounts[ResourceIndex(Id)]; }
	float GetCapacity(ResourceId Id) const { return Capacities[ResourceIndex(Id)]; }
	float TotalAmount() const;
	float TotalCapacity() const;
	// 0 = full, 1 = fully drained. 0 for objects that hold nothing.
	float DepletionFraction() const;

	// Removes up to Amount; returns what was taken.
	float Take(ResourceId Id, float Amount);
	void TakeAll(ResourceAmounts& OutTaken);
	void Tick(float DeltaSeconds);
	void Refill();

private:
	ResourceAmounts Amounts;
	ResourceAmounts Capacities;
	ResourceAmounts Regen;
};
} // namespace TreeCore
