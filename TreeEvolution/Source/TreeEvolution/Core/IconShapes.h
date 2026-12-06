// Vector icon set drawn as anti-aliased polylines (no texture assets, crisp at any DPI).
// Coordinates are normalised to [0, 1] with Y pointing DOWN (Slate convention).
#pragma once

#include "TreeMath.h"

#include <vector>

namespace TreeCore
{
enum class IconId
{
	None,
	// Resources
	NatureEnergy,
	Mana,
	Water,
	Nutrients,
	// Actions
	Inspect,
	Analyze,
	Absorb,
	Extract,
	Harvest,
	Attack,
	Protect,
	Influence,
	ConnectRoot,
	Break,
	// UI
	Lock,
	Close,
	Settings,
	View,
	// Categories
	Plant,
	Mushroom,
	Rock,
	Crystal,
	FallenTree,
	Seed,
	Animal,
	Count
};

struct IconStroke
{
	std::vector<Vec2> Points;
	bool bClosed = false;
};

std::vector<IconStroke> GetIconStrokes(IconId Id);
const char* IconName(IconId Id);
} // namespace TreeCore
