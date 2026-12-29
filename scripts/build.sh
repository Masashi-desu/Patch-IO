#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ ! -x .tools/venv/bin/cmake ]] && ! command -v cmake >/dev/null; then
  python3 -m venv .tools/venv
  .tools/venv/bin/python -m pip install --disable-pip-version-check 'cmake>=3.27,<4' ninja
fi
if [[ -x .tools/venv/bin/cmake ]]; then export PATH="$PWD/.tools/venv/bin:$PATH"; fi
build="${BUILD_DIR:-build}"
cmake -S . -B "$build" -DCMAKE_BUILD_TYPE="${BUILD_TYPE:-Release}" "$@"
cmake --build "$build" --config "${BUILD_TYPE:-Release}" --parallel "${JOBS:-6}"
ctest --test-dir "$build" -C "${BUILD_TYPE:-Release}" --output-on-failure
