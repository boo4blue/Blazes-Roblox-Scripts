using UnrealBuildTool;

public class TreeEvolutionTarget : TargetRules
{
	public TreeEvolutionTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Game;
		DefaultBuildSettings = BuildSettingsVersion.Latest;
		IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
		ExtraModuleNames.Add("TreeEvolution");
	}
}
