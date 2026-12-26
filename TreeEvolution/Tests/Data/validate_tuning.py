#!/usr/bin/env python3
"""Validates Content/Data/TreeTuning.json against Data/TreeTuningTypes.h.

Checks: every JSON key is a UPROPERTY of the matching USTRUCT (UE silently ignores unknown keys,
so a typo would quietly fall back to the C++ default), enum values exist, and ids referenced by
objects / actions / abilities are defined. Exit code 0 = valid.
Usage: python3 Tests/Data/validate_tuning.py [--write-defaults]
  --write-defaults  rewrites the scalar tuning sections of the JSON from the C++ defaults
                    (keeps Resources / Abilities / Actions / Objects untouched).
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HEADER = ROOT / "Source/TreeEvolution/Data/TreeTuningTypes.h"
TYPES = ROOT / "Source/TreeEvolution/Data/TreeTypes.h"
JSON_PATH = ROOT / "Content/Data/TreeTuning.json"
SCALAR_SECTIONS = ["Camera", "Input", "Time", "Interaction", "Creatures", "World", "Atmosphere", "DayNight", "Evolution"]


def parse_structs(text):
    structs = {}
    for m in re.finditer(r"struct\s+(F\w+)\s*\{(.*?)\n\};", text, re.S):
        fields = {}
        for f in re.finditer(r"UPROPERTY\([^)]*\)\s*([\w<>:]+)\s+(\w+)(?:\s*=\s*([^;]+))?;", m.group(2)):
            fields[f.group(2)] = (f.group(1), (f.group(3) or "").strip())
        structs[m.group(1)] = fields
    return structs


def parse_enums(text):
    enums = {}
    for m in re.finditer(r"enum class\s+(E\w+)\s*:\s*uint8\s*\{(.*?)\};", text, re.S):
        names = []
        for line in m.group(2).splitlines():
            line = line.split("//")[0].strip()
            if not line or "Hidden" in line:
                continue
            names.append(line.rstrip(",").split()[0])
        enums[m.group(1)] = names
    return enums


def default_value(cpp_type, raw):
    if cpp_type == "FLinearColor":
        nums = [float(x.rstrip("f")) for x in re.findall(r"-?[\d.]+f?", raw)]
        return dict(zip("RGBA", nums)) if nums else {"R": 1.0, "G": 1.0, "B": 1.0, "A": 1.0}
    if cpp_type == "bool":
        return raw == "true"
    if cpp_type in ("int32", "uint8"):
        return int(raw or 0)
    if cpp_type == "float":
        return float(raw.rstrip("f") or 0)
    raise ValueError(f"no default for {cpp_type}")


class Validator:
    def __init__(self, structs, enums):
        self.structs, self.enums, self.errors = structs, enums, []

    def check_value(self, cpp_type, value, path):
        inner = re.match(r"TArray<(.+)>", cpp_type)
        if inner:
            if not isinstance(value, list):
                self.errors.append(f"{path}: expected array")
                return
            for i, item in enumerate(value):
                self.check_value(inner.group(1), item, f"{path}[{i}]")
        elif cpp_type in self.enums:
            if value not in self.enums[cpp_type]:
                self.errors.append(f"{path}: '{value}' is not a {cpp_type} ({', '.join(self.enums[cpp_type])})")
        elif cpp_type == "FLinearColor":
            if not isinstance(value, dict) or set(value) - set("RGBA"):
                self.errors.append(f"{path}: colour must be an object with R G B A")
        elif cpp_type in self.structs:
            self.check_struct(cpp_type, value, path)
        elif cpp_type == "FString":
            if not isinstance(value, str):
                self.errors.append(f"{path}: expected string")
        elif cpp_type == "bool":
            if not isinstance(value, bool):
                self.errors.append(f"{path}: expected true/false")
        elif cpp_type in ("float", "int32"):
            if isinstance(value, bool) or not isinstance(value, (int, float)):
                self.errors.append(f"{path}: expected number")
            elif cpp_type == "int32" and not float(value).is_integer():
                self.errors.append(f"{path}: expected whole number")

    def check_struct(self, name, obj, path):
        if not isinstance(obj, dict):
            self.errors.append(f"{path}: expected object for {name}")
            return
        fields = self.structs[name]
        for key, value in obj.items():
            if key not in fields:
                self.errors.append(f"{path}.{key}: not a UPROPERTY of {name} (would be ignored)")
                continue
            self.check_value(fields[key][0], value, f"{path}.{key}")


def check_references(data, errors):
    def ids(items, what):
        seen = set()
        for item in items:
            i = item.get("Id", "")
            if not i:
                errors.append(f"{what}: entry without Id")
            elif i in seen:
                errors.append(f"{what}: duplicate id '{i}'")
            seen.add(i)
        return seen

    abilities = ids(data.get("Abilities", []), "Abilities")
    actions = ids(data.get("Actions", []), "Actions")
    objects = ids(data.get("Objects", []), "Objects")
    ids(data.get("Upgrades", []), "Upgrades")
    for up in data.get("Upgrades", []):
        if up.get("MaxLevel", 0) < 1 or up.get("BaseCost", 0) <= 0 or up.get("CostGrowth", 0) < 1:
            errors.append(f"Upgrades.{up.get('Id')}: needs MaxLevel >= 1, BaseCost > 0, CostGrowth >= 1")
    for a in data.get("StartingAbilities", []):
        if a not in abilities:
            errors.append(f"StartingAbilities: unknown ability '{a}'")
    for act in data.get("Actions", []):
        req = act.get("RequiredAbility", "")
        if req and req not in abilities:
            errors.append(f"Actions.{act.get('Id')}: unknown RequiredAbility '{req}'")
    resources = [r.get("Resource") for r in data.get("Resources", [])]
    for r in ["NatureEnergy", "Mana", "Water", "Nutrients"]:
        if resources.count(r) != 1:
            errors.append(f"Resources: '{r}' must be defined exactly once")
    for obj in data.get("Objects", []):
        oid = obj.get("Id")
        for a in obj.get("Actions", []):
            if a not in actions:
                errors.append(f"Objects.{oid}: unknown action '{a}'")
        remains = obj.get("RemainsId", "")
        if remains and remains not in objects:
            errors.append(f"Objects.{oid}: unknown RemainsId '{remains}'")
        if obj.get("Actions", [None])[0] != "inspect":
            errors.append(f"Objects.{oid}: first action should be 'inspect'")
    # Every prop the world generator places needs a definition.
    props = re.findall(r'return "(\w+_\w+)";', (ROOT / "Source/TreeEvolution/Core/PropTypes.cpp").read_text())
    for p in props:
        if p not in objects:
            errors.append(f"Objects: no definition for generated prop '{p}'")


def main():
    structs = parse_structs(HEADER.read_text())
    enums = parse_enums(TYPES.read_text())
    data = json.loads(JSON_PATH.read_text())
    if "--write-defaults" in sys.argv:
        root = structs["FTreeTuning"]
        out = {}
        for section in SCALAR_SECTIONS:
            fields = structs[root[section][0]]
            out[section] = {k: default_value(t, raw) for k, (t, raw) in fields.items()}
        for key, value in data.items():
            if key not in SCALAR_SECTIONS:
                out[key] = value
        JSON_PATH.write_text(json.dumps(out, indent="\t") + "\n")
        data = out
    v = Validator(structs, enums)
    v.check_struct("FTreeTuning", data, "TreeTuning")
    check_references(data, v.errors)
    for e in v.errors:
        print("ERROR", e)
    print(f"{JSON_PATH.relative_to(ROOT)}: {len(v.errors)} error(s), "
          f"{len(data.get('Objects', []))} objects, {len(data.get('Actions', []))} actions")
    return 1 if v.errors else 0


if __name__ == "__main__":
    sys.exit(main())
