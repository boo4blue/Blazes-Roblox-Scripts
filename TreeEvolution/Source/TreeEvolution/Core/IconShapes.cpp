#include "IconShapes.h"

#include <cmath>

namespace TreeCore
{
namespace IconInternal
{
using Strokes = std::vector<IconStroke>;

IconStroke Line(std::initializer_list<Vec2> Points) { return IconStroke{std::vector<Vec2>(Points), false}; }
IconStroke Loop(std::initializer_list<Vec2> Points) { return IconStroke{std::vector<Vec2>(Points), true}; }

// Arc from A0 to A1 (radians, 0 = +X, increasing clockwise on screen because Y points down).
IconStroke Arc(const Vec2& C, float Rx, float Ry, float A0, float A1, int Segments = 16)
{
	IconStroke S;
	for (int I = 0; I <= Segments; ++I)
	{
		const float A = Lerp(A0, A1, static_cast<float>(I) / static_cast<float>(Segments));
		S.Points.push_back(Vec2(C.X + std::cos(A) * Rx, C.Y + std::sin(A) * Ry));
	}
	return S;
}

IconStroke Circle(const Vec2& C, float R, int Segments = 20)
{
	IconStroke S = Arc(C, R, R, 0.0f, kTwoPi * (1.0f - 1.0f / static_cast<float>(Segments)), Segments - 1);
	S.bClosed = true;
	return S;
}

IconStroke LeafOutline(const Vec2& Base, const Vec2& Tip, float Width)
{
	const Vec2 D = Tip - Base;
	const Vec2 N(-D.Y, D.X);
	const float L = D.Length();
	const Vec2 Nn = L > 0.0f ? N * (1.0f / L) : Vec2(1.0f, 0.0f);
	IconStroke S;
	const int Steps = 10;
	for (int I = 0; I <= Steps; ++I)
	{
		const float T = static_cast<float>(I) / static_cast<float>(Steps);
		S.Points.push_back(Base + D * T + Nn * (Width * std::sin(kPi * T)));
	}
	for (int I = Steps - 1; I > 0; --I)
	{
		const float T = static_cast<float>(I) / static_cast<float>(Steps);
		S.Points.push_back(Base + D * T - Nn * (Width * std::sin(kPi * T)));
	}
	S.bClosed = true;
	return S;
}
} // namespace IconInternal

std::vector<IconStroke> GetIconStrokes(IconId Id)
{
	using namespace IconInternal;
	switch (Id)
	{
	case IconId::NatureEnergy:
	case IconId::Plant:
		return {LeafOutline(Vec2(0.22f, 0.82f), Vec2(0.82f, 0.18f), 0.2f), Line({{0.14f, 0.9f}, {0.62f, 0.4f}})};
	case IconId::Mana:
		return {Loop({{0.5f, 0.08f}, {0.61f, 0.39f}, {0.92f, 0.5f}, {0.61f, 0.61f}, {0.5f, 0.92f}, {0.39f, 0.61f}, {0.08f, 0.5f},
					{0.39f, 0.39f}}),
			Circle(Vec2(0.5f, 0.5f), 0.07f, 10)};
	case IconId::Water:
	{
		IconStroke Drop = Arc(Vec2(0.5f, 0.6f), 0.26f, 0.26f, -0.35f, kPi + 0.35f, 14);
		Drop.Points.insert(Drop.Points.begin(), Vec2(0.5f, 0.1f));
		Drop.Points.push_back(Vec2(0.5f, 0.1f));
		return {Drop, Arc(Vec2(0.5f, 0.6f), 0.14f, 0.14f, 0.3f, 1.3f, 6)};
	}
	case IconId::Nutrients:
		return {Circle(Vec2(0.32f, 0.66f), 0.14f), Circle(Vec2(0.68f, 0.66f), 0.14f), Circle(Vec2(0.5f, 0.36f), 0.14f),
			Line({{0.5f, 0.22f}, {0.5f, 0.08f}})};
	case IconId::Inspect:
		return {Arc(Vec2(0.5f, 0.78f), 0.46f, 0.42f, -kPi * 0.88f, -kPi * 0.12f), Arc(Vec2(0.5f, 0.22f), 0.46f, 0.42f, kPi * 0.12f, kPi * 0.88f),
			Circle(Vec2(0.5f, 0.5f), 0.13f)};
	case IconId::Analyze:
		return {Circle(Vec2(0.42f, 0.42f), 0.26f), Line({{0.61f, 0.61f}, {0.88f, 0.88f}}), Line({{0.32f, 0.42f}, {0.52f, 0.42f}}),
			Line({{0.42f, 0.32f}, {0.42f, 0.52f}})};
	case IconId::Absorb:
	{
		IconStroke Spiral;
		for (int I = 0; I <= 36; ++I)
		{
			const float T = static_cast<float>(I) / 36.0f;
			const float A = T * kTwoPi * 1.6f;
			const float R = Lerp(0.4f, 0.05f, T);
			Spiral.Points.push_back(Vec2(0.5f + std::cos(A) * R, 0.5f + std::sin(A) * R));
		}
		return {Spiral, Line({{0.9f, 0.62f}, {0.9f, 0.5f}, {0.78f, 0.56f}})};
	}
	case IconId::Extract:
		return {Loop({{0.5f, 0.42f}, {0.7f, 0.6f}, {0.5f, 0.92f}, {0.3f, 0.6f}}), Line({{0.5f, 0.32f}, {0.5f, 0.06f}}),
			Line({{0.36f, 0.18f}, {0.5f, 0.06f}, {0.64f, 0.18f}})};
	case IconId::Harvest:
		return {Arc(Vec2(0.52f, 0.46f), 0.34f, 0.34f, -kPi * 0.95f, kPi * 0.05f), Arc(Vec2(0.56f, 0.5f), 0.24f, 0.22f, -kPi * 0.9f, 0.0f),
			Line({{0.2f, 0.5f}, {0.14f, 0.92f}})};
	case IconId::Attack:
		return {Line({{0.22f, 0.12f}, {0.38f, 0.5f}, {0.3f, 0.88f}}), Line({{0.48f, 0.1f}, {0.62f, 0.5f}, {0.54f, 0.9f}}),
			Line({{0.74f, 0.14f}, {0.86f, 0.5f}, {0.78f, 0.86f}})};
	case IconId::Protect:
		return {Loop({{0.5f, 0.08f}, {0.86f, 0.2f}, {0.82f, 0.56f}, {0.5f, 0.92f}, {0.18f, 0.56f}, {0.14f, 0.2f}}),
			Line({{0.5f, 0.24f}, {0.5f, 0.76f}})};
	case IconId::Influence:
		return {Circle(Vec2(0.5f, 0.5f), 0.08f, 10), Arc(Vec2(0.5f, 0.5f), 0.24f, 0.24f, -kPi * 0.8f, -kPi * 0.2f),
			Arc(Vec2(0.5f, 0.5f), 0.4f, 0.4f, -kPi * 0.8f, -kPi * 0.2f), Arc(Vec2(0.5f, 0.5f), 0.24f, 0.24f, kPi * 0.2f, kPi * 0.8f),
			Arc(Vec2(0.5f, 0.5f), 0.4f, 0.4f, kPi * 0.2f, kPi * 0.8f)};
	case IconId::ConnectRoot:
		return {Circle(Vec2(0.18f, 0.72f), 0.1f), Circle(Vec2(0.82f, 0.28f), 0.1f),
			Line({{0.27f, 0.68f}, {0.4f, 0.56f}, {0.5f, 0.6f}, {0.6f, 0.42f}, {0.73f, 0.32f}})};
	case IconId::Break:
		return {Loop({{0.2f, 0.3f}, {0.5f, 0.12f}, {0.82f, 0.26f}, {0.9f, 0.62f}, {0.62f, 0.88f}, {0.24f, 0.82f}, {0.1f, 0.56f}}),
			Line({{0.5f, 0.12f}, {0.44f, 0.4f}, {0.58f, 0.52f}, {0.48f, 0.86f}})};
	case IconId::Lock:
		return {Loop({{0.22f, 0.46f}, {0.78f, 0.46f}, {0.78f, 0.9f}, {0.22f, 0.9f}}), Arc(Vec2(0.5f, 0.46f), 0.2f, 0.26f, kPi, kTwoPi),
			Line({{0.5f, 0.62f}, {0.5f, 0.74f}})};
	case IconId::Close:
		return {Line({{0.22f, 0.22f}, {0.78f, 0.78f}}), Line({{0.78f, 0.22f}, {0.22f, 0.78f}})};
	case IconId::Settings:
	{
		IconStroke Gear;
		const int Teeth = 8;
		for (int I = 0; I < Teeth * 4; ++I)
		{
			const float A = kTwoPi * static_cast<float>(I) / static_cast<float>(Teeth * 4);
			const float R = ((I / 2) % 2 == 0) ? 0.42f : 0.32f;
			Gear.Points.push_back(Vec2(0.5f + std::cos(A) * R, 0.5f + std::sin(A) * R));
		}
		Gear.bClosed = true;
		return {Gear, Circle(Vec2(0.5f, 0.5f), 0.13f)};
	}
	case IconId::View:
		return {Line({{0.1f, 0.34f}, {0.1f, 0.1f}, {0.34f, 0.1f}}), Line({{0.66f, 0.1f}, {0.9f, 0.1f}, {0.9f, 0.34f}}),
			Line({{0.9f, 0.66f}, {0.9f, 0.9f}, {0.66f, 0.9f}}), Line({{0.34f, 0.9f}, {0.1f, 0.9f}, {0.1f, 0.66f}}),
			Line({{0.3f, 0.7f}, {0.5f, 0.3f}, {0.7f, 0.7f}}), Line({{0.5f, 0.7f}, {0.5f, 0.82f}})};
	case IconId::Mushroom:
		return {Arc(Vec2(0.5f, 0.52f), 0.4f, 0.36f, kPi, kTwoPi), Line({{0.1f, 0.52f}, {0.9f, 0.52f}}),
			Loop({{0.4f, 0.52f}, {0.6f, 0.52f}, {0.62f, 0.9f}, {0.38f, 0.9f}})};
	case IconId::Rock:
		return {Loop({{0.1f, 0.84f}, {0.22f, 0.44f}, {0.44f, 0.24f}, {0.7f, 0.3f}, {0.9f, 0.6f}, {0.88f, 0.84f}}),
			Line({{0.44f, 0.24f}, {0.52f, 0.52f}, {0.9f, 0.6f}})};
	case IconId::Crystal:
		return {Loop({{0.5f, 0.06f}, {0.72f, 0.3f}, {0.72f, 0.76f}, {0.5f, 0.94f}, {0.28f, 0.76f}, {0.28f, 0.3f}}),
			Line({{0.5f, 0.06f}, {0.5f, 0.94f}})};
	case IconId::FallenTree:
		return {Loop({{0.22f, 0.36f}, {0.86f, 0.36f}, {0.86f, 0.7f}, {0.22f, 0.7f}}), Arc(Vec2(0.22f, 0.53f), 0.1f, 0.17f, 0.0f, kTwoPi, 16),
			Circle(Vec2(0.22f, 0.53f), 0.05f, 8)};
	case IconId::Seed:
		return {LeafOutline(Vec2(0.5f, 0.9f), Vec2(0.5f, 0.42f), 0.14f), Line({{0.5f, 0.42f}, {0.5f, 0.12f}}),
			Line({{0.5f, 0.3f}, {0.26f, 0.12f}}), Line({{0.5f, 0.3f}, {0.74f, 0.12f}})};
	case IconId::Animal:
		return {Circle(Vec2(0.5f, 0.68f), 0.2f), Circle(Vec2(0.22f, 0.4f), 0.09f, 10), Circle(Vec2(0.4f, 0.22f), 0.09f, 10),
			Circle(Vec2(0.6f, 0.22f), 0.09f, 10), Circle(Vec2(0.78f, 0.4f), 0.09f, 10)};
	case IconId::None:
	case IconId::Count: break;
	}
	return {};
}

const char* IconName(IconId Id)
{
	switch (Id)
	{
	case IconId::None: return "None";
	case IconId::NatureEnergy: return "NatureEnergy";
	case IconId::Mana: return "Mana";
	case IconId::Water: return "Water";
	case IconId::Nutrients: return "Nutrients";
	case IconId::Inspect: return "Inspect";
	case IconId::Analyze: return "Analyze";
	case IconId::Absorb: return "Absorb";
	case IconId::Extract: return "Extract";
	case IconId::Harvest: return "Harvest";
	case IconId::Attack: return "Attack";
	case IconId::Protect: return "Protect";
	case IconId::Influence: return "Influence";
	case IconId::ConnectRoot: return "ConnectRoot";
	case IconId::Break: return "Break";
	case IconId::Lock: return "Lock";
	case IconId::Close: return "Close";
	case IconId::Settings: return "Settings";
	case IconId::View: return "View";
	case IconId::Plant: return "Plant";
	case IconId::Mushroom: return "Mushroom";
	case IconId::Rock: return "Rock";
	case IconId::Crystal: return "Crystal";
	case IconId::FallenTree: return "FallenTree";
	case IconId::Seed: return "Seed";
	case IconId::Animal: return "Animal";
	case IconId::Count: break;
	}
	return "Unknown";
}
} // namespace TreeCore
