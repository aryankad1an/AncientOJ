#!/usr/bin/env bash
# Labs' tests, in the image it builds in (no Rust toolchain needed here).
#   labs/test.sh [cargo test arguments]
set -euo pipefail
cd "$(dirname "$0")"

docker build -q --target test --build-context data=../frontend/data -t ancientoj/labs-test . >/dev/null
exec docker run --rm ancientoj/labs-test cargo test --release "$@"
