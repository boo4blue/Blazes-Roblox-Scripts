// Native unit tests for the engine-independent TreeCore systems.
// Build + run: Tests/Native/run_tests.sh  (plain g++/clang, no Unreal needed)
#include "ActionRules.h"
#include "ForestAssembler.h"
#include "ForestLayout.h"
#include "GestureClassifier.h"
#include "HudLayout.h"
#include "IconShapes.h"
#include "LookMath.h"
#include "MeshBuilders.h"
#include "PropGenerators.h"
#include "ResourceLedger.h"
#include "SaplingGenerator.h"
#include "TerrainGenerator.h"
#include "TimeScaleStack.h"

#include <cmath>
#include <cstdio>
#include <functional>
#include <string>
#include <vector>

using namespace TreeCore;

namespace
{
int GFailures = 0;
int GChecks = 0;
std::string GCurrent;

void Check(bool bCondition, const char* Expr, const char* File, int Line)
{
	++GChecks;
	if (!bCondition)
	{
		++GFailures;
		std::printf("  FAIL [%s] %s:%d  %s\n", GCurrent.c_str(), File, Line, Expr);
	}
}
#define CHECK(Expr) Check((Expr), #Expr, __FILE__, __LINE__)
#define CHECK_NEAR(A, B, Eps) Check(std::fabs((A) - (B)) <= (Eps), #A " ~= " #B, __FILE__, __LINE__)

struct TestCase
{
	const char* Name;
	std::function<void()> Fn;
};
std::vector<TestCase>& Registry()
{
	static std::vector<TestCase> R;
	return R;
}
struct Registrar
{
	Registrar(const char* Name, std::function<void()> Fn) { Registry().push_back({Name, std::move(Fn)}); }
};
#define TEST(Name) \
	void Name(); \
	Registrar Name##_reg(#Name, Name); \
	void Name()

bool MeshOk(const MeshData& M, const char* What)
{
	std::string Err;
	const bool bOk = M.Validate(Err);
	if (!bOk)
	{
		std::printf("    mesh '%s' invalid: %s\n", What, Err.c_str());
	}
	return bOk;
}

// ---------------------------------------------------------------- Gestures
TEST(Gesture_QuickTapProducesTap)
{
	GestureClassifier G;
	const Vec2 Vp(2400.0f, 1080.0f);
	G.TouchBegan(0, Vec2(1500, 500), 0.0, Vp);
	CHECK(G.TouchMoved(0, Vec2(1503, 502), 0.05).Type == GestureEvent::EType::None);
	const GestureEvent E = G.TouchEnded(0, Vec2(1504, 503), 0.12);
	CHECK(E.Type == GestureEvent::EType::Tap);
	CHECK_NEAR(E.Position.X, 1504.0f, 0.01f);
	CHECK(G.ActiveTouchCount() == 0);
}

TEST(Gesture_LongPressIsNotTap)
{
	GestureClassifier G;
	G.TouchBegan(0, Vec2(1500, 500), 0.0, Vec2(2400, 1080));
	CHECK(G.TouchEnded(0, Vec2(1500, 500), 0.9).Type == GestureEvent::EType::None);
}

TEST(Gesture_DragInLookZoneRotatesAndIsNotTap)
{
	GestureClassifier G;
	G.TouchBegan(1, Vec2(1500, 500), 0.0, Vec2(2400, 1080));
	// First move crosses the slop: no jump, delta from the crossing point onward.
	GestureEvent E = G.TouchMoved(1, Vec2(1560, 500), 0.02);
	CHECK(E.Type == GestureEvent::EType::LookDelta);
	CHECK_NEAR(E.Delta.X, 0.0f, 0.01f);
	E = G.TouchMoved(1, Vec2(1600, 480), 0.04);
	CHECK(E.Type == GestureEvent::EType::LookDelta);
	CHECK_NEAR(E.Delta.X, 40.0f, 0.01f);
	CHECK_NEAR(E.Delta.Y, -20.0f, 0.01f);
	CHECK(G.IsLookActive());
	CHECK(G.TouchEnded(1, Vec2(1600, 480), 0.1).Type == GestureEvent::EType::None);
	CHECK(!G.IsLookActive());
}

TEST(Gesture_DragOnLeftSideDoesNotLook)
{
	GestureClassifier G;
	G.TouchBegan(0, Vec2(200, 500), 0.0, Vec2(2400, 1080));
	CHECK(G.TouchMoved(0, Vec2(400, 500), 0.05).Type == GestureEvent::EType::None);
	CHECK(G.TouchEnded(0, Vec2(400, 500), 0.1).Type == GestureEvent::EType::None);
}

TEST(Gesture_SecondFingerCannotStealLook)
{
	GestureClassifier G;
	const Vec2 Vp(2400, 1080);
	G.TouchBegan(0, Vec2(1500, 500), 0.0, Vp);
	G.TouchMoved(0, Vec2(1600, 500), 0.02);
	G.TouchBegan(1, Vec2(1800, 600), 0.03, Vp);
	CHECK(G.TouchMoved(1, Vec2(1900, 600), 0.05).Type == GestureEvent::EType::None);
	CHECK(G.TouchMoved(0, Vec2(1610, 500), 0.06).Type == GestureEvent::EType::LookDelta);
	G.CancelAll();
	CHECK(G.ActiveTouchCount() == 0);
	CHECK(!G.IsLookActive());
}

TEST(Gesture_SlopScalesWithScreen)
{
	// 15 px moves: a tap on a big tablet, a drag on a tiny screen.
	GestureClassifier G;
	G.TouchBegan(0, Vec2(1500, 500), 0.0, Vec2(2732, 2048));
	CHECK(G.TouchEnded(0, Vec2(1515, 500), 0.1).Type == GestureEvent::EType::Tap);
	G.TouchBegan(0, Vec2(500, 300), 0.0, Vec2(800, 480));
	G.TouchMoved(0, Vec2(515, 300), 0.05);
	CHECK(G.TouchEnded(0, Vec2(515, 300), 0.1).Type == GestureEvent::EType::None);
}

TEST(Gesture_InvalidIdsIgnored)
{
	GestureClassifier G;
	G.TouchBegan(-1, Vec2(0, 0), 0.0, Vec2(100, 100));
	G.TouchBegan(99, Vec2(0, 0), 0.0, Vec2(100, 100));
	CHECK(G.ActiveTouchCount() == 0);
	CHECK(G.TouchEnded(3, Vec2(0, 0), 0.0).Type == GestureEvent::EType::None);
}

// ---------------------------------------------------------------- Time scale
TEST(TimeScale_EasesToSlowestAndBack)
{
	TimeScaleStack S;
	CHECK_NEAR(S.GetCurrent(), 1.0f, 1e-6f);
	const auto A = S.Push(0.25f, 0.15f);
	const auto B = S.Push(0.5f, 0.15f);
	CHECK_NEAR(S.GetTarget(), 0.25f, 1e-6f);
	for (int I = 0; I < 120; ++I)
	{
		S.Tick(1.0f / 60.0f, 0.2f);
	}
	CHECK_NEAR(S.GetCurrent(), 0.25f, 1e-4f);
	CHECK(S.Release(A));
	CHECK(!S.Release(A));
	for (int I = 0; I < 120; ++I)
	{
		S.Tick(1.0f / 60.0f, 0.2f);
	}
	CHECK_NEAR(S.GetCurrent(), 0.5f, 1e-4f);
	S.Release(B);
	for (int I = 0; I < 120; ++I)
	{
		S.Tick(1.0f / 60.0f, 0.2f);
	}
	CHECK_NEAR(S.GetCurrent(), 1.0f, 1e-4f);
	CHECK(!S.HasRequests());
}

TEST(TimeScale_BlendIsFrameRateIndependent)
{
	TimeScaleStack A;
	TimeScaleStack B;
	A.Push(0.2f, 0.3f);
	B.Push(0.2f, 0.3f);
	for (int I = 0; I < 30; ++I)
	{
		A.Tick(1.0f / 30.0f, 0.3f);
	}
	for (int I = 0; I < 120; ++I)
	{
		B.Tick(1.0f / 120.0f, 0.3f);
	}
	CHECK_NEAR(A.GetCurrent(), B.GetCurrent(), 0.01f);
	CHECK(A.GetCurrent() < 0.4f);
}

TEST(TimeScale_ClampsAndHandles)
{
	TimeScaleStack S;
	const auto H = S.Push(0.0f, 0.0f);
	CHECK(H != TimeScaleStack::kInvalidHandle);
	S.Tick(0.016f, 0.2f);
	CHECK_NEAR(S.GetCurrent(), TimeScaleStack::kMinScale, 1e-6f);
	S.ReleaseAll();
	S.Tick(0.0f, 0.2f); // zero delta must not jump
	CHECK_NEAR(S.GetCurrent(), TimeScaleStack::kMinScale, 1e-6f);
}

// ---------------------------------------------------------------- Resources
TEST(Ledger_AddClampsAndSpendIsAtomic)
{
	ResourceLedger L;
	L.SetCapacity(ResourceId::Water, 100.0f);
	L.SetValue(ResourceId::Water, 90.0f);
	CHECK_NEAR(L.Add(ResourceId::Water, 25.0f), 10.0f, 1e-5f);
	CHECK_NEAR(L.GetValue(ResourceId::Water), 100.0f, 1e-5f);
	CHECK_NEAR(L.Add(ResourceId::Water, 5.0f), 0.0f, 1e-5f);
	CHECK_NEAR(L.Add(ResourceId::Water, -5.0f), 0.0f, 1e-5f);

	L.SetValue(ResourceId::Mana, 3.0f);
	ResourceAmounts Cost{};
	Cost[ResourceIndex(ResourceId::Water)] = 10.0f;
	Cost[ResourceIndex(ResourceId::Mana)] = 5.0f;
	CHECK(!L.CanAfford(Cost));
	CHECK(!L.Spend(Cost));
	CHECK_NEAR(L.GetValue(ResourceId::Water), 100.0f, 1e-5f); // untouched
	L.SetValue(ResourceId::Mana, 5.0f);
	CHECK(L.Spend(Cost));
	CHECK_NEAR(L.GetValue(ResourceId::Water), 90.0f, 1e-5f);
	CHECK_NEAR(L.GetValue(ResourceId::Mana), 0.0f, 1e-5f);
}

TEST(Pool_TakeRegenDepletion)
{
	ResourcePool P;
	CHECK_NEAR(P.DepletionFraction(), 0.0f, 1e-6f); // holds nothing
	P.Configure(ResourceId::Mana, 40.0f, 1.0f, 2.0f);
	CHECK_NEAR(P.Take(ResourceId::Mana, 15.0f), 15.0f, 1e-5f);
	CHECK_NEAR(P.Take(ResourceId::Water, 15.0f), 0.0f, 1e-5f);
	CHECK_NEAR(P.DepletionFraction(), 15.0f / 40.0f, 1e-5f);
	P.Tick(5.0f);
	CHECK_NEAR(P.GetAmount(ResourceId::Mana), 35.0f, 1e-4f);
	P.Tick(100.0f);
	CHECK_NEAR(P.GetAmount(ResourceId::Mana), 40.0f, 1e-4f);
	ResourceAmounts Taken{};
	P.TakeAll(Taken);
	CHECK_NEAR(Taken[ResourceIndex(ResourceId::Mana)], 40.0f, 1e-4f);
	CHECK_NEAR(P.TotalAmount(), 0.0f, 1e-6f);
}

// ---------------------------------------------------------------- Action rules
TEST(Rules_AllBranches)
{
	ActionRuleInput In;
	CHECK(EvaluateActionRule(In).State == ActionState::Available);

	ActionRuleInput NotListed = In;
	NotListed.bListedOnObject = false;
	CHECK(EvaluateActionRule(NotListed).State == ActionState::Hidden);

	ActionRuleInput Locked = In;
	Locked.bHasRequiredAbility = false;
	Locked.bHideWhenUnavailable = true; // locked future actions still show
	CHECK(EvaluateActionRule(Locked).State == ActionState::Locked);

	ActionRuleInput Far = In;
	Far.bRequiresReach = true;
	Far.bInReach = false;
	ActionRuleResult R = EvaluateActionRule(Far);
	CHECK(R.State == ActionState::Unavailable && R.Reason == ActionBlockReason::OutOfReach);
	Far.bHideWhenUnavailable = true;
	CHECK(EvaluateActionRule(Far).State == ActionState::Hidden);

	ActionRuleInput Empty = In;
	Empty.bCollectsResources = true;
	Empty.CollectableAmount = 0.0f;
	Empty.StorageRoom = 50.0f;
	CHECK(EvaluateActionRule(Empty).Reason == ActionBlockReason::Depleted);

	ActionRuleInput Full = Empty;
	Full.CollectableAmount = 10.0f;
	Full.StorageRoom = 0.0f;
	CHECK(EvaluateActionRule(Full).Reason == ActionBlockReason::StorageFull);

	ActionRuleInput Poor = In;
	Poor.bCanAffordCost = false;
	CHECK(EvaluateActionRule(Poor).Reason == ActionBlockReason::CannotAfford);

	ActionRuleInput Done = In;
	Done.bAlreadyDone = true;
	CHECK(EvaluateActionRule(Done).Reason == ActionBlockReason::AlreadyDone);

	ActionRuleInput Gone = Far;
	Gone.bTargetValid = false;
	Gone.bHideWhenUnavailable = false;
	CHECK(EvaluateActionRule(Gone).Reason == ActionBlockReason::TargetGone);
	CHECK(std::string(ActionBlockReasonText(ActionBlockReason::OutOfReach)).size() > 0);
}

// ---------------------------------------------------------------- Look
TEST(Look_ResolutionIndependentAndInvert)
{
	LookParams P;
	const Vec2 Phone = DragToLookDegrees(Vec2(108.0f, -54.0f), 1080.0f, P);
	const Vec2 Tablet = DragToLookDegrees(Vec2(204.8f, -102.4f), 2048.0f, P);
	CHECK_NEAR(Phone.X, Tablet.X, 1e-3f);
	CHECK_NEAR(Phone.Y, Tablet.Y, 1e-3f);
	CHECK(Phone.X > 0.0f); // swipe right -> look right
	CHECK(Phone.Y > 0.0f); // swipe up -> look up
	P.bInvertY = true;
	CHECK(DragToLookDegrees(Vec2(0.0f, -54.0f), 1080.0f, P).Y < 0.0f);
	P.Sensitivity = 2.0f;
	CHECK_NEAR(DragToLookDegrees(Vec2(108.0f, 0.0f), 1080.0f, P).X, Phone.X * 2.0f, 1e-3f);
	CHECK_NEAR(DragToLookDegrees(Vec2(10.0f, 0.0f), 0.0f, P).X, 0.0f, 1e-6f);
	CHECK_NEAR(NormalizeAngleDeg(370.0f), 10.0f, 1e-4f);
	CHECK_NEAR(NormalizeAngleDeg(-190.0f), 170.0f, 1e-4f);
	CHECK_NEAR(AngleDeltaDeg(170.0f, -170.0f), 20.0f, 1e-4f);
	CHECK_NEAR(SmoothingAlpha(0.0f, 0.1f), 0.0f, 1e-6f);
	CHECK_NEAR(SmoothingAlpha(0.1f, 0.0f), 1.0f, 1e-6f);
}

// ---------------------------------------------------------------- HUD layout
TEST(Hud_PanelNeverOverlapsHudOnSupportedScreens)
{
	struct Screen
	{
		const char* Name;
		float Aspect;
		float Inset;
	};
	const Screen Screens[] = {{"4:3 tablet", 4.0f / 3.0f, 0.0f}, {"16:10 tablet", 1.6f, 0.0f}, {"16:9 phone", 16.0f / 9.0f, 0.0f},
		{"19.5:9 notch", 19.5f / 9.0f, 122.0f}, {"20:9 punch-hole", 20.0f / 9.0f, 60.0f}, {"21:9 phone", 21.0f / 9.0f, 0.0f}};
	for (const Screen& S : Screens)
	{
		GCurrent = std::string("Hud ") + S.Name;
		const Vec2 Vp(1080.0f * S.Aspect, 1080.0f);
		SafeInsets In;
		In.Left = S.Inset;
		In.Right = S.Inset;
		In.Bottom = S.Inset > 0.0f ? 40.0f : 0.0f;
		const HudLayout L = ComputeHudLayout(Vp, In);
		CHECK(L.Safe.Contains(L.ResourcePanel));
		CHECK(L.Safe.Contains(L.TopButtons));
		CHECK(L.Safe.Contains(L.Toast));
		CHECK(!L.ResourcePanel.Intersects(L.TopButtons));
		CHECK(!L.Toast.Intersects(L.ResourcePanel));
		CHECK(!L.Toast.Intersects(L.TopButtons));
		CHECK(L.Toast.W >= 400.0f);
		for (int Actions = 1; Actions <= 6; ++Actions)
		{
			const Vec2 Size(HudMetrics::kPanelWidth, InteractionPanelHeight(Actions));
			CHECK(Size.X <= L.PanelArea.W);
			CHECK(Size.Y <= L.PanelArea.H);
			for (float AX = 0.0f; AX <= Vp.X; AX += Vp.X / 12.0f)
			{
				for (float AY = 0.0f; AY <= Vp.Y; AY += Vp.Y / 8.0f)
				{
					const Rect P = PlaceFloatingPanel(Vec2(AX, AY), Size, L.PanelArea, HudMetrics::kPanelAnchorGap);
					CHECK(L.PanelArea.Contains(P));
					CHECK(!P.Intersects(L.ResourcePanel));
					CHECK(!P.Intersects(L.TopButtons));
					CHECK(!P.Intersects(L.Toast));
				}
			}
		}
		// With the camera framing the object at 30% width, the panel should not cover the anchor.
		const Vec2 Anchor(L.Safe.X + L.Safe.W * 0.3f, 600.0f);
		const Rect P = PlaceFloatingPanel(Anchor, Vec2(HudMetrics::kPanelWidth, InteractionPanelHeight(4)), L.PanelArea,
			HudMetrics::kPanelAnchorGap);
		CHECK(P.X >= Anchor.X);
	}
	GCurrent = "Hud_PanelNeverOverlapsHudOnSupportedScreens";
}

// ---------------------------------------------------------------- Meshes
TEST(Mesh_WindingIsOutwardForClosedShapes)
{
	MeshData M;
	AppendEllipsoid(M, Vec3(10, 20, 30), Vec3(40, 30, 20), 2, 0.0f, 1u, [](const Vec3&, const Vec3&) { return Color(); });
	int Bad = 0;
	for (size_t I = 0; I + 2 < M.Indices.size(); I += 3)
	{
		const Vec3& A = M.Positions[M.Indices[I]];
		const Vec3& B = M.Positions[M.Indices[I + 1]];
		const Vec3& C = M.Positions[M.Indices[I + 2]];
		Bad += Dot(FrontNormal(A, B, C), (A + B + C) / 3.0f - Vec3(10, 20, 30)) > 0.0f ? 0 : 1;
	}
	CHECK(Bad == 0);
	// Vertex normals agree with face winding.
	CHECK(Dot(M.Normals[0], M.Positions[0] - Vec3(10, 20, 30)) > 0.0f);

	MeshData Tube;
	TubeOptions Opts;
	Opts.bCapStart = true;
	AppendTube(Tube, {{Vec3(0, 0, 0), 5.0f, Color()}, {Vec3(0, 0, 50), 4.0f, Color()}, {Vec3(10, 0, 100), 3.0f, Color()}}, Opts);
	CHECK(MeshOk(Tube, "tube"));
	Bad = 0;
	for (size_t I = 0; I + 2 < Tube.Indices.size(); I += 3)
	{
		const Vec3& A = Tube.Positions[Tube.Indices[I]];
		const Vec3& B = Tube.Positions[Tube.Indices[I + 1]];
		const Vec3& C = Tube.Positions[Tube.Indices[I + 2]];
		const Vec3 N = FrontNormal(A, B, C);
		const Vec3 AvgVertexNormal = Tube.Normals[Tube.Indices[I]] + Tube.Normals[Tube.Indices[I + 1]] + Tube.Normals[Tube.Indices[I + 2]];
		Bad += Dot(N, AvgVertexNormal) > 0.0f ? 0 : 1;
	}
	CHECK(Bad == 0);

	MeshData Lathe;
	AppendLathe(Lathe, {{0.0f, 0.0f}, {10.0f, 0.0f}, {10.0f, 20.0f}, {0.0f, 20.0f}}, {Color(), Color(), Color(), Color()}, 12, Transform());
	CHECK(MeshOk(Lathe, "lathe"));
	Bad = 0;
	for (size_t I = 0; I + 2 < Lathe.Indices.size(); I += 3)
	{
		const Vec3& A = Lathe.Positions[Lathe.Indices[I]];
		const Vec3& B = Lathe.Positions[Lathe.Indices[I + 1]];
		const Vec3& C = Lathe.Positions[Lathe.Indices[I + 2]];
		Bad += Dot(FrontNormal(A, B, C), (A + B + C) / 3.0f - Vec3(0, 0, 10)) > 0.0f ? 0 : 1;
	}
	CHECK(Bad == 0);
}

TEST(Mesh_MirroredAppendKeepsWinding)
{
	MeshData Src;
	AppendEllipsoid(Src, Vec3(0, 0, 0), Vec3(10, 10, 10), 1, 0.0f, 1u, [](const Vec3&, const Vec3&) { return Color(); });
	Transform Xf;
	Xf.Scale = Vec3(-1.0f, 1.0f, 1.0f);
	Xf.Translation = Vec3(100, 0, 0);
	MeshData Dst;
	Dst.Append(Src, Xf);
	int Bad = 0;
	for (size_t I = 0; I + 2 < Dst.Indices.size(); I += 3)
	{
		const Vec3& A = Dst.Positions[Dst.Indices[I]];
		const Vec3& B = Dst.Positions[Dst.Indices[I + 1]];
		const Vec3& C = Dst.Positions[Dst.Indices[I + 2]];
		Bad += Dot(FrontNormal(A, B, C), (A + B + C) / 3.0f - Vec3(100, 0, 0)) > 0.0f ? 0 : 1;
	}
	CHECK(Bad == 0);
}

TEST(Mesh_SaplingValidAndPlausible)
{
	const SaplingMeshes S = BuildSapling(SaplingParams());
	CHECK(MeshOk(S.Bark, "sapling bark"));
	CHECK(MeshOk(S.Leaves, "sapling leaves"));
	Vec3 Lo;
	Vec3 Hi;
	S.Bark.ComputeBounds(Lo, Hi);
	CHECK(Hi.Z > 130.0f && Hi.Z < 175.0f); // ~1.4 m sapling
	CHECK(Lo.Z < -5.0f);                   // roots go into the ground
	CHECK(S.CrownTop.Z > 130.0f);
	CHECK(S.Leaves.TriangleCount() > 300);
	CHECK(S.Bark.TriangleCount() + S.Leaves.TriangleCount() < 12000); // mobile budget for the hero mesh
	std::printf("    sapling: bark %zu tris, leaves %zu tris\n", S.Bark.TriangleCount(), S.Leaves.TriangleCount());
}

TEST(Mesh_AllPropsAndDecorValid)
{
	TerrainParams T;
	T.Ponds.push_back({Vec2(800, 0), 300.0f, 70.0f});
	for (int K = 0; K < static_cast<int>(PropKind::Count); ++K)
	{
		const PropKind Kind = static_cast<PropKind>(K);
		GCurrent = std::string("Prop ") + PropKindName(Kind);
		for (uint32_t Seed = 1; Seed <= 4; ++Seed)
		{
			PropBuildContext Ctx;
			Ctx.Terrain = &T;
			Ctx.WorldPosition = Vec3(800, 0, PondWaterLevel(T, T.Ponds[0]));
			Ctx.Radius = 300.0f;
			Ctx.Seed = Seed * 7919u;
			const PropMeshSet M = BuildPropMeshes(Kind, Ctx);
			const size_t Tris = M.Surface.TriangleCount() + M.Foliage.TriangleCount() + M.Emissive.TriangleCount() +
				M.Water.TriangleCount() + M.WingLeft.TriangleCount() + M.WingRight.TriangleCount();
			CHECK(Tris > 0);
			CHECK(Tris < 12000);
			CHECK(MeshOk(M.Surface, "surface") && MeshOk(M.Foliage, "foliage") && MeshOk(M.Emissive, "emissive") &&
				MeshOk(M.Water, "water") && MeshOk(M.WingLeft, "wingL") && MeshOk(M.WingRight, "wingR"));
			CHECK(M.SelectRadius >= 35.0f && M.SelectRadius < 800.0f);
			if (Seed == 1)
			{
				std::printf("    %-14s %6zu tris  select r=%.0f\n", PropKindName(Kind), Tris, static_cast<double>(M.SelectRadius));
			}
		}
	}
	for (int K = 0; K < static_cast<int>(DecorKind::Count); ++K)
	{
		GCurrent = "Decor " + std::to_string(K);
		const PropMeshSet M = BuildDecorMeshes(static_cast<DecorKind>(K), 42u);
		CHECK(MeshOk(M.Surface, "decor surface") && MeshOk(M.Foliage, "decor foliage"));
		CHECK(M.Surface.TriangleCount() + M.Foliage.TriangleCount() > 0);
	}
	GCurrent = "Mesh_AllPropsAndDecorValid";
}

TEST(Terrain_MeshAndPonds)
{
	TerrainParams T;
	T.Ponds.push_back({Vec2(800, 0), 300.0f, 70.0f});
	const MeshData M = BuildTerrainMesh(T);
	CHECK(MeshOk(M, "terrain"));
	CHECK(M.TriangleCount() < 40000);
	for (size_t I = 0; I + 2 < M.Indices.size(); I += 3)
	{
		if (FrontNormal(M.Positions[M.Indices[I]], M.Positions[M.Indices[I + 1]], M.Positions[M.Indices[I + 2]]).Z <= 0.0f)
		{
			CHECK(false && "terrain triangle faces down");
			break;
		}
	}
	const float Water = PondWaterLevel(T, T.Ponds[0]);
	CHECK(TerrainHeight(T, 800, 0) < Water - 20.0f);  // pond centre is under water
	CHECK(TerrainHeight(T, 800 + 420, 0) > Water);    // banks are dry
	CHECK(std::fabs(TerrainHeight(T, 0, 0)) < 60.0f); // sapling sits near zero
}

// ---------------------------------------------------------------- Layout
TEST(Layout_DeterministicCompleteAndNonOverlapping)
{
	const LayoutParams P;
	const TerrainParams Base;
	const ForestLayout A = GenerateForestLayout(P, Base);
	const ForestLayout B = GenerateForestLayout(P, Base);
	CHECK(A.Props.size() == B.Props.size() && A.Decor.size() == B.Decor.size());
	bool bSame = true;
	for (size_t I = 0; I < A.Props.size() && I < B.Props.size(); ++I)
	{
		bSame = bSame && A.Props[I].Kind == B.Props[I].Kind && A.Props[I].Position.X == B.Props[I].Position.X;
	}
	CHECK(bSame);

	int Counts[static_cast<int>(PropKind::Count)] = {};
	for (const Placement& Pl : A.Props)
	{
		++Counts[static_cast<int>(Pl.Kind)];
	}
	CHECK(Counts[static_cast<int>(PropKind::Pond)] == 1);
	CHECK(Counts[static_cast<int>(PropKind::Spring)] == 1);
	CHECK(Counts[static_cast<int>(PropKind::Crystal)] == P.Crystals);
	CHECK(Counts[static_cast<int>(PropKind::FallenLog)] == P.FallenLogs);
	CHECK(Counts[static_cast<int>(PropKind::Sunpetal)] == P.Sunpetals);
	CHECK(Counts[static_cast<int>(PropKind::SeedPod)] == P.SeedPods);
	CHECK(Counts[static_cast<int>(PropKind::Hare)] == P.Hares);
	CHECK(Counts[static_cast<int>(PropKind::Glowmoth)] == P.Glowmoths);
	CHECK(Counts[static_cast<int>(PropKind::Dewfern)] == P.Dewferns);
	CHECK(Counts[static_cast<int>(PropKind::VeinedBoulder)] == P.VeinedBoulders);

	int NearCrystals = 0;
	int FarCrystals = 0;
	for (const Placement& Pl : A.Props)
	{
		const float D = std::sqrt(Pl.Position.X * Pl.Position.X + Pl.Position.Y * Pl.Position.Y);
		if (Pl.Kind != PropKind::Glowmoth)
		{
			CHECK(D >= P.SaplingKeepOut);
		}
		if (Pl.Kind == PropKind::Crystal)
		{
			(D < 1500.0f ? NearCrystals : FarCrystals) += 1;
		}
		if (Pl.Kind == PropKind::Pond || Pl.Kind == PropKind::Spring || IsCreature(Pl.Kind))
		{
			continue;
		}
		for (const Placement& Other : A.Props)
		{
			if (&Other == &Pl || Other.Kind == PropKind::Pond || Other.Kind == PropKind::Spring || IsCreature(Other.Kind))
			{
				continue;
			}
			const float DX = Other.Position.X - Pl.Position.X;
			const float DY = Other.Position.Y - Pl.Position.Y;
			CHECK(std::sqrt(DX * DX + DY * DY) >= Pl.Radius + Other.Radius);
		}
		for (const PondShape& Pond : A.Terrain.Ponds)
		{
			const float DX = Pond.Center.X - Pl.Position.X;
			const float DY = Pond.Center.Y - Pl.Position.Y;
			CHECK(std::sqrt(DX * DX + DY * DY) >= Pond.Radius);
		}
	}
	CHECK(NearCrystals >= 1);
	CHECK(FarCrystals >= 1); // demonstrates the root-reach rule

	const LayoutParams Other = [] { LayoutParams L; L.Seed = 99; return L; }();
	const ForestLayout C = GenerateForestLayout(Other, Base);
	CHECK(C.Props.size() > 0 && (C.Props[0].Position.X != A.Props[0].Position.X));
}

TEST(Layout_SceneTriangleBudget)
{
	const ForestLayout L = GenerateForestLayout(LayoutParams(), TerrainParams());
	const std::vector<DecorChunk> Chunks = BuildDecorChunks(L, AssemblerParams());
	size_t DecorTris = 0;
	size_t TreeTris = 0;
	size_t SmallChunks = 0;
	for (const DecorChunk& C : Chunks)
	{
		CHECK(MeshOk(C.Surface, "chunk surface") && MeshOk(C.Foliage, "chunk foliage"));
		const size_t Tris = C.Surface.TriangleCount() + C.Foliage.TriangleCount();
		if (C.CullDistance > 0.0f)
		{
			DecorTris += Tris;
			++SmallChunks;
		}
		else
		{
			TreeTris += Tris;
		}
	}
	size_t PropTris = 0;
	for (const Placement& Pl : L.Props)
	{
		PropBuildContext Ctx;
		Ctx.Terrain = &L.Terrain;
		Ctx.WorldPosition = Pl.Position;
		Ctx.Yaw = Pl.Yaw;
		Ctx.Radius = Pl.Radius;
		Ctx.Seed = Pl.Seed;
		const PropMeshSet M = BuildPropMeshes(Pl.Kind, Ctx);
		PropTris += M.Surface.TriangleCount() + M.Foliage.TriangleCount() + M.Emissive.TriangleCount() + M.Water.TriangleCount();
	}
	const size_t TerrainTris = BuildTerrainMesh(L.Terrain).TriangleCount();
	std::printf("    scene: terrain %zu, small decor %zu (%zu chunks), forest wall %zu (%zu sectors), props %zu, total %zu\n",
		TerrainTris, DecorTris, SmallChunks, TreeTris, Chunks.size() - SmallChunks, PropTris,
		TerrainTris + DecorTris + TreeTris + PropTris);
	// Everything ever loaded; the camera sees roughly half (frustum + distance culling).
	CHECK(TerrainTris + DecorTris + TreeTris + PropTris < 380000);
	CHECK(Chunks.size() < 80); // draw-call budget for scenery (x2 materials)
}

// ---------------------------------------------------------------- Icons
TEST(Icons_AllDefinedAndInBounds)
{
	for (int I = 1; I < static_cast<int>(IconId::Count); ++I)
	{
		const IconId Id = static_cast<IconId>(I);
		GCurrent = std::string("Icon ") + IconName(Id);
		const std::vector<IconStroke> Strokes = GetIconStrokes(Id);
		CHECK(!Strokes.empty());
		for (const IconStroke& S : Strokes)
		{
			CHECK(S.Points.size() >= 2);
			for (const Vec2& P : S.Points)
			{
				CHECK(P.X >= -0.01f && P.X <= 1.01f && P.Y >= -0.01f && P.Y <= 1.01f);
			}
		}
	}
	GCurrent = "Icons_AllDefinedAndInBounds";
}
} // namespace

int main()
{
	for (const TestCase& T : Registry())
	{
		GCurrent = T.Name;
		const int Before = GFailures;
		T.Fn();
		std::printf("%s %s\n", GFailures == Before ? "[ OK ]" : "[FAIL]", T.Name);
	}
	std::printf("\n%d checks, %d failures, %zu tests\n", GChecks, GFailures, Registry().size());
	return GFailures == 0 ? 0 : 1;
}
