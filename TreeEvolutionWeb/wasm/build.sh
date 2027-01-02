#!/usr/bin/env bash
# Compiles TreeCore (shared with the Unreal project) + web_api.cpp to src/wasm/tree_core.wasm.
# Toolchain: zig's bundled clang + wasi-libc, installed from PyPI into .tools/ on first run.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
CORE="$ROOT/../TreeEvolution/Source/TreeEvolution/Core"
TOOLS="$ROOT/.tools"
ZIG="$TOOLS/ziglang/zig"
if [ ! -x "$ZIG" ]; then
  python3 -m pip install --quiet --no-deps --target "$TOOLS" ziglang==0.14.1
fi
mkdir -p "$ROOT/src/wasm"
"$ZIG" c++ -target wasm32-wasi -mexec-model=reactor -std=c++20 -O2 -fno-exceptions \
  -Wall -Wextra -Werror -I"$CORE" "$CORE"/*.cpp "$HERE/web_api.cpp" \
  -Wl,--strip-all \
  -o "$ROOT/src/wasm/tree_core.wasm"
echo "built src/wasm/tree_core.wasm ($(stat -c%s "$ROOT/src/wasm/tree_core.wasm") bytes)"
