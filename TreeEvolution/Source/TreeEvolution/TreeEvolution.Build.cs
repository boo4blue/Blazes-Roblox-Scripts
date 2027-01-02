using UnrealBuildTool;

public class TreeEvolution : ModuleRules
{
	public TreeEvolution(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;

		PublicDependencyModuleNames.AddRange(new string[]
		{
			"Core", "CoreUObject", "Engine", "InputCore", "UMG", "Slate", "SlateCore",
			"ProceduralMeshComponent", "Json", "JsonUtilities"
		});

		// Core/ is plain C++20 shared with the native test-suite (Tests/Native).
		CppStandard = CppStandardVersion.Cpp20;
	}
}
