using UnrealBuildTool;

public class TreeEvolutionEditorTarget : TargetRules
{
	public TreeEvolutionEditorTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Editor;
		DefaultBuildSettings = BuildSettingsVersion.Latest;
		IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
		ExtraModuleNames.Add("TreeEvolution");
	}
}
