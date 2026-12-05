#!/usr/bin/env bash
# Builds and runs the engine-independent TreeCore unit tests with strict warnings.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
CORE="$ROOT/Source/TreeEvolution/Core"
OUT="${TMPDIR:-/tmp}/tree_core_tests"
CXX="${CXX:-g++}"
"$CXX" -std=c++20 -O2 -Wall -Wextra -Wshadow -Wfloat-conversion -Werror \
  -I"$CORE" "$CORE"/*.cpp "$ROOT/Tests/Native/CoreTests.cpp" -o "$OUT"
"$OUT"
