// Editor automation tests (Session Frontend > Automation > "TreeEvolution."). Gameplay math is
// covered by the native suite in Tests/Native; these check the Unreal-side data wiring.
#include "Core/PropTypes.h"
#include "Data/TreeDataSubsystem.h"
#include "Misc/AutomationTest.h"
#include "Misc/FileHelper.h"

#if WITH_DEV_AUTOMATION_TESTS

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FTreeTuningLoadsTest, "TreeEvolution.Data.TuningParses",
	EAutomationTestFlags::EditorContext | EAutomationTestFlags::ClientContext | EAutomationTestFlags::ProductFilter)

bool FTreeTuningLoadsTest::RunTest(const FString& Parameters)
{
	FString Text;
	if (!TestTrue(TEXT("TreeTuning.json readable"), FFileHelper::LoadFileToString(Text, *UTreeDataSubsystem::TuningFilePath())))
	{
		return false;
	}
	FTreeTuning Tuning;
	TArray<FString> Errors;
	const bool bOk = UTreeDataSubsystem::ParseTuning(Text, Tuning, Errors);
	for (const FString& Error : Errors)
	{
		AddError(Error);
	}
	TestTrue(TEXT("Tuning parsed without reference errors"), bOk);
	TestEqual(TEXT("Four resources"), Tuning.Resources.Num(), TreeTypes::kResourceCount);
	TestTrue(TEXT("Has actions"), Tuning.Actions.Num() > 0);
	return bOk;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FTreePropDefinitionsTest, "TreeEvolution.Data.EveryPropHasDefinition",
	EAutomationTestFlags::EditorContext | EAutomationTestFlags::ClientContext | EAutomationTestFlags::ProductFilter)

bool FTreePropDefinitionsTest::RunTest(const FString& Parameters)
{
	FString Text;
	FFileHelper::LoadFileToString(Text, *UTreeDataSubsystem::TuningFilePath());
	FTreeTuning Tuning;
	TArray<FString> Errors;
	UTreeDataSubsystem::ParseTuning(Text, Tuning, Errors);
	for (int32 K = 0; K < static_cast<int32>(TreeCore::PropKind::Count); ++K)
	{
		const FString Id = UTF8_TO_TCHAR(TreeCore::PropDefinitionId(static_cast<TreeCore::PropKind>(K)));
		const FTreeObjectDef* Def = Tuning.Objects.FindByPredicate([&Id](const FTreeObjectDef& D) { return D.Id == Id; });
		if (!TestNotNull(*FString::Printf(TEXT("Definition for %s"), *Id), Def))
		{
			continue;
		}
		TestTrue(*FString::Printf(TEXT("%s lists actions"), *Id), Def->Actions.Num() > 0);
		TestTrue(*FString::Printf(TEXT("%s starts with inspect"), *Id), Def->Actions.Num() > 0 && Def->Actions[0] == TEXT("inspect"));
		TestFalse(*FString::Printf(TEXT("%s has a name"), *Id), Def->DisplayName.IsEmpty());
	}
	return true;
}

#endif // WITH_DEV_AUTOMATION_TESTS
