#!/usr/bin/env bash
# Makes or tops up backend/.venv, which every suite that runs pytest uses.
set -euo pipefail
cd "$(dirname "$0")"

# a venv from an older Python, or from before a dependency was added, is rebuilt or topped up
PY="${PYTHON:-python3.12}"
if [ ! -x .venv/bin/python ] || ! .venv/bin/python -c 'import sys; sys.exit(sys.version_info < (3, 12))'; then
  echo "→ creating venv"
  rm -rf .venv
  "$PY" -m venv .venv
fi
if ! cat requirements.txt requirements-dev.txt | cmp -s - .venv/.installed; then
  echo "→ installing packages"
  .venv/bin/pip install -q -r requirements.txt -r requirements-dev.txt
  cat requirements.txt requirements-dev.txt > .venv/.installed
fi
