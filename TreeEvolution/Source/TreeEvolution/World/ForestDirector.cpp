#include "World/ForestDirector.h"

#include "Core/ForestAssembler.h"
#include "Core/TerrainGenerator.h"
#include "Data/TreeDataSubsystem.h"
#include "Engine/World.h"
#include "HAL/PlatformTime.h"
#include "Mesh/TreeMaterialSubsystem.h"
#include "Mesh/TreeMeshAdapter.h"
#include "ProceduralMeshComponent.h"
#include "TreeEvolution.h"
#include "World/AmbientCreature.h"
#include "World/ForestAtmosphere.h"
#include "World/InteractableProp.h"
#include "World/MagicMoteField.h"

namespace ForestDirectorInternal
{
constexpr float kMoteMinHeight = 60.0f;
constexpr float kMoteMaxHeight = 240.0f;
constexpr uint32 kMoteSeedSalt = 0x3C1Du;

TreeCore::LayoutParams ToLayoutParams(const FTreeWorldTuning& W)
{
	TreeCore::LayoutParams P;
	P.Seed = static_cast<uint32_t>(W.Seed);
	P.SaplingKeepOut = W.SaplingKeepOut;
	P.InnerPropRadius = W.InnerPropRadius;
	P.EdgePropMin = W.EdgePropMin;
	P.EdgePropMax = W.EdgePropMax;
	P.ForestInnerRadius = W.ForestInnerRadius;
	P.ForestOuterRadius = W.ForestOuterRadius;
	P.PondRadius = W.PondRadius;
	P.SpringRadius = W.SpringRadius;
	P.Sunpetals = W.Sunpetals;
	P.Dewferns = W.Dewferns;
	P.Thornberries = W.Thornberries;
	P.Glowcaps = W.Glowcaps;
	P.Puffballs = W.Puffballs;
	P.MossyBoulders = W.MossyBoulders;
	P.VeinedBoulders = W.VeinedBoulders;
	P.Crystals = W.Crystals;
	P.FallenLogs = W.FallenLogs;
	P.SeedPods = W.SeedPods;
	P.LeyMotes = W.LeyMotes;
	P.Hares = W.Hares;
	P.Glowmoths = W.Glowmoths;
	P.GrassClumps = W.GrassClumps;
	P.TinyFlowerPatches = W.TinyFlowerPatches;
	P.Pebbles = W.Pebbles;
	P.SmallFerns = W.SmallFerns;
	P.BroadleafTrees = W.BroadleafTrees;
	P.ConiferTrees = W.ConiferTrees;
	return P;
}

TreeCore::TerrainParams ToTerrainParams(const FTreeWorldTuning& W)
{
	TreeCore::TerrainParams T;
	T.HalfExtent = W.TerrainHalfExtent;
	T.CellSize = W.TerrainCellSize;
	T.ClearingRadius = W.ClearingRadius;
	T.EdgeRise = W.EdgeRise;
	T.NoiseAmplitude = W.NoiseAmplitude;
	T.Seed = static_cast<uint32_t>(W.Seed);
	return T;
}
} // namespace ForestDirectorInternal

AForestDirector::AForestDirector()
{
	PrimaryActorTick.bCanEverTick = false;
	Root = CreateDefaultSubobject<USceneComponent>(TEXT("Root"));
	SetRootComponent(Root);
}

float AForestDirector::GroundHeightAt(float X, float Y) const
{
	return TreeCore::TerrainHeight(Layout.Terrain, X, Y);
}

UProceduralMeshComponent* AForestDirector::AddMeshComponent(const FName& Name, const FVector& Location)
{
	UProceduralMeshComponent* Mesh = NewObject<UProceduralMeshComponent>(this, Name);
	Mesh->SetupAttachment(Root);
	Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	Mesh->SetRelativeLocation(Location);
	Mesh->RegisterComponent();
	MeshComponents.Add(Mesh);
	return Mesh;
}

void AForestDirector::Generate()
{
	if (bGenerated)
	{
		return;
	}
	const UTreeDataSubsystem* Data = UTreeDataSubsystem::Get(this);
	if (!Data)
	{
		UE_LOG(LogTree, Error, TEXT("ForestDirector: no data subsystem"));
		return;
	}
	bGenerated = true;
	const double StartTime = FPlatformTime::Seconds();
	const FTreeWorldTuning& World = Data->GetTuning().World;
	Layout = TreeCore::GenerateForestLayout(ForestDirectorInternal::ToLayoutParams(World), ForestDirectorInternal::ToTerrainParams(World));

	BuildTerrainAndDecor();
	SpawnProps();
	SpawnAtmosphereAndMotes();
	UE_LOG(LogTree, Log, TEXT("Forest generated in %.0f ms: %d props, %d decor instances, %d mesh components"),
		(FPlatformTime::Seconds() - StartTime) * 1000.0, static_cast<int32>(Layout.Props.size()), static_cast<int32>(Layout.Decor.size()),
		MeshComponents.Num());
}

void AForestDirector::BuildTerrainAndDecor()
{
	const UTreeDataSubsystem* Data = UTreeDataSubsystem::Get(this);
	const FTreeWorldTuning& World = Data->GetTuning().World;
	UTreeMaterialSubsystem* Materials = UTreeMaterialSubsystem::Get(this);
	UMaterialInterface* Surface = Materials ? Materials->Get(ETreeMaterial::Surface) : nullptr;
	UMaterialInterface* Foliage = Materials ? Materials->Get(ETreeMaterial::Foliage) : nullptr;

	UProceduralMeshComponent* Terrain = AddMeshComponent(TEXT("Terrain"), FVector::ZeroVector);
	TreeMeshAdapter::SetSection(Terrain, 0, TreeCore::BuildTerrainMesh(Layout.Terrain), Surface);
	Terrain->SetCastShadow(false);

	TreeCore::AssemblerParams Assembler;
	Assembler.SmallChunkSize = World.SmallChunkSize;
	Assembler.SmallCullDistance = World.SmallCullDistance;
	Assembler.TreeSectors = World.TreeSectors;
	Assembler.TreeLowDetailDistance = World.TreeLowDetailDistance;
	const std::vector<TreeCore::DecorChunk> Chunks = TreeCore::BuildDecorChunks(Layout, Assembler);
	int32 Index = 0;
	for (const TreeCore::DecorChunk& Chunk : Chunks)
	{
		UProceduralMeshComponent* Mesh = AddMeshComponent(*FString::Printf(TEXT("Decor_%d"), Index++), TreeMeshAdapter::ToUE(Chunk.Origin));
		int32 Section = 0;
		if (TreeMeshAdapter::SetSection(Mesh, Section, Chunk.Surface, Surface))
		{
			++Section;
		}
		TreeMeshAdapter::SetSection(Mesh, Section, Chunk.Foliage, Foliage);
		// Small decor (cull distance > 0) is too small to need shadows; the forest wall keeps them.
		const bool bSmallDecor = Chunk.CullDistance > 0.0f;
		Mesh->SetCastShadow(!bSmallDecor);
		if (bSmallDecor)
		{
			Mesh->SetCullDistance(Chunk.CullDistance);
		}
	}
}

void AForestDirector::SpawnProps()
{
	const UTreeDataSubsystem* Data = UTreeDataSubsystem::Get(this);
	const float CullDistance = Data->GetTuning().World.PropCullDistance;
	const FVector TreeLocation(0.0, 0.0, GroundHeightAt(0.0f, 0.0f));
	FActorSpawnParameters Params;
	Params.Owner = this;
	Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
	for (const TreeCore::Placement& Placement : Layout.Props)
	{
		const FVector Location = TreeMeshAdapter::ToUE(Placement.Position);
		if (TreeCore::IsCreature(Placement.Kind))
		{
			if (AAmbientCreature* Creature = GetWorld()->SpawnActor<AAmbientCreature>(Location, FRotator::ZeroRotator, Params))
			{
				Creature->Setup(Placement, Layout.Terrain, TreeLocation);
			}
		}
		else if (AInteractableProp* Prop = GetWorld()->SpawnActor<AInteractableProp>(Location, FRotator::ZeroRotator, Params))
		{
			Prop->Setup(Placement, Layout.Terrain, CullDistance);
		}
	}
}

void AForestDirector::SpawnAtmosphereAndMotes()
{
	using namespace ForestDirectorInternal;
	const UTreeDataSubsystem* Data = UTreeDataSubsystem::Get(this);
	const FTreeTuning& Tuning = Data->GetTuning();
	FActorSpawnParameters Params;
	Params.Owner = this;
	if (AForestAtmosphere* Atmosphere = GetWorld()->SpawnActor<AForestAtmosphere>(FVector::ZeroVector, FRotator::ZeroRotator, Params))
	{
		Atmosphere->Apply(Tuning.Atmosphere);
	}

	FRandomStream Random(Tuning.World.Seed ^ static_cast<int32>(kMoteSeedSalt));
	TArray<FVector> Rest;
	for (int32 I = 0; I < Tuning.World.MagicMotes; ++I)
	{
		const float Angle = Random.FRandRange(0.0f, TreeCore::kTwoPi);
		// sqrt for an even spread over the disc.
		const float Dist = Tuning.World.MagicMoteRadius * FMath::Sqrt(Random.FRand());
		const float X = Dist * FMath::Cos(Angle);
		const float Y = Dist * FMath::Sin(Angle);
		Rest.Add(FVector(X, Y, GroundHeightAt(X, Y) + Random.FRandRange(kMoteMinHeight, kMoteMaxHeight)));
	}
	if (AMagicMoteField* Motes = GetWorld()->SpawnActor<AMagicMoteField>(FVector::ZeroVector, FRotator::ZeroRotator, Params))
	{
		Motes->Setup(Rest, Tuning.World.MagicMoteUpdateHz, static_cast<uint32>(Tuning.World.Seed) ^ kMoteSeedSalt);
	}
}
