#!/usr/bin/env bash
# The judge's tests, in the container they need: root, cgroup v2 and a cgroup
# namespace of its own, the same as the service gets in compose.yaml.
#   judge/test.sh [cargo test arguments]
set -euo pipefail
cd "$(dirname "$0")"

docker build -q --target test -t ancientoj/judge-test . >/dev/null
exec docker run --rm \
  --cap-add SYS_ADMIN --cgroupns private --security-opt apparmor=unconfined \
  --tmpfs /judge/work:exec,mode=0711 \
  ancientoj/judge-test cargo test --release "$@"
